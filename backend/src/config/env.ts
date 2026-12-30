import { z } from 'zod';

const csv = (value: string) =>
  value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

const bool = (value: string) => value.trim().toLowerCase() === 'true';

/** yes/no switches (true/false and 1/0 also work). */
const yesNo = (value: string) => ['yes', 'true', '1'].includes(value.trim().toLowerCase());

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:3100').transform(csv),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SECURE: z.string().default('false').transform(bool),

  META_APP_SECRET: z.string().default(''),
  META_VERIFY_TOKEN: z.string().default(''),
  META_ACCESS_TOKEN: z.string().default(''),
  META_GRAPH_VERSION: z.string().default('v27.0'),
  META_PAGE_IDS: z.string().default('').transform(csv),
  META_RECONCILIATION_ENABLED: z.string().default('true').transform(bool),
  /** How often leads are pulled from Meta's forms (auto-sync). Webhooks are instant; this is the safety net. */
  /** 0 = no periodic Meta form sync (webhooks / manual only). */
  META_SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(0).max(60).default(1),
  /** On API start, import everything from the last N days (Meta keeps leads 90 days). 0 disables. */
  META_STARTUP_BACKFILL_DAYS: z.coerce.number().int().min(0).max(90).default(90),
  /** Gemini API key for ad advice. Leave empty to switch the AI Insights page off. */
  GEMINI_API_KEY: z.string().default(''),
  AI_INSIGHTS_MODEL: z.string().default('gemini-3.5-flash-lite'),
  /** Each running ad is analysed at most once per this many hours. */
  /** 0 = do not schedule automatic Gemini ad analyses. */
  AI_INSIGHTS_INTERVAL_HOURS: z.coerce.number().int().min(0).max(24).default(2),

  /** Ad account to report on. Empty = the account of the newest lead's ad. */
  META_AD_ACCOUNT_ID: z.string().default(''),
  /** Pause/resume and budget changes from the CRM. Needs ads_management; spends real money. */
  META_MANAGEMENT_ENABLED: z.string().default('no').transform(yesNo),
  META_MAX_DAILY_BUDGET: z.coerce.number().positive().default(10_000),
  /** Uploading hashed lead contacts to Meta audiences. Needs ads_management and consent. */
  META_AUDIENCES_ENABLED: z.string().default('no').transform(yesNo),

  DAILY_SUMMARY_ENABLED: z.string().default('no').transform(yesNo),
  /** Hour of day (India time) after which yesterday's summary is sent. */
  DAILY_SUMMARY_HOUR: z.coerce.number().int().min(0).max(23).default(9),
  WHATSAPP_SUMMARY_TEMPLATE_NAME: z.string().default('daily_ad_summary'),

  /** New-lead alerts. See docs/NOTIFICATIONS.md. */
  APP_URL: z.string().default('http://localhost:3100'),
  NOTIFY_EMAIL_ENABLED: z.string().default('no').transform(yesNo),
  GMAIL_USER: z.string().default(''),
  GMAIL_APP_PASSWORD: z.string().default(''),
  NOTIFY_FROM_NAME: z.string().default('BlueOrbit HQ CRM'),
  NOTIFY_EMAIL_TO: z.string().default('').transform(csv),
  NOTIFY_WHATSAPP_ENABLED: z.string().default('no').transform(yesNo),
  WHATSAPP_ACCESS_TOKEN: z.string().default(''),
  WHATSAPP_PHONE_NUMBER_ID: z.string().default(''),
  WHATSAPP_TEMPLATE_NAME: z.string().default('new_lead_alert'),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().default('en'),
  NOTIFY_WHATSAPP_TO: z.string().default('').transform(csv),
  NOTIFY_OWNER_AND_TEAM_LEAD: z.string().default('yes').transform(yesNo),
  NOTIFY_MAX_LEAD_AGE_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),

  /** Super Admin cPanel / IMAP inboxes (see docs or README mail section). */
  MAILBOX_ENABLED: z.string().default('no').transform(yesNo),
  MAILBOX_IMAP_HOST: z.string().default(''),
  MAILBOX_IMAP_PORT: z.coerce.number().int().positive().default(993),
  MAILBOX_SMTP_HOST: z.string().default(''),
  MAILBOX_SMTP_PORT: z.coerce.number().int().positive().default(465),
  MAILBOX_SMTP_SECURE: z.string().default('true').transform(bool),
  MAILBOX_1_EMAIL: z.string().default(''),
  MAILBOX_1_PASSWORD: z.string().default(''),
  MAILBOX_1_LABEL: z.string().default(''),
  MAILBOX_2_EMAIL: z.string().default(''),
  MAILBOX_2_PASSWORD: z.string().default(''),
  MAILBOX_2_LABEL: z.string().default(''),
  /** IMAP folder for sent mail (cPanel often INBOX.Sent). Empty = auto-detect. */
  MAILBOX_SENT_FOLDER: z.string().default(''),

  /** When true, the API advertises demo mode (UI banner). Keep false in production. */
  DEMO_MODE: z.string().default('false').transform(bool),
});

export type Env = z.infer<typeof envSchema>;

/** Used by ConfigModule: fail fast at boot with a readable list of problems. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}
