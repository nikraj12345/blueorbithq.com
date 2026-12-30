import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { LeadSource, LeadStatus, LeadTemperature, MetaEventStatus, Role } from '@prisma/client';
import {
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { leadScope } from '../../common/access/access-policy';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { PaginationQueryDto, paginate, skipTake } from '../../common/dto/pagination.dto';
import { LowerTrim, Trim } from '../../common/dto/transforms';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { istCalendarDate } from './ad-metrics';
import { AdReportsService } from './ad-reports.service';
import { MetaApiError, MetaGraphClient, type MetaAdGraphInsights } from './meta-graph.client';
import { MAX_BACKFILL_DAYS, MetaIngestService } from './meta-ingest.service';

class ListEventsQuery extends PaginationQueryDto {
  @IsOptional() @IsEnum(MetaEventStatus) status?: MetaEventStatus;
}

function parseRange(from?: string, to?: string): { fromMs?: number; toMs?: number; metaSince?: string; metaUntil?: string } {
  const fromMs = from ? new Date(from).getTime() : undefined;
  const toMs = to ? new Date(to).getTime() : undefined;
  return {
    fromMs: fromMs != null && Number.isFinite(fromMs) ? fromMs : undefined,
    toMs: toMs != null && Number.isFinite(toMs) ? toMs : undefined,
    metaSince: fromMs != null && Number.isFinite(fromMs) ? istCalendarDate(new Date(fromMs)) : undefined,
    metaUntil: toMs != null && Number.isFinite(toMs) ? istCalendarDate(new Date(toMs)) : undefined,
  };
}

/** Prisma filter matching `consentAt ?? createdAt` used on the Meta Ads screen. */
function enquiryDateWhere(fromMs?: number, toMs?: number) {
  if (fromMs == null && toMs == null) return {};
  const span = {
    ...(fromMs != null ? { gte: new Date(fromMs) } : {}),
    ...(toMs != null ? { lte: new Date(toMs) } : {}),
  };
  return {
    OR: [
      { consentAt: { not: null, ...span } },
      { consentAt: null, createdAt: span },
    ],
  };
}

const metaLeadSourcesOr = () => [
  { source: { in: [LeadSource.META_FACEBOOK, LeadSource.META_INSTAGRAM, LeadSource.META_WHATSAPP] } },
  { metaLeadgenId: { not: null } },
  { metaAdName: { not: null } },
  { metaCampaignName: { not: null } },
];

function metaAdGroupKey(l: {
  metaAdId: string | null;
  metaAdName: string | null;
  metaFormId: string | null;
  metaFormName: string | null;
  metaCampaignId: string | null;
  metaCampaignName: string | null;
  source: LeadSource;
}): string {
  return (
    l.metaAdId ||
    l.metaAdName ||
    l.metaFormId ||
    l.metaFormName ||
    l.metaCampaignId ||
    l.metaCampaignName ||
    `untagged-${l.source}`
  );
}

const META_AD_LEAD_SELECT = {
  id: true,
  name: true,
  phone: true,
  source: true,
  status: true,
  temperature: true,
  configuration: true,
  location: true,
  city: true,
  createdAt: true,
  consentAt: true,
  firstContactedAt: true,
  nextFollowUpAt: true,
  metaLeadgenId: true,
  metaFormId: true,
  metaFormName: true,
  metaCampaignId: true,
  metaCampaignName: true,
  metaAdsetId: true,
  metaAdsetName: true,
  metaAdId: true,
  metaAdName: true,
  metaPlatform: true,
  metaIsOrganic: true,
  owner: { select: { id: true, name: true } },
} as const;

const META_AD_INSTANCE_SELECT = {
  ...META_AD_LEAD_SELECT,
  metaAnswers: true,
} as const;

class ReconcileDto {
  /** How far back to look. Omit for the default 48-hour window. */
  @IsOptional() @IsInt() @Min(1) @Max(MAX_BACKFILL_DAYS) days?: number;
}

class SimulateLeadDto {
  @Trim() @IsString() @Length(2, 120) fullName: string;
  @Trim() @IsString() @IsNotEmpty() phone: string;
  @LowerTrim() @IsOptional() @IsEmail() email?: string;
  @Trim() @IsOptional() @IsString() @MaxLength(80) city?: string;
  @IsIn(['fb', 'ig']) platform: 'fb' | 'ig';
  @Trim() @IsOptional() @IsString() @MaxLength(120) campaignName?: string;
  @Trim() @IsOptional() @IsString() @MaxLength(120) adName?: string;
  @Trim() @IsOptional() @IsString() @MaxLength(120) formName?: string;
  @Trim() @IsOptional() @IsString() @MaxLength(60) budget?: string;
  @Trim() @IsOptional() @IsString() @MaxLength(60) configuration?: string;
}

@ApiTags('Integrations: Meta')
@Roles(Role.ADMIN)
@Controller('integrations/meta')
export class MetaAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ingest: MetaIngestService,
    private readonly graph: MetaGraphClient,
    private readonly reports: AdReportsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Lead rows and duplicate submissions for one ad group (loaded when the detail panel opens). */
  @Get('ads/instances')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  async adInstances(
    @CurrentUser() actor: AuthUser,
    @Query('key') key: string,
    @Query('adId') adId?: string,
    @Query('formId') formId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const groupKey = key?.trim();
    if (!groupKey) throw new BadRequestException('key is required');

    const { fromMs, toMs } = parseRange(from, to);
    const eventTimeFilter =
      fromMs != null || toMs != null
        ? {
            receivedAt: {
              ...(fromMs != null ? { gte: new Date(fromMs) } : {}),
              ...(toMs != null ? { lte: new Date(toMs) } : {}),
            },
          }
        : {};

    const leadsRaw = await this.prisma.lead.findMany({
      where: {
        AND: [leadScope(actor)],
        deletedAt: null,
        OR: metaLeadSourcesOr(),
        ...enquiryDateWhere(fromMs, toMs),
        ...(adId ? { metaAdId: adId } : formId ? { metaFormId: formId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: META_AD_INSTANCE_SELECT,
    });
    const leads = adId || formId ? leadsRaw : leadsRaw.filter((l) => metaAdGroupKey(l) === groupKey);

    const dupFilter =
      adId || formId
        ? {
            OR: [...(adId ? [{ adId }] : []), ...(formId ? [{ formId }] : [])],
          }
        : null;

    const duplicateEventsRaw =
      dupFilter != null
        ? await this.prisma.metaLeadEvent.findMany({
            where: {
              status: MetaEventStatus.DUPLICATE,
              ...eventTimeFilter,
              ...dupFilter,
            },
            orderBy: { receivedAt: 'desc' },
            take: 500,
            select: {
              id: true,
              leadgenId: true,
              formId: true,
              adId: true,
              receivedAt: true,
              lead: { select: { id: true, name: true, phone: true, consentAt: true, createdAt: true } },
            },
          })
        : [];

    return {
      leads: leads.map((l) => ({
        ...l,
        createdAt: l.createdAt.toISOString(),
        consentAt: l.consentAt?.toISOString() ?? null,
        firstContactedAt: l.firstContactedAt?.toISOString() ?? null,
        nextFollowUpAt: l.nextFollowUpAt?.toISOString() ?? null,
        metaAnswers: l.metaAnswers as Record<string, string> | null,
      })),
      duplicateEvents: duplicateEventsRaw.map((e) => {
        const firstAt = e.lead?.consentAt ?? e.lead?.createdAt;
        return {
          id: e.id,
          leadgenId: e.leadgenId,
          receivedAt: e.receivedAt.toISOString(),
          previousEnquiredAt: firstAt?.toISOString() ?? null,
          leadId: e.lead?.id ?? null,
          leadName: e.lead?.name ?? null,
          phone: e.lead?.phone ?? null,
        };
      }),
    };
  }

  /** Live from Meta. Only ads the CRM has leads from; contains no lead data. */
  @Get('ads/:adId/setup')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  async adSetup(@Param('adId') adId: string) {
    const leads = await this.prisma.lead.findMany({
      where: { metaAdId: adId },
      distinct: ['metaFormId'],
      select: { metaFormId: true },
    });
    const inAccount = async () => (await this.reports.listAds().catch(() => [])).some((a) => a.id === adId);
    if (!leads.length && !(await inAccount())) throw new NotFoundException('Ad not found');
    try {
      return await this.graph.getAdSetup(
        adId,
        leads.flatMap((l) => (l.metaFormId ? [l.metaFormId] : [])),
      );
    } catch (err) {
      if (err instanceof MetaApiError) {
        throw new BadGatewayException(`Meta could not return this ad: ${err.message}`);
      }
      throw err;
    }
  }

  @Get('ads')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  async ads(
    @CurrentUser() actor: AuthUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const { fromMs, toMs, metaSince, metaUntil } = parseRange(from, to);
    const rangeActive = fromMs != null || toMs != null;
    const insightRange =
      metaSince || metaUntil
        ? {
            since: metaSince ?? metaUntil!,
            until: metaUntil ?? metaSince!,
          }
        : undefined;

    const eventTimeFilter =
      fromMs != null || toMs != null
        ? {
            receivedAt: {
              ...(fromMs != null ? { gte: new Date(fromMs) } : {}),
              ...(toMs != null ? { lte: new Date(toMs) } : {}),
            },
          }
        : {};

    const metaConfigured = this.graph.isConfigured;
    const pageIds = metaConfigured ? this.config.get('META_PAGE_IDS', { infer: true }) : [];

    const [leads, [submissionsByForm, submissionsByAd, duplicatesByForm, duplicatesByAd], metaBundle] =
      await Promise.all([
        this.prisma.lead.findMany({
          where: {
            AND: [leadScope(actor)],
            deletedAt: null,
            OR: metaLeadSourcesOr(),
            ...enquiryDateWhere(fromMs, toMs),
          },
          orderBy: { createdAt: 'desc' },
          select: META_AD_LEAD_SELECT,
        }),
        Promise.all([
          this.prisma.metaLeadEvent.groupBy({
            by: ['formId'],
            where: {
              formId: { not: null },
              status: { not: MetaEventStatus.FAILED },
              ...eventTimeFilter,
            },
            _count: { _all: true },
          }),
          this.prisma.metaLeadEvent.groupBy({
            by: ['adId'],
            where: {
              adId: { not: null },
              status: { not: MetaEventStatus.FAILED },
              ...eventTimeFilter,
            },
            _count: { _all: true },
          }),
          this.prisma.metaLeadEvent.groupBy({
            by: ['formId'],
            where: {
              formId: { not: null },
              status: MetaEventStatus.DUPLICATE,
              ...eventTimeFilter,
            },
            _count: { _all: true },
          }),
          this.prisma.metaLeadEvent.groupBy({
            by: ['adId'],
            where: {
              adId: { not: null },
              status: MetaEventStatus.DUPLICATE,
              ...eventTimeFilter,
            },
            _count: { _all: true },
          }),
        ]),
        metaConfigured
          ? Promise.all([
              this.reports.adInsightsMap(insightRange),
              this.reports.adsForMetaAdsMerge(rangeActive, metaSince, metaUntil),
              Promise.all(
                pageIds.map(async (pid) => {
                  try {
                    return await this.graph.listForms(pid);
                  } catch {
                    return [];
                  }
                }),
              ),
            ])
          : Promise.resolve(null),
      ]);

    const formStatusMap = new Map<string, string>();
    const adCreatedMap = new Map<string, string>();
    let adInsightsMap = new Map<string, MetaAdGraphInsights>();
    let mergeAds: Awaited<ReturnType<AdReportsService['adsForMetaAdsMerge']>> = [];
    if (metaBundle) {
      const [insights, merge, formLists] = metaBundle;
      adInsightsMap = insights;
      mergeAds = merge;
      for (const a of merge) adCreatedMap.set(a.id, a.createdTime);
      for (const forms of formLists) {
        for (const f of forms) formStatusMap.set(f.id, f.status);
      }
    }

    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

    type AdGroup = {
      key: string;
      adId: string | null;
      adName: string;
      adsetId: string | null;
      adsetName: string | null;
      campaignId: string | null;
      campaignName: string | null;
      formId: string | null;
      formName: string | null;
      formStatus: string | null;
      platform: 'fb' | 'ig' | 'wa';
      isOrganic: boolean | null;
      runStatus: 'RUNNING' | 'DONE';
      /** When the ad was created on Meta; null when Meta hasn't told us (no ad id, or not configured). */
      createdTime: string | null;
      totalLeads: number;
      openLeads: number;
      wonLeads: number;
      lostLeads: number;
      conversionRate: number;
      avgResponseMinutes: number | null;
      byStatus: Record<LeadStatus, number>;
      byTemp: Record<LeadTemperature, number>;
      firstLeadAt: string | null;
      lastLeadAt: string | null;
      platformTally: Map<string, number>;
      formTally: Map<string, number>;
      _responseSum: number;
      _responseCount: number;
    };

    const groups = new Map<string, AdGroup>();

    const formSubmissionCount = new Map(
      submissionsByForm.map((r) => [r.formId as string, r._count._all]),
    );
    const adSubmissionCount = new Map(submissionsByAd.map((r) => [r.adId as string, r._count._all]));
    const formDuplicateCount = new Map(duplicatesByForm.map((r) => [r.formId as string, r._count._all]));
    const adDuplicateCount = new Map(duplicatesByAd.map((r) => [r.adId as string, r._count._all]));

    for (const l of leads) {
      const key = metaAdGroupKey(l);

      const adName =
        l.metaAdName ||
        l.metaFormName ||
        l.metaCampaignName ||
        (l.source === LeadSource.META_INSTAGRAM
          ? 'Instagram Lead Ad'
          : l.source === LeadSource.META_WHATSAPP
            ? 'Click-to-WhatsApp Ad'
            : 'Facebook Lead Ad');

      const platform: 'fb' | 'ig' | 'wa' =
        l.metaPlatform === 'ig' || l.source === LeadSource.META_INSTAGRAM
          ? 'ig'
          : l.source === LeadSource.META_WHATSAPP
            ? 'wa'
            : 'fb';

      let g = groups.get(key);
      if (!g) {
        g = {
          key,
          adId: l.metaAdId,
          adName,
          adsetId: l.metaAdsetId,
          adsetName: l.metaAdsetName,
          campaignId: l.metaCampaignId,
          campaignName: l.metaCampaignName,
          formId: l.metaFormId,
          formName: l.metaFormName,
          formStatus: l.metaFormId ? (formStatusMap.get(l.metaFormId) ?? null) : null,
          platform,
          isOrganic: l.metaIsOrganic,
          runStatus: 'DONE',
          createdTime: l.metaAdId ? (adCreatedMap.get(l.metaAdId) ?? null) : null,
          totalLeads: 0,
          openLeads: 0,
          wonLeads: 0,
          lostLeads: 0,
          conversionRate: 0,
          avgResponseMinutes: null,
          byStatus: {
            NEW: 0,
            CONTACTED: 0,
            QUALIFIED: 0,
            VISIT_SCHEDULED: 0,
            VISIT_DONE: 0,
            NEGOTIATION: 0,
            WON: 0,
            LOST: 0,
          },
          byTemp: { HOT: 0, WARM: 0, COLD: 0 },
          firstLeadAt: (l.consentAt ?? l.createdAt).toISOString(),
          lastLeadAt: (l.consentAt ?? l.createdAt).toISOString(),
          platformTally: new Map(),
          formTally: new Map(),
          _responseSum: 0,
          _responseCount: 0,
        };
        groups.set(key, g);
      }

      const plat = l.metaPlatform ?? (l.source === LeadSource.META_INSTAGRAM ? 'ig' : 'fb');
      g.platformTally.set(plat, (g.platformTally.get(plat) ?? 0) + 1);
      if (l.metaFormName) {
        g.formTally.set(l.metaFormName, (g.formTally.get(l.metaFormName) ?? 0) + 1);
      }

      g.totalLeads += 1;
      g.byStatus[l.status] += 1;
      if (l.status === LeadStatus.WON) g.wonLeads += 1;
      else if (l.status === LeadStatus.LOST) g.lostLeads += 1;
      else g.openLeads += 1;

      if (l.temperature) g.byTemp[l.temperature] += 1;

      const enquired = (l.consentAt ?? l.createdAt).toISOString();
      if (!g.firstLeadAt || enquired < g.firstLeadAt) g.firstLeadAt = enquired;
      if (!g.lastLeadAt || enquired > g.lastLeadAt) g.lastLeadAt = enquired;

      if (l.firstContactedAt) {
        const mins = Math.max(
          0,
          Math.round((l.firstContactedAt.getTime() - (l.consentAt ?? l.createdAt).getTime()) / 60000),
        );
        g._responseSum += mins;
        g._responseCount += 1;
      }
    }

    // Ads that spent money (or are live) without producing a lead would otherwise be invisible.
    if (mergeAds.length > 0) {
      try {
        const known = new Set([...groups.values()].map((g) => g.adId).filter((id): id is string => !!id));
        for (const a of mergeAds) {
          if (known.has(a.id)) continue;
          if (rangeActive) {
            if (!(a.spend > 0 || a.impressions > 0 || a.status === 'ACTIVE')) continue;
          } else if (a.status !== 'ACTIVE' && !a.impressions) continue;
          groups.set(a.id, {
            key: a.id,
            adId: a.id,
            adName: a.name,
            adsetId: a.adset?.id ?? null,
            adsetName: a.adset?.name ?? null,
            campaignId: a.campaign?.id ?? null,
            campaignName: a.campaign?.name ?? null,
            formId: null,
            formName: null,
            formStatus: null,
            platform: 'fb',
            isOrganic: false,
            runStatus: 'DONE',
            createdTime: a.createdTime,
            totalLeads: 0,
            openLeads: 0,
            wonLeads: 0,
            lostLeads: 0,
            conversionRate: 0,
            avgResponseMinutes: null,
            byStatus: {
              NEW: 0,
              CONTACTED: 0,
              QUALIFIED: 0,
              VISIT_SCHEDULED: 0,
              VISIT_DONE: 0,
              NEGOTIATION: 0,
              WON: 0,
              LOST: 0,
            },
            byTemp: { HOT: 0, WARM: 0, COLD: 0 },
            firstLeadAt: null,
            lastLeadAt: null,
            platformTally: new Map(),
            formTally: new Map(),
            _responseSum: 0,
            _responseCount: 0,
          });
        }
      } catch {
        // Non-fatal: show the ads that have leads.
      }
    }

    const tallyFromMap = (counts: Map<string, number>) =>
      [...counts]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count);

    const duplicateCountFor = (g: AdGroup): number => {
      const formDup = g.formId ? formDuplicateCount.get(g.formId) : undefined;
      const adDup = g.adId ? adDuplicateCount.get(g.adId) : undefined;
      return rangeActive
        ? g.adId
          ? (adDup ?? 0)
          : (formDup ?? 0)
        : (formDup ?? adDup ?? 0);
    };

    const items = Array.from(groups.values()).map((g) => {
      const ins = g.adId ? (adInsightsMap.get(g.adId) ?? null) : null;
      const lastMs = g.lastLeadAt ? new Date(g.lastLeadAt).getTime() : 0;
      const formArchived = g.formStatus === 'ARCHIVED' || g.formStatus === 'DELETED';
      const formActive = g.formStatus === 'ACTIVE';
      const eff = ins?.effectiveStatus;
      const isRunning = eff
        ? eff === 'ACTIVE'
        : formActive
          ? true
          : formArchived
            ? false
            : lastMs >= sevenDaysAgo || g.openLeads > 0;

      const duplicateSubmissions = duplicateCountFor(g);

      /** Enquiries in the selected period: new leads + duplicate form fills that day/range. */
      const enquiriesInPeriod = rangeActive ? g.totalLeads + duplicateSubmissions : null;

      const formSubmissions = g.formId ? formSubmissionCount.get(g.formId) : undefined;
      const adSubmissions = g.adId ? adSubmissionCount.get(g.adId) : undefined;
      const metaSubmissions =
        enquiriesInPeriod != null
          ? enquiriesInPeriod
          : formSubmissions ?? adSubmissions ?? g.totalLeads;

      // CPL always from Meta insights (cost_per_result / cost_per_action_type / spend÷Meta leads).
      const computedCpl = ins?.costPerLead ?? null;

      return {
        platforms: tallyFromMap(g.platformTally),
        forms: tallyFromMap(g.formTally),
        key: g.key,
        adId: g.adId,
        adName: g.adName,
        adsetId: g.adsetId,
        adsetName: g.adsetName,
        campaignId: g.campaignId,
        campaignName: g.campaignName,
        formId: g.formId,
        formName: g.formName,
        formStatus: g.formStatus,
        platform: g.platform,
        isOrganic: g.isOrganic,
        runStatus: isRunning ? ('RUNNING' as const) : ('DONE' as const),
        effectiveStatus: ins?.effectiveStatus ?? null,
        createdTime: g.createdTime,
        totalLeads: metaSubmissions,
        crmLeads: g.totalLeads,
        duplicateSubmissions,
        duplicateEvents: [],
        openLeads: g.openLeads,
        wonLeads: g.wonLeads,
        lostLeads: g.lostLeads,
        conversionRate:
          g.totalLeads > 0 ? Math.round((g.wonLeads / g.totalLeads) * 1000) / 10 : 0,
        avgResponseMinutes: g._responseCount > 0 ? Math.round(g._responseSum / g._responseCount) : null,
        insights: ins
          ? {
              impressions: ins.impressions,
              reach: ins.reach,
              clicks: ins.clicks,
              uniqueClicks: ins.uniqueClicks,
              ctr: ins.ctr != null ? Math.round(ins.ctr * 100) / 100 : null,
              cpc: ins.cpc != null ? Math.round(ins.cpc * 100) / 100 : null,
              cpm: ins.cpm != null ? Math.round(ins.cpm * 100) / 100 : null,
              spend: ins.spend != null ? Math.round(ins.spend * 100) / 100 : null,
              frequency: ins.frequency != null ? Math.round(ins.frequency * 100) / 100 : null,
              costPerLead: computedCpl,
              metaLeads: ins.metaLeads,
              dateStart: ins.dateStart,
              dateStop: ins.dateStop,
              error: ins.error ?? null,
            }
          : null,
        byStatus: g.byStatus,
        byTemp: g.byTemp,
        firstLeadAt: g.firstLeadAt,
        lastLeadAt: g.lastLeadAt,
        leads: [],
      };
    });

    const visibleItems = rangeActive
      ? items.filter(
          (a) =>
            a.crmLeads > 0 ||
            (a.insights?.impressions ?? 0) > 0 ||
            (a.insights?.spend ?? 0) > 0 ||
            a.totalLeads > 0 ||
            a.duplicateSubmissions > 0,
        )
      : items;

    // Newest-created ad first; an ad Meta hasn't told us the creation time for falls back to its lead activity.
    visibleItems.sort((a, b) => {
      const av = a.createdTime ?? a.firstLeadAt ?? '';
      const bv = b.createdTime ?? b.firstLeadAt ?? '';
      return av < bv ? 1 : av > bv ? -1 : 0;
    });

    const runningAds = visibleItems.filter((a) => a.runStatus === 'RUNNING').length;
    let totalRespSum = 0;
    let totalRespCount = 0;
    let totalImpressions = 0;
    let totalClicks = 0;
    let totalSpend = 0;
    let hasSpend = false;
    for (const a of visibleItems) {
      const grp = groups.get(a.key);
      if (grp) {
        totalRespSum += grp._responseSum;
        totalRespCount += grp._responseCount;
      }
      if (a.insights?.impressions != null) totalImpressions += a.insights.impressions;
      if (a.insights?.clicks != null) totalClicks += a.insights.clicks;
      if (a.insights?.spend != null) {
        totalSpend += a.insights.spend;
        hasSpend = true;
      }
    }
    const totalWon = visibleItems.reduce((s, a) => s + a.wonLeads, 0);
    const totalDuplicateSubmissions = visibleItems.reduce((s, a) => s + a.duplicateSubmissions, 0);
    const avgCtr = totalImpressions > 0 ? Math.round((totalClicks / totalImpressions) * 10000) / 100 : null;

    return {
      summary: {
        totalAds: visibleItems.length,
        runningAds,
        doneAds: visibleItems.length - runningAds,
        totalMetaLeads: leads.length,
        totalDuplicateSubmissions,
        totalWon,
        avgResponseMinutes: totalRespCount > 0 ? Math.round(totalRespSum / totalRespCount) : null,
        totalImpressions,
        totalClicks,
        avgCtr,
        totalSpend: hasSpend ? Math.round(totalSpend * 100) / 100 : null,
        dateFrom: from ?? null,
        dateTo: to ?? null,
      },
      items: visibleItems,
    };
  }

  @Get('status')
  async status() {
    const [byStatus, lastEvent, inRotation] = await Promise.all([
      this.prisma.metaLeadEvent.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.metaLeadEvent.findFirst({
        orderBy: { receivedAt: 'desc' },
        select: { receivedAt: true, origin: true },
      }),
      this.prisma.user.findMany({
        where: { role: Role.SALES, isActive: true, receivesMetaLeads: true },
        select: { id: true, name: true, lastLeadAssignedAt: true },
        // Same order LeadAssignmentService.pickNextOwner uses, so the first entry is "next".
        orderBy: [{ lastLeadAssignedAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
      }),
    ]);
    return {
      configured: this.graph.isConfigured,
      webhookVerifyTokenSet: !!this.config.get('META_VERIFY_TOKEN', { infer: true }),
      pageIds: this.config.get('META_PAGE_IDS', { infer: true }),
      graphVersion: this.config.get('META_GRAPH_VERSION', { infer: true }),
      reconciliationEnabled: this.config.get('META_RECONCILIATION_ENABLED', { infer: true }),
      simulationAllowed: this.config.get('NODE_ENV', { infer: true }) !== 'production',
      lastEventAt: lastEvent?.receivedAt ?? null,
      counts: Object.fromEntries(byStatus.map((s) => [s.status, s._count._all])),
      rotation: inRotation,
    };
  }

  @Get('events')
  async events(@Query() q: ListEventsQuery) {
    const where = q.status ? { status: q.status } : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.metaLeadEvent.findMany({
        where,
        orderBy: { receivedAt: 'desc' },
        select: {
          id: true,
          leadgenId: true,
          formId: true,
          origin: true,
          status: true,
          attempts: true,
          lastError: true,
          receivedAt: true,
          processedAt: true,
          lead: { select: { id: true, name: true, owner: { select: { name: true } } } },
        },
        ...skipTake(q),
      }),
      this.prisma.metaLeadEvent.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  @Post('events/:id/retry')
  @HttpCode(200)
  async retry(@Param('id', ParseUUIDPipe) id: string) {
    const event = await this.prisma.metaLeadEvent.findUnique({ where: { id } });
    if (!event) throw new NotFoundException('Event not found');
    await this.prisma.metaLeadEvent.update({
      where: { id },
      data: { status: MetaEventStatus.PENDING, attempts: 0 },
    });
    await this.ingest.processEvent(id);
    return this.prisma.metaLeadEvent.findUniqueOrThrow({ where: { id } });
  }

  @Post('reconcile')
  @HttpCode(200)
  reconcile(@Body() dto: ReconcileDto) {
    return this.ingest.reconcile(dto.days ? dto.days * 86_400 : undefined);
  }

  /** Sends a fake Instant Form submission through the real pipeline (disabled in production). */
  @Post('simulate')
  simulate(@Body() dto: SimulateLeadDto) {
    if (this.config.get('NODE_ENV', { infer: true }) === 'production') {
      throw new ForbiddenException('Simulation is disabled in production');
    }
    return this.ingest.simulate(dto);
  }
}
