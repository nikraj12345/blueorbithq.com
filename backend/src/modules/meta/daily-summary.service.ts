import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { LeadStatus } from '@prisma/client';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { sendMail, sendTemplate } from '../notifications/channels';
import { istDate } from './ad-metrics';
import { AdReportsService } from './ad-reports.service';

const ACTION = 'daily_summary.sent';
const CLOSED = [LeadStatus.WON, LeadStatus.LOST];

@Injectable()
export class DailySummaryService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DailySummaryService.name);

  constructor(
    private readonly reports: AdReportsService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  private env<K extends keyof Env>(key: K): Env[K] {
    return this.config.get(key, { infer: true }) as Env[K];
  }

  onApplicationBootstrap(): void {
    if (this.env('NODE_ENV') === 'test' || !this.env('DAILY_SUMMARY_ENABLED')) return;
    this.scheduler.addInterval(
      'daily-summary',
      setInterval(() => void this.tick(), 5 * 60_000),
    );
    void this.tick();
  }

  onModuleDestroy(): void {
    if (this.scheduler.doesExist('interval', 'daily-summary')) this.scheduler.deleteInterval('daily-summary');
  }

  /** Sends once per day, at or after the configured hour (so a late start still sends). */
  private async tick(): Promise<void> {
    try {
      const hour = Number(
        new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit' }).format(new Date()),
      );
      if (hour < this.env('DAILY_SUMMARY_HOUR')) return;
      const todayStart = new Date(`${istDate(0)}T00:00:00+05:30`);
      const sent = await this.prisma.auditLog.count({
        where: { action: ACTION, createdAt: { gte: todayStart } },
      });
      if (!sent) await this.send();
    } catch (err) {
      this.logger.error(`Daily summary failed: ${(err as Error).message}`);
    }
  }

  async build() {
    const date = istDate(1);
    const start = new Date(`${date}T00:00:00+05:30`);
    const end = new Date(`${istDate(0)}T00:00:00+05:30`);
    const open = { deletedAt: null, status: { notIn: CLOSED } };
    const [ads, received, uncontacted, unassigned, followUps] = await Promise.all([
      // Two days, so that yesterday is a complete row.
      this.reports.daily(2).catch(() => null),
      this.prisma.lead.count({ where: { deletedAt: null, createdAt: { gte: start, lt: end } } }),
      this.prisma.lead.count({ where: { ...open, firstContactedAt: null } }),
      this.prisma.lead.count({ where: { ...open, ownerId: null } }),
      this.prisma.lead.count({
        where: { ...open, nextFollowUpAt: { lt: new Date(end.getTime() + 86_400_000) } },
      }),
    ]);
    const day = ads?.items.find((i) => i.date === date);
    const rupees = (n: number | null | undefined) =>
      n === null || n === undefined ? 'not available' : `₹${n.toLocaleString('en-IN')}`;
    const lines: [string, string][] = [
      ['Ad spend', rupees(day?.spend)],
      ['Leads (Meta)', day ? String(day.leads) : 'not available'],
      ['Cost per lead', day && !day.leads ? 'no leads' : rupees(day?.costPerLead)],
      ['Leads received in CRM', String(received)],
      ['Waiting for first call', String(uncontacted)],
      ['Unassigned', String(unassigned)],
      ['Follow-ups due today or overdue', String(followUps)],
    ];
    return { date, lines };
  }

  /** Emails and/or WhatsApps the summary through the lead-alert settings. */
  async send(): Promise<{ results: string[] }> {
    const { date, lines } = await this.build();
    const value = (label: string) => lines.find(([l]) => l === label)![1];
    const results: string[] = [];
    let delivered = false;
    const attempt = async (channel: string, to: string[], job: () => Promise<void>) => {
      if (!to.length) return void results.push(`${channel}: no recipients set`);
      try {
        await job();
        delivered = true;
        results.push(`${channel}: sent to ${to.length}`);
      } catch (err) {
        results.push(`${channel}: ${(err as Error).message}`);
      }
    };

    if (this.env('NOTIFY_EMAIL_ENABLED')) {
      const to = this.env('NOTIFY_EMAIL_TO');
      const body = lines.map(([k, v]) => `${k}: ${v}`).join('\n');
      await attempt('Email', to, () =>
        sendMail(
          {
            user: this.env('GMAIL_USER'),
            appPassword: this.env('GMAIL_APP_PASSWORD'),
            fromName: this.env('NOTIFY_FROM_NAME'),
          },
          to,
          {
            subject: `Daily summary for ${date}`,
            text: `${body}\n\n${this.env('APP_URL')}/ad-reports`,
            html: `<h2>Summary for ${date}</h2><table cellpadding="6">${lines
              .map(([k, v]) => `<tr><td>${k}</td><td><b>${v}</b></td></tr>`)
              .join('')}</table><p><a href="${this.env('APP_URL')}/ad-reports">Open reports</a></p>`,
          },
        ),
      );
    }
    if (this.env('NOTIFY_WHATSAPP_ENABLED')) {
      const to = this.env('NOTIFY_WHATSAPP_TO');
      await attempt('WhatsApp', to, () =>
        sendTemplate(
          {
            token: this.env('WHATSAPP_ACCESS_TOKEN'),
            phoneNumberId: this.env('WHATSAPP_PHONE_NUMBER_ID'),
            template: this.env('WHATSAPP_SUMMARY_TEMPLATE_NAME'),
            language: this.env('WHATSAPP_TEMPLATE_LANGUAGE'),
            graphVersion: this.env('META_GRAPH_VERSION'),
          },
          to,
          [
            date,
            value('Ad spend'),
            value('Leads (Meta)'),
            value('Cost per lead'),
            value('Waiting for first call'),
          ],
        ),
      );
    }
    if (!results.length) results.push('Email and WhatsApp are both switched off');
    // Only a delivered summary counts as "sent today"; failures are retried on the next tick.
    if (delivered) {
      await this.audit.log({ actorId: null, action: ACTION, entityType: 'meta', changes: { date } });
    }
    this.logger.log(`Daily summary for ${date}: ${results.join(' | ')}`);
    return { results };
  }
}
