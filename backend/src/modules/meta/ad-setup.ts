/** Turns Meta's campaign / ad set / ad / form objects into what the Setup tab shows. */

export interface Row {
  label: string;
  value: string;
}

type Obj = Record<string, unknown>;
type Text = { text?: string };
type Named = { id?: string; name?: string };

export interface RawCreative {
  thumbnail_url?: string;
  image_url?: string;
  title?: string;
  body?: string;
  call_to_action_type?: string;
  object_story_spec?: { video_data?: StoryData; link_data?: StoryData };
  asset_feed_spec?: {
    titles?: Text[];
    bodies?: Text[];
    descriptions?: Text[];
    videos?: { thumbnail_url?: string }[];
    images?: { url?: string }[];
    call_to_action_types?: string[];
    call_to_actions?: { value?: { lead_gen_form_id?: string } }[];
    ad_formats?: string[];
  };
}

interface StoryData {
  title?: string;
  name?: string;
  message?: string;
  description?: string;
  link_description?: string;
  image_url?: string;
  call_to_action?: { type?: string; value?: { lead_gen_form_id?: string } };
}

interface City {
  name?: string;
  region?: string;
  radius?: number;
  distance_unit?: string;
}

interface Geo {
  countries?: string[];
  regions?: Named[];
  cities?: City[];
  zips?: Named[];
  custom_locations?: { address_string?: string; name?: string; radius?: number; distance_unit?: string }[];
  location_types?: string[];
}

export interface RawTargeting {
  age_min?: number;
  age_max?: number;
  age_range?: number[];
  genders?: number[];
  geo_locations?: Geo;
  excluded_geo_locations?: Geo;
  flexible_spec?: Record<string, unknown>[];
  exclusions?: Record<string, unknown>;
  custom_audiences?: Named[];
  excluded_custom_audiences?: Named[];
  targeting_automation?: { advantage_audience?: number };
  publisher_platforms?: string[];
  facebook_positions?: string[];
  instagram_positions?: string[];
  messenger_positions?: string[];
  audience_network_positions?: string[];
  device_platforms?: string[];
}

export interface RawAdSet extends Obj {
  name?: string;
  effective_status?: string;
  daily_budget?: string;
  lifetime_budget?: string;
  bid_strategy?: string;
  bid_amount?: number;
  billing_event?: string;
  optimization_goal?: string;
  destination_type?: string;
  start_time?: string;
  end_time?: string;
  attribution_spec?: { event_type: string; window_days: number }[];
  promoted_object?: { page_id?: string };
  targeting?: RawTargeting;
}

export interface RawCampaign extends Obj {
  name?: string;
  objective?: string;
  effective_status?: string;
  buying_type?: string;
  daily_budget?: string;
  lifetime_budget?: string;
  bid_strategy?: string;
  special_ad_categories?: string[];
  start_time?: string;
  stop_time?: string;
}

export interface RawAd {
  name?: string;
  effective_status?: string;
  created_time?: string;
  preview_shareable_link?: string;
  creative?: RawCreative;
  adset?: RawAdSet;
  campaign?: RawCampaign;
}

export interface RawForm {
  id: string;
  name?: string;
  status?: string;
  locale?: string;
  phone_otp_verification_type?: string;
  questions?: { label?: string; key?: string; type?: string; options?: { value?: string }[] }[];
  context_card?: { title?: string; content?: string[] };
  question_page_custom_headline?: string;
  thank_you_page?: { title?: string; body?: string; button_text?: string; business_phone_number?: string };
}

const NAMES: Record<string, string> = {
  OUTCOME_LEADS: 'Leads',
  OUTCOME_TRAFFIC: 'Traffic',
  OUTCOME_AWARENESS: 'Awareness',
  OUTCOME_ENGAGEMENT: 'Engagement',
  OUTCOME_SALES: 'Sales',
  LOWEST_COST_WITHOUT_CAP: 'Highest volume (no cost cap)',
  LOWEST_COST_WITH_BID_CAP: 'Bid cap',
  COST_CAP: 'Cost per result cap',
  LEAD_GENERATION: 'Maximise number of leads',
  QUALITY_LEAD: 'Maximise quality of leads',
  ON_AD: 'Instant form inside Facebook / Instagram',
  an: 'Audience Network',
};

/** "FACEBOOK_STORIES" -> "Facebook stories" */
const words = (v: string) =>
  NAMES[v] ??
  v
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

const unique = (values: (string | undefined | null)[]) => [
  ...new Set(values.filter((v): v is string => !!v)),
];
const rows = (pairs: [string, string | null | undefined | false][]): Row[] =>
  pairs.flatMap(([label, value]) => (value ? [{ label, value }] : []));

const ZERO_DECIMAL = ['CLP', 'COP', 'CRC', 'HUF', 'ISK', 'IDR', 'JPY', 'KRW', 'PYG', 'TWD', 'VND'];

/** Meta sends money in the currency's smallest unit. */
function money(minor: string | number | undefined, currency: string): string | null {
  const n = Number(minor);
  if (!n) return null;
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(
    ZERO_DECIMAL.includes(currency) ? n : n / 100,
  );
}

const date = (iso: string | undefined, timeZone: string) =>
  iso
    ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(
        new Date(iso),
      )
    : null;

const unit = (u?: string) => (u === 'mile' ? 'mi' : 'km');

function places(geo: Geo | undefined): string | null {
  if (!geo) return null;
  return (
    [
      ...(geo.cities ?? []).map((c) =>
        c.radius ? `${c.name} + ${c.radius} ${unit(c.distance_unit)}` : (c.name ?? ''),
      ),
      ...(geo.regions ?? []).map((r) => `${r.name} (whole region)`),
      ...(geo.countries ?? []),
      ...(geo.zips ?? []).map((z) => z.name ?? ''),
      ...(geo.custom_locations ?? []).map(
        (l) => `${l.name ?? l.address_string ?? 'Pinned location'} + ${l.radius} ${unit(l.distance_unit)}`,
      ),
    ]
      .filter(Boolean)
      .join(' · ') || null
  );
}

/** Interests, behaviours, income bands and so on. Each group must match; items within it are "any of". */
function detailedTargeting(spec: Record<string, unknown> | undefined): string[] {
  return Object.values(spec ?? {}).flatMap((list) =>
    Array.isArray(list) ? list.map((i) => (i as Named).name).filter((n): n is string => !!n) : [],
  );
}

export function creativeFormIds(c: RawCreative | undefined): string[] {
  return unique([
    ...(c?.asset_feed_spec?.call_to_actions ?? []).map((a) => a.value?.lead_gen_form_id),
    c?.object_story_spec?.video_data?.call_to_action?.value?.lead_gen_form_id,
    c?.object_story_spec?.link_data?.call_to_action?.value?.lead_gen_form_id,
  ]);
}

function mapCreative(c: RawCreative | undefined) {
  const feed = c?.asset_feed_spec;
  const story = c?.object_story_spec?.video_data ?? c?.object_story_spec?.link_data;
  const media = unique([
    ...(feed?.videos ?? []).map((v) => v.thumbnail_url),
    ...(feed?.images ?? []).map((i) => i.url),
    story?.image_url,
  ]);
  const format = feed?.ad_formats?.[0] ?? (c?.object_story_spec?.video_data ? 'SINGLE_VIDEO' : undefined);
  return {
    format: format ? words(format) : null,
    thumbnails: (media.length ? media : unique([c?.image_url, c?.thumbnail_url])).slice(0, 4),
    headlines: unique([c?.title, story?.title, story?.name, ...(feed?.titles ?? []).map((t) => t.text)]),
    texts: unique([c?.body, story?.message, ...(feed?.bodies ?? []).map((t) => t.text)]),
    descriptions: unique([
      story?.link_description,
      story?.description,
      ...(feed?.descriptions ?? []).map((t) => t.text),
    ]),
    buttons: unique([
      c?.call_to_action_type,
      story?.call_to_action?.type,
      ...(feed?.call_to_action_types ?? []),
    ]).map(words),
  };
}

const OTP: Record<string, string> = {
  OTP_REQUIRED: 'Required: the phone number must be confirmed by SMS code',
  OTP_OPTIONAL: 'Optional: people can submit without confirming',
  NOT_ENABLED: 'Off: phone numbers are not checked',
};

export type OtpState = 'ENABLED' | 'OPTIONAL' | 'DISABLED' | 'UNKNOWN';

const OTP_STATE: Record<string, OtpState> = {
  OTP_REQUIRED: 'ENABLED',
  OTP_OPTIONAL: 'OPTIONAL',
  NOT_ENABLED: 'DISABLED',
};

/** One answer for the ad, from the form(s) attached to it now. Anything unclear stays UNKNOWN. */
function adOtp(current: RawForm[]): OtpState {
  const states = new Set(current.map((f) => OTP_STATE[f.phone_otp_verification_type ?? ''] ?? 'UNKNOWN'));
  return states.size === 1 ? [...states][0]! : 'UNKNOWN';
}

function mapForm(f: RawForm) {
  return {
    id: f.id,
    name: f.name ?? 'Instant form',
    status: f.status ? words(f.status) : null,
    // Never guess: older forms come back without the setting.
    otp: OTP[f.phone_otp_verification_type ?? ''] ?? 'Not reported by Meta for this form',
    otpRequired: f.phone_otp_verification_type === 'OTP_REQUIRED',
    introTitle: f.context_card?.title ?? null,
    introText: f.context_card?.content?.join('\n') ?? null,
    questionsTitle: f.question_page_custom_headline ?? null,
    questions: (f.questions ?? []).map((q) => ({
      label: q.label ?? q.key ?? '',
      type: q.type === 'CUSTOM' ? (q.options?.length ? 'Multiple choice' : 'Short answer') : 'Filled by Meta',
      options: unique((q.options ?? []).map((o) => o.value)),
    })),
    thankYou: rows([
      ['Title', f.thank_you_page?.title],
      ['Message', f.thank_you_page?.body],
      ['Button', f.thank_you_page?.button_text],
      ['Phone', f.thank_you_page?.business_phone_number],
    ]),
  };
}

export function mapAdSetup(ad: RawAd, forms: RawForm[], currency: string, timeZone: string) {
  const set = ad.adset ?? {};
  const camp = ad.campaign ?? {};
  const t = set.targeting ?? {};
  const advantage = t.targeting_automation?.advantage_audience === 1;
  const budget = (o: RawAdSet | RawCampaign) =>
    (o.daily_budget && `${money(o.daily_budget, currency)} per day`) ||
    (o.lifetime_budget && Number(o.lifetime_budget) > 0 && `${money(o.lifetime_budget, currency)} lifetime`);
  const bid = set.bid_strategy ?? camp.bid_strategy;
  const campaignBudget = budget(camp);

  const positions = (
    [
      ['Facebook', t.facebook_positions],
      ['Instagram', t.instagram_positions],
      ['Messenger', t.messenger_positions],
      ['Audience Network', t.audience_network_positions],
    ] as const
  ).map(([label, list]): [string, string | undefined] => [label, list?.map(words).join(', ')]);

  const attached = creativeFormIds(ad.creative);
  const isCurrent = (f: RawForm) => attached.includes(f.id);

  return {
    otpState: adOtp(forms.filter(isCurrent)),
    name: ad.name ?? '',
    previewUrl: ad.preview_shareable_link ?? null,
    creative: mapCreative(ad.creative),
    campaign: rows([
      ['Name', camp.name],
      ['Status', camp.effective_status && words(camp.effective_status)],
      ['Objective', camp.objective && words(camp.objective)],
      ['Buying type', camp.buying_type && words(camp.buying_type)],
      ['Budget', campaignBudget && `${campaignBudget} (shared by its ad sets)`],
      ['Special ad category', camp.special_ad_categories?.map(words).join(', ') || 'None'],
      ['Starts', date(camp.start_time, timeZone)],
      ['Ends', date(camp.stop_time, timeZone)],
    ]),
    adSet: rows([
      ['Name', set.name],
      ['Status', set.effective_status && words(set.effective_status)],
      ['Budget', budget(set) || (campaignBudget ? 'Set on the campaign' : null)],
      ['Goal', set.optimization_goal && words(set.optimization_goal)],
      ['Leads collected on', set.destination_type && words(set.destination_type)],
      ['Bidding', bid && words(bid)],
      ['Bid amount', money(set.bid_amount, currency)],
      ['Charged per', set.billing_event && words(set.billing_event)],
      [
        'Attribution',
        set.attribution_spec
          ?.map((a) => `${a.window_days}-day ${words(a.event_type).toLowerCase()}`)
          .join(', '),
      ],
      ['Starts', date(set.start_time, timeZone)],
      ['Ends', date(set.end_time, timeZone) ?? 'No end date (runs until paused)'],
    ]),
    audience: rows([
      ['Locations', places(t.geo_locations)],
      [
        'Who counts as there',
        t.geo_locations?.location_types?.includes('home') &&
          (t.geo_locations.location_types.includes('recent')
            ? 'People living in or recently in these places'
            : 'People living in these places'),
      ],
      ['Excluded locations', places(t.excluded_geo_locations)],
      // With Advantage+ audience the age range is a suggestion and only the minimum is a limit.
      [
        'Age',
        advantage
          ? `${t.age_min ?? 18}+ (limit)`
          : `${t.age_min ?? 18} to ${t.age_max ?? 65}${(t.age_max ?? 65) >= 65 ? '+' : ''}`,
      ],
      ['Suggested age', advantage && t.age_range?.length === 2 && `${t.age_range[0]} to ${t.age_range[1]}`],
      ['Gender', t.genders?.length === 1 ? (t.genders[0] === 1 ? 'Men' : 'Women') : 'All'],
      ['Custom audiences', t.custom_audiences?.map((a) => a.name ?? a.id).join(', ')],
      ['Excluded audiences', t.excluded_custom_audiences?.map((a) => a.name ?? a.id).join(', ')],
      ['Advantage+ audience', advantage ? 'On' : 'Off'],
    ]),
    advantageAudience: advantage,
    interestGroups: (t.flexible_spec ?? []).map(detailedTargeting).filter((g) => g.length > 0),
    excludedInterests: detailedTargeting(t.exclusions),
    placements: t.publisher_platforms?.length
      ? rows([
          ['Platforms', t.publisher_platforms.map(words).join(', ')],
          ...positions,
          ['Devices', t.device_platforms?.map(words).join(', ')],
        ])
      : rows([
          ['Placements', 'Advantage+ (Meta chooses automatically)'],
          ['Devices', t.device_platforms?.map(words).join(', ')],
        ]),
    // The form on the ad now comes first; the others collected earlier leads from this ad.
    forms: [...forms]
      .sort((a, b) => Number(isCurrent(b)) - Number(isCurrent(a)))
      .map((f) => ({ ...mapForm(f), current: isCurrent(f) })),
  };
}

export type AdSetup = ReturnType<typeof mapAdSetup>;
