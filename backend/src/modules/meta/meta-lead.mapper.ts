import { LeadSource } from '@prisma/client';
import { normalizePhone } from '../../common/utils/phone';

/** Shape of GET /{leadgen_id} from the Meta Graph API (fields we request). */
export interface MetaGraphLead {
  id: string;
  created_time?: string;
  field_data?: { name: string; values: string[] }[];
  ad_id?: string;
  ad_name?: string;
  adset_id?: string;
  adset_name?: string;
  campaign_id?: string;
  campaign_name?: string;
  form_id?: string;
  form_name?: string;
  is_organic?: boolean;
  platform?: string; // "fb" | "ig"
}

export interface MappedMetaLead {
  name: string;
  phone: string | null;
  rawPhone: string | null;
  email: string | null;
  city: string | null;
  location: string | null;
  configuration: string | null;
  budgetText: string | null;
  source: LeadSource;
  answers: Record<string, string>;
  /** Custom-question answers that did not map to a CRM field */
  extraAnswers: Record<string, string>;
  attribution: {
    metaLeadgenId: string;
    metaFormId: string | null;
    metaFormName: string | null;
    metaCampaignId: string | null;
    metaCampaignName: string | null;
    metaAdsetId: string | null;
    metaAdsetName: string | null;
    metaAdId: string | null;
    metaAdName: string | null;
    metaPlatform: string | null;
    metaIsOrganic: boolean | null;
  };
  submittedAt: Date | null;
}

const NAME_KEYS = ['full_name', 'name'];
const PHONE_KEYS = ['phone_number', 'phone', 'mobile', 'mobile_number', 'whatsapp_number'];
const EMAIL_KEYS = ['email', 'email_address', 'work_email'];
const CITY_KEYS = ['city'];
const LOCATION_PATTERNS = [/locat/, /locality/, /area/, /sector/, /where.*(buy|look|want)/];
const CONFIG_PATTERNS = [/bhk/, /configuration/, /config/, /unit_type/, /property_type/, /size/];
const BUDGET_PATTERNS = [/budget/, /price_range/, /price/];

const normKey = (k: string) =>
  k
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
const titleCase = (s: string) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Maps Instant Form answers to CRM fields. Standard Meta fields (full_name, phone_number,
 * email, city) map directly; custom questions are matched by keyword (budget, BHK, location)
 * and anything else is kept in `extraAnswers` so no information is lost.
 */
export function mapMetaLead(lead: MetaGraphLead): MappedMetaLead {
  const answers: Record<string, string> = {};
  for (const f of lead.field_data ?? []) {
    const value = (f.values ?? []).filter(Boolean).join(', ').trim();
    if (value) answers[normKey(f.name)] = value;
  }

  const used = new Set<string>();
  const pick = (keys: string[]) => {
    for (const k of keys) {
      if (answers[k]) {
        used.add(k);
        return answers[k];
      }
    }
    return null;
  };
  const pickPattern = (patterns: RegExp[]) => {
    for (const [k, v] of Object.entries(answers)) {
      if (!used.has(k) && patterns.some((p) => p.test(k))) {
        used.add(k);
        return v;
      }
    }
    return null;
  };

  let name = pick(NAME_KEYS);
  if (!name) {
    const first = pick(['first_name']);
    const last = pick(['last_name']);
    name = [first, last].filter(Boolean).join(' ') || null;
  }
  const rawPhone = pick(PHONE_KEYS);
  const email = pick(EMAIL_KEYS);
  const city = pick(CITY_KEYS);
  const location = pickPattern(LOCATION_PATTERNS);
  const configuration = pickPattern(CONFIG_PATTERNS);
  const budgetText = pickPattern(BUDGET_PATTERNS);

  const extraAnswers: Record<string, string> = {};
  for (const [k, v] of Object.entries(answers)) if (!used.has(k)) extraAnswers[titleCase(k)] = v;

  const platform = lead.platform?.toLowerCase() ?? null;
  const source =
    platform === 'ig' || platform === 'instagram' ? LeadSource.META_INSTAGRAM : LeadSource.META_FACEBOOK;

  return {
    name: name?.slice(0, 120) || 'Meta lead',
    phone: normalizePhone(rawPhone),
    rawPhone,
    email: email ? email.toLowerCase() : null,
    city,
    location,
    configuration: configuration?.slice(0, 60) ?? null,
    budgetText,
    source,
    answers,
    extraAnswers,
    attribution: {
      metaLeadgenId: lead.id,
      metaFormId: lead.form_id ?? null,
      metaFormName: lead.form_name ?? null,
      metaCampaignId: lead.campaign_id ?? null,
      metaCampaignName: lead.campaign_name ?? null,
      metaAdsetId: lead.adset_id ?? null,
      metaAdsetName: lead.adset_name ?? null,
      metaAdId: lead.ad_id ?? null,
      metaAdName: lead.ad_name ?? null,
      metaPlatform: platform,
      metaIsOrganic: lead.is_organic ?? null,
    },
    submittedAt: lead.created_time ? new Date(lead.created_time) : null,
  };
}
