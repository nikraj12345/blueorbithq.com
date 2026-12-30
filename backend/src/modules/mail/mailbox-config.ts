import type { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';

export interface MailboxAccount {
  label: string;
  email: string;
  password: string;
}

export interface MailServerConfig {
  enabled: boolean;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  /** Override when auto-detect fails (e.g. INBOX.Sent on cPanel). */
  sentFolder: string;
  accounts: MailboxAccount[];
}

const slot = (config: ConfigService<Env, true>, n: 1 | 2): MailboxAccount | null => {
  const email =
    n === 1
      ? config.get('MAILBOX_1_EMAIL', { infer: true })
      : config.get('MAILBOX_2_EMAIL', { infer: true });
  const password =
    n === 1
      ? config.get('MAILBOX_1_PASSWORD', { infer: true })
      : config.get('MAILBOX_2_PASSWORD', { infer: true });
  if (!email?.trim() || !password) return null;
  const labelRaw =
    n === 1
      ? config.get('MAILBOX_1_LABEL', { infer: true })
      : config.get('MAILBOX_2_LABEL', { infer: true });
  const label = labelRaw?.trim() || email.trim();
  return { label, email: email.trim().toLowerCase(), password };
};

export function loadMailServerConfig(config: ConfigService<Env, true>): MailServerConfig {
  const enabled = config.get('MAILBOX_ENABLED', { infer: true });
  const imapHost = config.get('MAILBOX_IMAP_HOST', { infer: true });
  const imapPort = config.get('MAILBOX_IMAP_PORT', { infer: true });
  const smtpHost = config.get('MAILBOX_SMTP_HOST', { infer: true });
  const smtpPort = config.get('MAILBOX_SMTP_PORT', { infer: true });
  const smtpSecure = config.get('MAILBOX_SMTP_SECURE', { infer: true });
  const sentFolder = config.get('MAILBOX_SENT_FOLDER', { infer: true })?.trim() ?? '';
  const accounts = [slot(config, 1), slot(config, 2)].filter((a): a is MailboxAccount => !!a);

  return {
    enabled,
    imapHost,
    imapPort,
    smtpHost,
    smtpPort,
    smtpSecure,
    sentFolder,
    accounts,
  };
}