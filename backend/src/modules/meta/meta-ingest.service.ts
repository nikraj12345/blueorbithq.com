import { randomUUID } from 'node:crypto';
import { NotificationsService } from '../notifications/notifications.service';
import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression, SchedulerRegistry } from '@nestjs/schedule';
import { LeadActivityType, LeadStatus, MetaEventStatus, Prisma } from '@prisma/client';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { LeadAssignmentService } from '../leads/lead-assignment.service';
import { MetaApiError, MetaGraphClient } from './meta-graph.client';
import { type MappedMetaLead, type MetaGraphLead, mapMetaLead } from './meta-lead.mapper';

const MAX_ATTEMPTS = 6;
const STALE_PROCESSING_MS = 10 * 60_000;
const RECONCILE_LOOKBACK_SECONDS = 48 * 3600;
/** Meta keeps Instant Form leads for 90 days, so a backfill can't go further back. */
export const MAX_BACKFILL_DAYS = 90;

export interface LeadgenChange {
  leadgen_id: string;
  page_id?: string;
  form_id?: string;
  ad_id?: string;
  created_time?: number;
}

/**
 * Inbox pattern: every Meta lead event is saved first (meta_lead_events), then processed.
 * Failures are retried with back-off by a cron job. Auto-sync (every
 * META_SYNC_INTERVAL_MINUTES, plus a backfill at startup) pulls leads straight from Meta,
 * so leads arrive even when webhooks can't (e.g. before the Meta app is published).
 *
 * Note: jobs run in the API process for Phase 1. When the BullMQ worker is introduced
 * (see ARCHITECTURE.md) these move there unchanged; the claim step and the unique
 * leadgen id keep it safe to run on several instances.
 */
@Injectable()
export class MetaIngestService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MetaIngestService.name);
  /** Syncs run one at a time (auto-sync, startup backfill and the admin button share this). */
  private syncQueue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly prisma: PrismaService,
    private readonly graph: MetaGraphClient,
    private readonly assignment: LeadAssignmentService,
    private readonly config: ConfigService<Env, true>,
    private readonly scheduler: SchedulerRegistry,
    private readonly notifications: NotificationsService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    if (!this.config.get('META_RECONCILIATION_ENABLED', { infer: true }) || !this.graph.isConfigured) return;

    const minutes = this.config.get('META_SYNC_INTERVAL_MINUTES', { infer: true });
    if (minutes >= 1) {
      const timer = setInterval(() => {
        void this.reconcile().then((r) =>
          this.logger.log(
            `Meta auto-sync tick: ${r.checked} lead(s) checked, ${r.recovered} imported (every ${minutes} min)`,
          ),
        );
      }, minutes * 60_000);
      this.scheduler.addInterval('meta-auto-sync', timer);
    }

    const backfillDays = this.config.get('META_STARTUP_BACKFILL_DAYS', { infer: true });
    // Not awaited: the API serves requests while the startup sync runs.
    void this.reconcile(backfillDays > 0 ? backfillDays * 86_400 : undefined).then((r) =>
      this.logger.log(
        minutes >= 1
          ? `Meta auto-sync on (every ${minutes} min). Startup sync: ${r.checked} lead(s) checked, ${r.recovered} imported`
          : `Meta periodic sync off. Startup sync: ${r.checked} lead(s) checked, ${r.recovered} imported`,
      ),
    );
  }

  onModuleDestroy(): void {
    if (this.scheduler.doesExist('interval', 'meta-auto-sync')) {
      this.scheduler.deleteInterval('meta-auto-sync');
    }
  }

  /** Store an event; returns its id, or null if this leadgen id was already received. */
  async recordEvent(
    change: LeadgenChange,
    origin: 'webhook' | 'reconciliation' | 'simulation',
    payload: Prisma.InputJsonValue,
  ): Promise<string | null> {
    try {
      const event = await this.prisma.metaLeadEvent.create({
        data: {
          leadgenId: String(change.leadgen_id),
          pageId: change.page_id ? String(change.page_id) : null,
          formId: change.form_id ? String(change.form_id) : null,
          adId: change.ad_id ? String(change.ad_id) : null,
          origin,
          payload,
        },
      });
      return event.id;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return null; // already have it
      throw err;
    }
  }

  /** Fire-and-forget processing right after the webhook returns 200. */
  kick(eventId: string): void {
    void this.processEvent(eventId).catch((err: unknown) =>
      this.logger.error(
        `Processing Meta event ${eventId} crashed`,
        err instanceof Error ? err.stack : String(err),
      ),
    );
  }

  async processEvent(eventId: string): Promise<void> {
    // Atomically claim the event so two workers never process it twice.
    const claimed = await this.prisma.metaLeadEvent.updateMany({
      where: {
        id: eventId,
        status: { in: [MetaEventStatus.PENDING, MetaEventStatus.FAILED] },
        attempts: { lt: MAX_ATTEMPTS },
      },
      data: { status: MetaEventStatus.PROCESSING, attempts: { increment: 1 } },
    });
    if (claimed.count === 0) return;

    const event = await this.prisma.metaLeadEvent.findUniqueOrThrow({ where: { id: eventId } });
    try {
      const graphLead =
        event.origin === 'simulation'
          ? (event.payload as unknown as { lead: MetaGraphLead }).lead
          : await this.graph.getLead(event.leadgenId, event.pageId);
      const result = await this.ingest(mapMetaLead(graphLead), event.pageId);
      await this.prisma.metaLeadEvent.update({
        where: { id: eventId },
        data: {
          status: result.duplicate ? MetaEventStatus.DUPLICATE : MetaEventStatus.PROCESSED,
          leadId: result.leadId,
          processedAt: new Date(),
          lastError: null,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.prisma.metaLeadEvent.update({
        where: { id: eventId },
        data: { status: MetaEventStatus.FAILED, lastError: message.slice(0, 1000) },
      });
      if (err instanceof MetaApiError && err.isAuthError) {
        this.logger.error(`Meta access token/permission problem. Leads are queued until fixed: ${message}`);
      } else {
        this.logger.warn(`Meta event ${eventId} failed (attempt ${event.attempts}): ${message}`);
      }
    }
  }

  /** Create the lead, or record a re-enquiry on the existing lead with the same phone. */
  async ingest(m: MappedMetaLead, pageId: string | null): Promise<{ leadId: string; duplicate: boolean }> {
    const phone = m.phone ?? m.rawPhone ?? 'unknown';
    const where = [
      m.attribution.metaCampaignName && `Campaign: ${m.attribution.metaCampaignName}`,
      m.attribution.metaAdName && `Ad: ${m.attribution.metaAdName}`,
      m.attribution.metaFormName && `Form: ${m.attribution.metaFormName}`,
    ]
      .filter(Boolean)
      .join(' · ');
    const platform = m.source === 'META_INSTAGRAM' ? 'Instagram' : 'Facebook';

    // Set when staff should be told; a replayed webhook for a known submission stays silent.
    let alert: 'new' | 'repeat' | null = null;
    const result = await this.prisma.$transaction(async (tx) => {
      const byLeadgen = await tx.lead.findUnique({
        where: { metaLeadgenId: m.attribution.metaLeadgenId },
        select: { id: true },
      });
      if (byLeadgen) return { leadId: byLeadgen.id, duplicate: true };

      const existing = m.phone
        ? await tx.lead.findFirst({
            where: { deletedAt: null, OR: [{ phone: m.phone }, { alternatePhone: m.phone }] },
            orderBy: { createdAt: 'desc' },
          })
        : null;

      if (existing) {
        const reopen = existing.status === LeadStatus.LOST;
        await tx.lead.update({
          where: { id: existing.id },
          data: {
            nextFollowUpAt: new Date(),
            ...(reopen ? { status: LeadStatus.NEW, lostReason: null } : {}),
          },
        });
        await tx.leadActivity.create({
          data: {
            leadId: existing.id,
            type: LeadActivityType.RE_ENQUIRY,
            content: `Enquired again via ${platform} ad${where ? ` (${where})` : ''}`,
            metadata: { ...m.attribution, answers: m.answers } as Prisma.InputJsonValue,
          },
        });
        if (reopen) {
          await tx.leadActivity.create({
            data: {
              leadId: existing.id,
              type: LeadActivityType.STATUS_CHANGED,
              content: 'Re-opened automatically after a new enquiry',
              metadata: { from: LeadStatus.LOST, to: LeadStatus.NEW, automatic: true },
            },
          });
        }
        alert = 'repeat';
        return { leadId: existing.id, duplicate: true };
      }

      const owner = await this.assignment.pickNextOwner(tx);
      const now = new Date();
      // "Received" = when the person submitted the form (matters for backfilled leads).
      const enquiredAt = m.submittedAt && m.submittedAt <= now ? m.submittedAt : now;
      const lead = await tx.lead.create({
        data: {
          createdAt: enquiredAt,
          name: m.name,
          phone,
          email: m.email,
          city: m.city,
          location: m.location,
          configuration: m.configuration,
          source: m.source,
          ownerId: owner?.id ?? null,
          assignedAt: owner ? now : null,
          nextFollowUpAt: now, // call new ad leads immediately
          metaPageId: pageId,
          metaAnswers: m.answers,
          consentAt: enquiredAt,
          ...m.attribution,
        },
      });
      await tx.leadActivity.create({
        data: {
          leadId: lead.id,
          type: LeadActivityType.CREATED,
          createdAt: enquiredAt,
          content: `Lead received from ${platform} Lead Ad${where ? ` · ${where}` : ''}`,
        },
      });
      if (owner) {
        await tx.leadActivity.create({
          data: {
            leadId: lead.id,
            type: LeadActivityType.ASSIGNED,
            content: `Auto-assigned to ${owner.name} (round-robin)`,
            metadata: { toId: owner.id, toName: owner.name, automatic: true },
          },
        });
      }
      const extra = Object.entries(m.extraAnswers).map(([k, v]) => `${k}: ${v}`);
      if (m.budgetText) extra.unshift(`Budget: ${m.budgetText}`);
      if (!m.phone) extra.unshift(`⚠ Phone number from Meta could not be validated: "${m.rawPhone ?? ''}"`);
      if (extra.length) {
        await tx.leadActivity.create({
          data: {
            leadId: lead.id,
            type: LeadActivityType.NOTE,
            content: `Form answers\n${extra.join('\n')}`,
          },
        });
      }
      alert = 'new';
      return { leadId: lead.id, duplicate: false };
    });
    if (alert)
      this.notifications.leadReceived(result.leadId, m.submittedAt ?? new Date(), alert === 'repeat');
    return result;
  }

  // ---------------------------------------------------------------------------
  // Background jobs
  // ---------------------------------------------------------------------------

  @Cron(CronExpression.EVERY_MINUTE, { name: 'meta-retry' })
  async retryPending(): Promise<void> {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    await this.prisma.metaLeadEvent.updateMany({
      where: {
        status: MetaEventStatus.PROCESSING,
        updatedAt: { lt: new Date(Date.now() - STALE_PROCESSING_MS) },
      },
      data: { status: MetaEventStatus.FAILED, lastError: 'Processing timed out' },
    });

    const candidates = await this.prisma.metaLeadEvent.findMany({
      where: {
        status: { in: [MetaEventStatus.PENDING, MetaEventStatus.FAILED] },
        attempts: { lt: MAX_ATTEMPTS },
      },
      orderBy: { receivedAt: 'asc' },
      take: 50,
      select: { id: true, attempts: true, updatedAt: true, status: true },
    });
    const now = Date.now();
    for (const c of candidates) {
      // Exponential back-off for failures: 1, 2, 4, 8, 16 minutes.
      const waitMs = c.status === MetaEventStatus.PENDING ? 0 : Math.min(2 ** (c.attempts - 1), 60) * 60_000;
      if (now - c.updatedAt.getTime() >= waitMs) await this.processEvent(c.id);
    }
  }

  /**
   * Pulls leads straight from the Page's active forms and imports any the CRM hasn't seen.
   * Auto-sync covers the last 48 h; startup and the admin button can backfill up to 90 days.
   */
  reconcile(lookbackSeconds = RECONCILE_LOOKBACK_SECONDS): Promise<{ checked: number; recovered: number }> {
    const run = this.syncQueue.then(() => this.runReconcile(lookbackSeconds));
    this.syncQueue = run.catch(() => undefined);
    return run;
  }

  private async runReconcile(lookbackSeconds: number): Promise<{ checked: number; recovered: number }> {
    const pageIds = this.config.get('META_PAGE_IDS', { infer: true });
    if (
      !this.config.get('META_RECONCILIATION_ENABLED', { infer: true }) ||
      !this.graph.isConfigured ||
      pageIds.length === 0
    ) {
      return { checked: 0, recovered: 0 };
    }
    const since = Math.floor(Date.now() / 1000) - lookbackSeconds;
    let checked = 0;
    let recovered = 0;
    try {
      for (const pageId of pageIds) {
        const forms = (await this.graph.listForms(pageId)).filter((f) => f.status === 'ACTIVE');
        for (const form of forms) {
          const ids = await this.graph.listFormLeadIds(pageId, form.id, since);
          checked += ids.length;
          if (ids.length === 0) continue;
          const known = await this.prisma.metaLeadEvent.findMany({
            where: { leadgenId: { in: ids } },
            select: { leadgenId: true },
          });
          const knownSet = new Set(known.map((k) => k.leadgenId));
          for (const id of ids.filter((i) => !knownSet.has(i))) {
            const eventId = await this.recordEvent(
              { leadgen_id: id, page_id: pageId, form_id: form.id },
              'reconciliation',
              {
                leadgen_id: id,
                page_id: pageId,
                form_id: form.id,
              },
            );
            if (eventId) {
              recovered++;
              await this.processEvent(eventId);
            }
          }
        }
      }
      await this.backfillAttribution();
    } catch (err) {
      this.logger.error(`Meta reconciliation failed: ${(err as Error).message}`);
    }
    return { checked, recovered };
  }

  /**
   * Fills in ad / campaign details on leads saved without them (e.g. imported before the
   * ad account was shared with the CRM). Only attribution columns change.
   */
  private async backfillAttribution(): Promise<void> {
    const leads = await this.prisma.lead.findMany({
      where: {
        metaLeadgenId: { not: null },
        metaAdId: null,
        metaIsOrganic: { not: true },
        deletedAt: null,
      },
      select: { id: true, metaLeadgenId: true, metaPageId: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    let updated = 0;
    for (const lead of leads) {
      if (lead.metaLeadgenId!.startsWith('sim_')) continue;
      try {
        const graphLead = await this.graph.getLead(lead.metaLeadgenId!, lead.metaPageId);
        if (!graphLead.ad_id) continue; // Meta isn't sharing ad data for this lead
        const attribution = mapMetaLead(graphLead).attribution;
        const data = Object.fromEntries(
          Object.entries(attribution).filter(([, v]) => v !== null && v !== undefined),
        );
        await this.prisma.lead.update({ where: { id: lead.id }, data });
        updated++;
      } catch (err) {
        this.logger.warn(`Could not refresh ad details for lead ${lead.id}: ${(err as Error).message}`);
      }
    }
    if (updated > 0) this.logger.log(`Added ad details to ${updated} existing lead(s)`);
  }

  /** Test helper (non-production): pushes a fake Instant Form submission through the real pipeline. */
  async simulate(input: {
    fullName: string;
    phone: string;
    email?: string;
    city?: string;
    platform: 'fb' | 'ig';
    campaignName?: string;
    adName?: string;
    formName?: string;
    budget?: string;
    configuration?: string;
  }) {
    const leadgenId = `sim_${randomUUID()}`;
    const field = (name: string, value?: string) => (value ? [{ name, values: [value] }] : []);
    const lead: MetaGraphLead = {
      id: leadgenId,
      created_time: new Date().toISOString(),
      platform: input.platform,
      campaign_id: 'sim_campaign',
      campaign_name: input.campaignName ?? 'Test campaign',
      adset_id: 'sim_adset',
      adset_name: 'Test ad set',
      ad_id: 'sim_ad',
      ad_name: input.adName ?? 'Test ad',
      form_id: 'sim_form',
      form_name: input.formName ?? 'Test form',
      is_organic: false,
      field_data: [
        ...field('full_name', input.fullName),
        ...field('phone_number', input.phone),
        ...field('email', input.email),
        ...field('city', input.city),
        ...field('what_is_your_budget?', input.budget),
        ...field('which_configuration_are_you_looking_for?', input.configuration),
      ],
    };
    const eventId = await this.recordEvent({ leadgen_id: leadgenId, form_id: 'sim_form' }, 'simulation', {
      lead,
    } as unknown as Prisma.InputJsonValue);
    if (!eventId) throw new Error('Could not record simulated event');
    await this.processEvent(eventId);
    return this.prisma.metaLeadEvent.findUniqueOrThrow({ where: { id: eventId } });
  }
}
