import { ApiError, GoogleGenAI } from '@google/genai';
import {
  BadRequestException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import type { Prisma } from '@prisma/client';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { istCalendarDate } from './ad-metrics';
import { ADVICE_SCHEMA, ADVICE_SYSTEM, type AdAdvice } from './ad-advice';
import { MetaGraphClient } from './meta-graph.client';

function parseAnalysisRange(from?: string, to?: string) {
  const fromMs = from ? new Date(from).getTime() : undefined;
  const toMs = to ? new Date(to).getTime() : undefined;
  const metaSince =
    fromMs != null && Number.isFinite(fromMs) ? istCalendarDate(new Date(fromMs)) : undefined;
  const metaUntil = toMs != null && Number.isFinite(toMs) ? istCalendarDate(new Date(toMs)) : undefined;
  const insightRange =
    metaSince || metaUntil
      ? { since: metaSince ?? metaUntil!, until: metaUntil ?? metaSince! }
      : undefined;
  return {
    fromMs: fromMs != null && Number.isFinite(fromMs) ? fromMs : undefined,
    toMs: toMs != null && Number.isFinite(toMs) ? toMs : undefined,
    insightRange,
  };
}

function inLeadRange(d: Date, fromMs?: number, toMs?: number): boolean {
  const t = d.getTime();
  if (fromMs != null && t < fromMs) return false;
  if (toMs != null && t > toMs) return false;
  return true;
}

const JOB = 'ai-ad-insights';
/** How often to look for ads that are due; the per-ad limit is AI_INSIGHTS_INTERVAL_HOURS. */
const TICK_MS = 10 * 60_000;

/** Form questions that can hold a name, number or free text are never sent to the model. */
const PERSONAL_KEY = /name|phone|number|e?mail|what_is_your_location/i;

export function summariseAnswers(rows: unknown[]): Record<string, Record<string, number>> {
  const tally: Record<string, Record<string, number>> = {};
  for (const row of rows) {
    for (const [key, value] of Object.entries((row ?? {}) as Record<string, unknown>)) {
      if (PERSONAL_KEY.test(key) || typeof value !== 'string' || /@|\d{6,}/.test(value)) continue;
      tally[key] ??= {};
      tally[key][value] = (tally[key][value] ?? 0) + 1;
    }
  }
  // Many different values means people typed free text: drop the whole question.
  return Object.fromEntries(Object.entries(tally).filter(([, values]) => Object.keys(values).length <= 8));
}

const countBy = <T>(rows: T[], key: (row: T) => string) =>
  rows.reduce<Record<string, number>>((acc, r) => ({ ...acc, [key(r)]: (acc[key(r)] ?? 0) + 1 }), {});

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return 'Gemini usage limit reached. It will try again automatically.';
    if (isBusy(err)) return 'Google’s Gemini models are busy right now. It will try again automatically.';
    if (/api.?key/i.test(err.message) || err.status === 401 || err.status === 403) {
      return 'The Gemini API key was rejected. Check GEMINI_API_KEY.';
    }
  }
  return (err as Error).message.slice(0, 300);
}

/** Tried in order after AI_INSIGHTS_MODEL when Google reports it is overloaded or over quota. */
const FALLBACK_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash'];
const RETRY_WAIT_MS = 5_000;
const isBusy = (err: unknown) => err instanceof ApiError && [429, 500, 503].includes(err.status);

/** Older demo seed rows stored a flat metrics blob; the UI expects delivery + crm. */
function normalizeStoredMetrics(raw: unknown): Record<string, unknown> {
  const m = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (m.delivery && m.crm) return m;
  const crm = (m.crm && typeof m.crm === 'object' ? m.crm : {}) as Record<string, unknown>;
  return {
    ...m,
    delivery: {
      impressions: typeof m.impressions === 'number' ? m.impressions : null,
      ctr: typeof m.ctr === 'number' ? m.ctr : null,
      spend: typeof m.spend === 'number' ? m.spend : null,
      costPerLead:
        typeof m.cpl === 'number' ? m.cpl : typeof m.costPerLead === 'number' ? m.costPerLead : null,
    },
    crm: {
      totalLeads: typeof m.leads === 'number' ? m.leads : typeof crm.totalLeads === 'number' ? crm.totalLeads : 0,
      neverContacted: typeof crm.neverContacted === 'number' ? crm.neverContacted : 0,
      unassigned: typeof crm.unassigned === 'number' ? crm.unassigned : 0,
    },
  };
}

function normalizeStoredAdvice(raw: unknown): AdAdvice {
  const a = (raw && typeof raw === 'object' ? raw : {}) as Partial<AdAdvice>;
  return {
    verdict: a.verdict ?? 'KEEP',
    score: typeof a.score === 'number' ? a.score : 0,
    headline: a.headline ?? 'AI insight',
    summary: a.summary ?? '',
    whatsWorking: Array.isArray(a.whatsWorking) ? a.whatsWorking : [],
    problems: Array.isArray(a.problems) ? a.problems : [],
    actions: Array.isArray(a.actions) ? a.actions : [],
    creativeIdeas: Array.isArray(a.creativeIdeas) ? a.creativeIdeas : [],
    watchNext: Array.isArray(a.watchNext) ? a.watchNext : [],
  };
}

function serializeReport<T extends { metrics: unknown; advice: unknown; createdAt: Date }>(
  row: T,
  intervalMs: number,
) {
  return {
    ...row,
    metrics: normalizeStoredMetrics(row.metrics),
    advice: normalizeStoredAdvice(row.advice),
    nextRunAt: new Date(row.createdAt.getTime() + intervalMs),
  };
}

@Injectable()
export class AiInsightsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AiInsightsService.name);
  private running: Promise<void> | null = null;
  private lastError: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly graph: MetaGraphClient,
    private readonly config: ConfigService<Env, true>,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  get isConfigured(): boolean {
    return !!this.config.get('GEMINI_API_KEY', { infer: true }) && this.graph.isConfigured;
  }

  private get intervalMs(): number {
    return this.config.get('AI_INSIGHTS_INTERVAL_HOURS', { infer: true }) * 3_600_000;
  }

  onApplicationBootstrap(): void {
    if (!this.isConfigured) return;
    if (this.config.get('AI_INSIGHTS_INTERVAL_HOURS', { infer: true }) < 1) return;
    this.scheduler.addInterval(
      JOB,
      setInterval(() => void this.run(), TICK_MS),
    );
    void this.run();
  }

  onModuleDestroy(): void {
    if (this.scheduler.doesExist('interval', JOB)) this.scheduler.deleteInterval(JOB);
  }

  /** Analyses every running ad that has no report within the interval. Never overlaps itself. */
  run(): Promise<void> {
    if (!this.isConfigured) return Promise.resolve();
    this.running ??= this.analyseDueAds().finally(() => (this.running = null));
    return this.running;
  }

  /** Latest Gemini report for one ad (meta-ads detail panel). */
  async forAd(adId: string) {
    const report = await this.prisma.adInsightReport.findFirst({
      where: { adId },
      orderBy: { createdAt: 'desc' },
    });
    return {
      configured: this.isConfigured,
      model: this.config.get('AI_INSIGHTS_MODEL', { infer: true }),
      running: !!this.running,
      lastError: this.lastError,
      report: report ? serializeReport(report, this.intervalMs) : null,
    };
  }

  /**
   * Runs Gemini for one ad. Pass `force=true` to ignore the interval throttle.
   * Optional `from` / `to` (ISO) align analysis with the Meta Ads date filter.
   */
  async runForAd(
    adId: string,
    adName: string,
    opts?: { force?: boolean; from?: string; to?: string },
  ): Promise<{ started: boolean; skipped?: boolean }> {
    if (!this.isConfigured) {
      throw new BadRequestException(
        'AI insights need GEMINI_API_KEY and Meta (META_ACCESS_TOKEN) in backend/.env',
      );
    }
    if (!opts?.force) {
      const recent = await this.prisma.adInsightReport.findFirst({
        where: { adId, createdAt: { gt: new Date(Date.now() - this.intervalMs) } },
        select: { id: true },
      });
      if (recent) return { started: false, skipped: true };
    }
    const client = new GoogleGenAI({ apiKey: this.config.get('GEMINI_API_KEY', { infer: true }) });
    const range = parseAnalysisRange(opts?.from, opts?.to);
    await this.analyse(client, { id: adId, name: adName }, range);
    return { started: true };
  }

  async overview() {
    const reports = await this.prisma.adInsightReport.findMany({
      where: { createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } },
      orderBy: { createdAt: 'desc' },
      distinct: ['adId'],
    });
    return {
      configured: this.isConfigured,
      model: this.config.get('AI_INSIGHTS_MODEL', { infer: true }),
      intervalHours: this.config.get('AI_INSIGHTS_INTERVAL_HOURS', { infer: true }),
      running: !!this.running,
      lastError: this.lastError,
      reports: reports.map((r) => serializeReport(r, this.intervalMs)),
    };
  }

  private async activeAds(): Promise<{ id: string; name: string }[]> {
    const known = await this.prisma.lead.findMany({
      where: { deletedAt: null, metaAdId: { not: null } },
      distinct: ['metaAdId'],
      select: { metaAdId: true, metaAdName: true },
      orderBy: { createdAt: 'desc' },
    });
    if (known.length === 0) return [];
    try {
      return await this.graph.listActiveAds(known[0].metaAdId!);
    } catch (err) {
      // No account-level access: check the ads we have leads for, one by one.
      this.logger.warn(`Could not list ads in the account: ${(err as Error).message}`);
      const checked = await Promise.all(
        known.map(async (k) => ({
          k,
          status: (await this.graph.getAdInsights(k.metaAdId!)).effectiveStatus,
        })),
      );
      return checked
        .filter((c) => c.status === 'ACTIVE')
        .map((c) => ({ id: c.k.metaAdId!, name: c.k.metaAdName ?? c.k.metaAdId! }));
    }
  }

  private async analyseDueAds(): Promise<void> {
    try {
      const client = new GoogleGenAI({ apiKey: this.config.get('GEMINI_API_KEY', { infer: true }) });
      for (const ad of await this.activeAds()) {
        const recent = await this.prisma.adInsightReport.findFirst({
          where: { adId: ad.id, createdAt: { gt: new Date(Date.now() - this.intervalMs) } },
          select: { id: true },
        });
        if (!recent) await this.analyse(client, ad);
      }
      this.lastError = null;
    } catch (err) {
      this.lastError = describeError(err);
      this.logger.error(`AI insights run failed: ${this.lastError}`);
    }
  }

  private async metricsFor(
    adId: string,
    range?: { fromMs?: number; toMs?: number; insightRange?: { since: string; until: string } },
  ) {
    const [delivery, context, leadsRaw] = await Promise.all([
      this.graph.getAdInsights(adId, range?.insightRange),
      this.graph.getAdContext(adId),
      this.prisma.lead.findMany({
        where: { metaAdId: adId, deletedAt: null },
        select: {
          status: true,
          temperature: true,
          ownerId: true,
          firstContactedAt: true,
          consentAt: true,
          createdAt: true,
          metaPlatform: true,
          metaFormName: true,
          metaAnswers: true,
        },
      }),
    ]);
    const leads = leadsRaw.filter((l) =>
      inLeadRange(l.consentAt ?? l.createdAt, range?.fromMs, range?.toMs),
    );
    return {
      analysisPeriod: range?.insightRange ?? 'lifetime',
      delivery,
      ...context,
      crm: {
        totalLeads: leads.length,
        unassigned: leads.filter((l) => !l.ownerId).length,
        neverContacted: leads.filter((l) => !l.firstContactedAt).length,
        byStage: countBy(leads, (l) => l.status),
        byTemperature: countBy(leads, (l) => l.temperature ?? 'NOT_RATED'),
        byPlatform: countBy(leads, (l) => l.metaPlatform ?? 'unknown'),
        byForm: countBy(leads, (l) => l.metaFormName ?? 'unknown'),
        formAnswers: summariseAnswers(leads.map((l) => l.metaAnswers)),
      },
    };
  }

  /** Two tries per model, then the next one: overload errors are usually brief and per model. */
  private async generate(client: GoogleGenAI, contents: string) {
    const primary = this.config.get('AI_INSIGHTS_MODEL', { infer: true });
    let failure: unknown;
    for (const model of new Set([primary, ...FALLBACK_MODELS])) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const response = await client.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction: ADVICE_SYSTEM,
              responseMimeType: 'application/json',
              responseJsonSchema: ADVICE_SCHEMA,
              maxOutputTokens: 16000,
            },
          });
          return { response, model };
        } catch (err) {
          // A fallback this key cannot use (404) is skipped; any other error is real.
          const missing = model !== primary && err instanceof ApiError && err.status === 404;
          if (!isBusy(err) && !missing) throw err;
          if (!missing) failure = err;
          this.logger.warn(`${model} unavailable (${(err as ApiError).status}), attempt ${attempt}`);
          if (missing) break;
          await new Promise((resolve) => setTimeout(resolve, RETRY_WAIT_MS * attempt));
        }
      }
    }
    throw failure;
  }

  private async analyse(
    client: GoogleGenAI,
    ad: { id: string; name: string },
    range?: { fromMs?: number; toMs?: number; insightRange?: { since: string; until: string } },
  ): Promise<void> {
    const metrics = await this.metricsFor(ad.id, range);
    const { response, model } = await this.generate(client, JSON.stringify({ adName: ad.name, ...metrics }));
    const finish = response.candidates?.[0]?.finishReason;
    if (!response.text || finish !== 'STOP') {
      throw new Error(`Gemini returned no advice (finish reason: ${finish ?? 'none'})`);
    }
    const advice = JSON.parse(response.text) as AdAdvice;
    advice.score = Math.max(0, Math.min(100, advice.score));
    await this.prisma.adInsightReport.create({
      data: {
        adId: ad.id,
        adName: ad.name,
        model,
        metrics: metrics as unknown as Prisma.InputJsonValue,
        advice: advice as unknown as Prisma.InputJsonValue,
      },
    });
    this.logger.log(`AI insights saved for ad ${ad.id}`);
  }
}
