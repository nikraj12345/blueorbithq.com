import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { loadMailServerConfig, type MailboxAccount } from './mailbox-config';
import type { MailFolder } from './mail-folder.util';
import { MAIL_PAGE_SIZE_DEFAULT, MAIL_PAGE_SIZE_MAX, MailImapService } from './mail-imap.service';

@Injectable()
export class MailService {
  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly imap: MailImapService,
  ) {}

  private cfg() {
    const c = loadMailServerConfig(this.config);
    if (!c.enabled) {
      throw new ServiceUnavailableException(
        'Mail inbox is disabled. Set MAILBOX_ENABLED=yes and configure mailboxes in the server environment.',
      );
    }
  }

  private account(email: string): MailboxAccount {
    const normalized = email.trim().toLowerCase();
    const found = loadMailServerConfig(this.config).accounts.find((a) => a.email === normalized);
    if (!found) throw new NotFoundException('Mailbox not configured');
    return found;
  }

  async listAccounts() {
    this.cfg();
    const cfg = loadMailServerConfig(this.config);
    const accounts = await Promise.all(
      cfg.accounts.map(async (a) => {
        try {
          const st = await this.imap.inboxStatus(a);
          return {
            email: a.email,
            label: a.label,
            messageCount: st.messages,
            lastError: null as string | null,
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            email: a.email,
            label: a.label,
            messageCount: null as number | null,
            lastError: message.slice(0, 500),
          };
        }
      }),
    );
    return {
      imapHost: cfg.imapHost,
      smtpHost: cfg.smtpHost,
      accounts,
    };
  }

  listMessages(
    mailboxEmail: string,
    folder: MailFolder,
    page: number,
    pageSize?: number,
    search?: string,
  ) {
    this.cfg();
    const account = this.account(mailboxEmail);
    const size = Math.min(pageSize ?? MAIL_PAGE_SIZE_DEFAULT, MAIL_PAGE_SIZE_MAX);
    return this.imap.listMessages(account, folder, page, size, search);
  }

  getMessage(mailboxEmail: string, uid: number, folder: MailFolder = 'INBOX') {
    this.cfg();
    return this.imap.getMessage(this.account(mailboxEmail), uid, folder);
  }

  reply(
    mailboxEmail: string,
    uid: number,
    body: string,
    attachments?: Parameters<MailImapService['reply']>[3],
  ) {
    this.cfg();
    return this.imap.reply(this.account(mailboxEmail), uid, body, attachments);
  }

  compose(
    mailboxEmail: string,
    to: string,
    subject: string,
    body: string,
    attachments?: Parameters<MailImapService['compose']>[4],
  ) {
    this.cfg();
    return this.imap.compose(this.account(mailboxEmail), to, subject, body, attachments);
  }

  getAttachment(
    mailboxEmail: string,
    folder: MailFolder,
    uid: number,
    index: number,
  ) {
    this.cfg();
    return this.imap.getAttachment(this.account(mailboxEmail), folder, uid, index);
  }

  deleteMessage(mailboxEmail: string, folder: MailFolder, uid: number) {
    this.cfg();
    return this.imap.deleteMessage(this.account(mailboxEmail), folder, uid);
  }
}