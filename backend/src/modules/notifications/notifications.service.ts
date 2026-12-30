import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LeadSource } from '@prisma/client';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { type LeadAlert, sendEmail, sendWhatsApp } from './channels';

const SOURCE: Partial<Record<LeadSource, string>> = {
  META_FACEBOOK: 'Facebook ad',
  META_INSTAGRAM: 'Instagram ad',
  META_WHATSAPP: 'WhatsApp ad',
};

/** Addresses created by `db:seed:team` do not exist: mailing them would bounce. */
const isSample = (email: string) => email.endsWith('@sample.blueorbithq.com');
const unique = (values: (string | null | undefined)[]) => [
  ...new Set(values.filter((v): v is string => !!v)),
];

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Alerts staff about a new (or returning) enquiry. Call after the lead is committed.
   * Never throws and never blocks: a mail outage must not lose or delay a lead.
   */
  leadReceived(leadId: string, enquiredAt: Date, repeat = false): void {
    void this.deliver(leadId, enquiredAt, repeat).catch((err: Error) =>
      this.logger.error(`Lead alert failed for ${leadId}: ${err.message}`),
    );
  }

  /** Super-admin bulk test: one template message per lead to `NOTIFY_WHATSAPP_TO` only. */
  async sendLatestLeadsWhatsApp(limit = 10): Promise<{
    leadCount: number;
    recipientCount: number;
    messagesSent: number;
    failures: string[];
  }> {
    const get = <K extends keyof Env>(key: K) => this.config.get(key, { infer: true }) as Env[K];
    if (!get('NOTIFY_WHATSAPP_ENABLED')) {
      throw new BadRequestException('WhatsApp alerts are off. Set NOTIFY_WHATSAPP_ENABLED=yes in backend/.env');
    }
    const to = get('NOTIFY_WHATSAPP_TO');
    const settings = {
      token: get('WHATSAPP_ACCESS_TOKEN'),
      phoneNumberId: get('WHATSAPP_PHONE_NUMBER_ID'),
      template: get('WHATSAPP_TEMPLATE_NAME'),
      language: get('WHATSAPP_TEMPLATE_LANGUAGE'),
      graphVersion: get('META_GRAPH_VERSION'),
    };
    if (!settings.token || !settings.phoneNumberId) {
      throw new BadRequestException('WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID is missing');
    }
    if (!to.length) {
      throw new BadRequestException('NOTIFY_WHATSAPP_TO has no phone numbers');
    }

    const take = Math.min(Math.max(limit, 1), 10);
    const leads = await this.prisma.lead.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take,
      include: { owner: { select: { name: true } } },
    });
    if (!leads.length) throw new BadRequestException('There are no leads to send');

    const appUrl = get('APP_URL');
    const failures: string[] = [];
    let messagesSent = 0;
    for (const lead of leads) {
      const alert = this.leadAlert(lead, appUrl, false);
      try {
        await sendWhatsApp(settings, to, alert);
        messagesSent++;
        this.logger.log(`WhatsApp bulk: sent lead ${lead.id} to ${to.length} recipient(s)`);
      } catch (err) {
        const msg = (err as Error).message;
        failures.push(`${lead.name}: ${msg}`);
        this.logger.error(`WhatsApp bulk failed for lead ${lead.id}: ${msg}`);
      }
    }
    return { leadCount: leads.length, recipientCount: to.length, messagesSent, failures };
  }

  async deliver(leadId: string, enquiredAt: Date, repeat: boolean): Promise<void> {
    const get = <K extends keyof Env>(key: K) => this.config.get(key, { infer: true }) as Env[K];
    const email = get('NOTIFY_EMAIL_ENABLED');
    const whatsapp = get('NOTIFY_WHATSAPP_ENABLED');
    if (!email && !whatsapp) return;
    // Syncs import old leads in bulk; only fresh enquiries are worth an alert.
    if (Date.now() - enquiredAt.getTime() > get('NOTIFY_MAX_LEAD_AGE_MINUTES') * 60_000) return;

    const lead = await this.prisma.lead.findUnique({
      where: { id: leadId },
      include: {
        owner: {
          select: {
            name: true,
            email: true,
            phone: true,
            manager: { select: { email: true, phone: true, role: true } },
          },
        },
      },
    });
    if (!lead) return;

    const owner = get('NOTIFY_OWNER_AND_TEAM_LEAD') ? lead.owner : null;
    const teamLead = owner?.manager?.role === 'TEAM_LEAD' ? owner.manager : null;
    const alert = this.leadAlert(lead, get('APP_URL'), repeat);

    const jobs: Promise<void>[] = [];
    if (email) {
      const to = unique([...get('NOTIFY_EMAIL_TO'), owner?.email, teamLead?.email]).filter(
        (e) => !isSample(e),
      );
      const settings = {
        user: get('GMAIL_USER'),
        appPassword: get('GMAIL_APP_PASSWORD'),
        fromName: get('NOTIFY_FROM_NAME'),
      };
      if (!settings.user || !settings.appPassword || to.length === 0) {
        this.logger.warn('Email alerts are on but GMAIL_USER, GMAIL_APP_PASSWORD or recipients are missing');
      } else jobs.push(this.report('Email', to.length, sendEmail(settings, to, alert)));
    }
    if (whatsapp) {
      const to = unique([...get('NOTIFY_WHATSAPP_TO'), owner?.phone, teamLead?.phone]);
      const settings = {
        token: get('WHATSAPP_ACCESS_TOKEN'),
        phoneNumberId: get('WHATSAPP_PHONE_NUMBER_ID'),
        template: get('WHATSAPP_TEMPLATE_NAME'),
        language: get('WHATSAPP_TEMPLATE_LANGUAGE'),
        graphVersion: get('META_GRAPH_VERSION'),
      };
      if (!settings.token || !settings.phoneNumberId || to.length === 0) {
        this.logger.warn('WhatsApp alerts are on but the token, phone number id or recipients are missing');
      } else jobs.push(this.report('WhatsApp', to.length, sendWhatsApp(settings, to, alert)));
    }
    await Promise.all(jobs);
  }

  private leadAlert(
    lead: {
      id: string;
      name: string;
      phone: string;
      source: LeadSource;
      configuration: string | null;
      metaCampaignName: string | null;
      metaAnswers: unknown;
      owner: { name: string } | null;
    },
    appUrl: string,
    repeat: boolean,
  ): LeadAlert {
    const answers = Object.entries((lead.metaAnswers ?? {}) as Record<string, unknown>);
    const budget = answers.find(([k]) => /budget/i.test(k))?.[1];
    return {
      name: lead.name,
      phone: lead.phone,
      source: SOURCE[lead.source] ?? lead.source.replace(/_/g, ' ').toLowerCase(),
      details:
        [lead.configuration, typeof budget === 'string' ? `budget ${budget}` : null, lead.metaCampaignName]
          .filter(Boolean)
          .join(', ')
          .replace(/_/g, ' ') || 'No details given',
      assignedTo: lead.owner?.name ?? 'Nobody yet',
      repeat,
      link: `${appUrl}/leads/${lead.id}`,
    };
  }

  private async report(channel: string, count: number, job: Promise<void>): Promise<void> {
    try {
      await job;
      this.logger.log(`${channel} alert sent to ${count} recipient(s)`);
    } catch (err) {
      this.logger.error(`${channel} alert failed: ${(err as Error).message}`);
    }
  }
}
