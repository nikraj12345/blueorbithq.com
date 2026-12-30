import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import type { Env } from '../../config/env';
import { loadMailServerConfig, type MailboxAccount, type MailServerConfig } from './mailbox-config';
import {
  attachmentMetaFromParsed,
  type MailAttachmentMeta,
  type OutboundAttachment,
} from './mail-attachment.util';
import {
  type MailFolder,
  resolveMailboxPath,
  resolveSentMailboxPath,
} from './mail-folder.util';
import { structureHasAttachments } from './mail-structure.util';
import {
  collectThreadIdSet,
  normMsgId,
  parseReferenceIds,
  subjectsMatchThread,
  wrapMsgId,
} from './mail-thread.util';

export const MAIL_PAGE_SIZE_DEFAULT = 50;
export const MAIL_PAGE_SIZE_MAX = 50;

type AddressJson = { name: string | null; address: string };

export type MailListRow = {
  uid: number;
  direction: 'INBOUND' | 'OUTBOUND';
  fromEmail: string;
  fromName: string | null;
  subject: string;
  sentAt: string;
  preview: string;
  hasAttachments: boolean;
};

export type MailThreadItem = {
  uid: number;
  folder: MailFolder;
  direction: 'INBOUND' | 'OUTBOUND';
  fromEmail: string;
  fromName: string | null;
  toAddresses: AddressJson[];
  subject: string;
  bodyText: string | null;
  bodyHtml: string | null;
  sentAt: string;
  messageId: string | null;
  attachments: MailAttachmentMeta[];
};

export type MailDetail = {
  uid: number;
  mailboxEmail: string;
  direction: 'INBOUND' | 'OUTBOUND';
  fromEmail: string;
  fromName: string | null;
  toAddresses: AddressJson[];
  ccAddresses: AddressJson[];
  subject: string;
  bodyText: string | null;
  bodyHtml: string | null;
  sentAt: string;
  messageId: string | null;
  inReplyTo: string | null;
  references: string | null;
  listFolder: MailFolder;
  thread: MailThreadItem[];
};

type ParsedMail = Awaited<ReturnType<typeof simpleParser>>;

function flattenAddresses(field: unknown): AddressJson[] {
  if (!field) return [];
  const raw =
    typeof field === 'object' && field !== null && 'value' in field
      ? (field as { value: unknown }).value
      : field;
  const list = Array.isArray(raw) ? raw : [raw];
  return list
    .map((a) => {
      if (!a || typeof a !== 'object') return null;
      const row = a as { name?: string; address?: string };
      if (!row.address) return null;
      return { name: row.name ?? null, address: row.address };
    })
    .filter((x): x is AddressJson => !!x);
}

@Injectable()
export class MailImapService {
  private readonly log = new Logger(MailImapService.name);
  /** Avoid LIST on every open-message (cPanel is slow). */
  private readonly sentPathCache = new Map<string, { path: string | null; at: number }>();

  constructor(private readonly config: ConfigService<Env, true>) {}

  serverConfig(): MailServerConfig {
    return loadMailServerConfig(this.config);
  }

  private client(account: MailboxAccount) {
    const server = this.serverConfig();
    return new ImapFlow({
      host: server.imapHost,
      port: server.imapPort,
      secure: server.imapPort === 993,
      auth: { user: account.email, pass: account.password },
      logger: false,
    });
  }

  private async withMailbox<T>(
    account: MailboxAccount,
    path: string,
    fn: (client: ImapFlow) => Promise<T>,
  ): Promise<T> {
    const client = this.client(account);
    await client.connect();
    try {
      const lock = await client.getMailboxLock(path);
      try {
        return await fn(client);
      } finally {
        lock.release();
      }
    } finally {
      await client.logout();
    }
  }

  private withInbox<T>(account: MailboxAccount, fn: (client: ImapFlow) => Promise<T>) {
    return this.withMailbox(account, 'INBOX', fn);
  }

  private async withSession<T>(
    account: MailboxAccount,
    fn: (client: ImapFlow) => Promise<T>,
  ): Promise<T> {
    const client = this.client(account);
    await client.connect();
    try {
      return await fn(client);
    } finally {
      await client.logout();
    }
  }

  private async resolveSentPath(client: ImapFlow, account: MailboxAccount): Promise<string | null> {
    const key = account.email.toLowerCase();
    const cached = this.sentPathCache.get(key);
    if (cached && Date.now() - cached.at < 10 * 60_000) return cached.path;

    const configured = this.serverConfig().sentFolder;
    let path: string | null = null;
    if (configured) {
      const boxes = await client.list();
      if (boxes.some((b) => b.path === configured)) path = configured;
    }
    if (!path) path = await resolveSentMailboxPath(client);
    this.sentPathCache.set(key, { path, at: Date.now() });
    return path;
  }

  private async resolveTrashPath(client: ImapFlow): Promise<string | null> {
    const boxes = await client.list();
    const paths = new Set(boxes.map((b) => b.path));
    for (const box of boxes) {
      if (box.specialUse?.includes('\\Trash')) return box.path;
    }
    for (const candidate of [
      'INBOX.Trash',
      'INBOX/Trash',
      'Trash',
      'Deleted',
      'Deleted Items',
      'Bin',
    ]) {
      if (paths.has(candidate)) return candidate;
    }
    for (const box of boxes) {
      const name = box.name.toLowerCase();
      if (name === 'trash' || name === 'bin' || name.includes('deleted')) return box.path;
    }
    return null;
  }

  private mailboxExists(client: ImapFlow): number {
    const box = client.mailbox;
    if (!box || typeof box !== 'object') return 0;
    return box.exists ?? 0;
  }

  private headerField(
    headers: Map<string, Buffer | string> | Buffer | false | undefined,
    name: string,
  ): string | null {
    if (headers instanceof Map) {
      const raw = headers.get(name.toLowerCase());
      if (raw == null) return null;
      const line = (Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw))
        .replace(/\r?\n\s+/g, ' ')
        .trim();
      return line || null;
    }
    if (Buffer.isBuffer(headers)) {
      const text = headers.toString('utf8');
      const re = new RegExp(`^${name}:\\s*(.+)$`, 'im');
      const match = text.match(re);
      return match?.[1]?.replace(/\r?\n\s+/g, ' ').trim() ?? null;
    }
    return null;
  }

  private matchesOutboundReplyFields(
    fields: {
      fromEmail: string;
      toEmails: string[];
      subject: string;
      messageId: string | null;
      inReplyTo: string | null;
      references: string | string[] | null | undefined;
    },
    threadIds: Set<string>,
    anchorSubject: string,
    correspondentEmail: string,
    mailboxEmail: string,
  ): boolean {
    if (fields.fromEmail.toLowerCase() !== mailboxEmail.toLowerCase()) return false;
    if (!fields.toEmails.map((t) => t.toLowerCase()).includes(correspondentEmail.toLowerCase())) {
      return false;
    }

    if (
      this.messageMatchesThread(threadIds, {
        messageId: fields.messageId,
        inReplyTo: fields.inReplyTo,
        references: fields.references,
        subject: fields.subject,
      })
    ) {
      return true;
    }
    return subjectsMatchThread(fields.subject, anchorSubject);
  }

  private matchesOutboundReply(
    parsed: Awaited<ReturnType<typeof simpleParser>>,
    threadIds: Set<string>,
    anchorSubject: string,
    correspondentEmail: string,
    mailboxEmail: string,
  ): boolean {
    const from = parsed.from?.value?.[0]?.address ?? '';
    const to = flattenAddresses(parsed.to).map((t) => t.address);
    return this.matchesOutboundReplyFields(
      {
        fromEmail: from,
        toEmails: to,
        subject: parsed.subject ?? '',
        messageId: parsed.messageId ?? null,
        inReplyTo: typeof parsed.inReplyTo === 'string' ? parsed.inReplyTo : null,
        references: parsed.references,
      },
      threadIds,
      anchorSubject,
      correspondentEmail,
      mailboxEmail,
    );
  }

  private async compileOutboundMail(options: {
    from: { name: string; address: string };
    to: string;
    subject: string;
    text: string;
    inReplyTo?: string;
    references?: string;
    messageId?: string;
    attachments?: OutboundAttachment[];
  }): Promise<Buffer> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const MailComposer = (await import('nodemailer/lib/mail-composer/index.js')).default as any;
    const nodemailerAttachments = options.attachments?.map((a) => ({
      filename: a.filename,
      content: a.content,
      contentType: a.contentType,
    }));
    const composer = new MailComposer({
      ...options,
      attachments: nodemailerAttachments,
      date: new Date(),
    });
    return new Promise((resolve, reject) => {
      composer.compile().build((err: Error | null, message: Buffer) => {
        if (err) reject(err);
        else resolve(message);
      });
    });
  }

  private async appendToSentFolder(account: MailboxAccount, raw: Buffer): Promise<number | null> {
    return this.withSession(account, async (client) => {
      const sentPath = await this.resolveSentPath(client, account);
      if (!sentPath) return null;
      const lock = await client.getMailboxLock(sentPath);
      try {
        const res = await client.append(sentPath, raw, ['\\Seen'], new Date());
        if (res && typeof res === 'object' && 'uid' in res && typeof res.uid === 'number') {
          return res.uid;
        }
      } finally {
        lock.release();
      }
      return null;
    });
  }

  private async searchUidsByHeader(
    client: ImapFlow,
    headerName: string,
    value: string,
  ): Promise<number[]> {
    try {
      const result = await client.search({ header: { [headerName]: value } }, { uid: true });
      return Array.isArray(result) ? result : [];
    } catch {
      return [];
    }
  }

  private async collectThreadUids(client: ImapFlow, ids: Set<string>): Promise<number[]> {
    if (!ids.size) return [];
    const searches: Promise<number[]>[] = [];
    for (const id of ids) {
      const wrapped = wrapMsgId(id);
      for (const header of ['In-Reply-To', 'References', 'Message-ID']) {
        searches.push(this.searchUidsByHeader(client, header, wrapped));
      }
    }
    const uids = new Set<number>();
    for (const found of await Promise.all(searches)) {
      for (const u of found) uids.add(u);
    }
    return [...uids];
  }

  private async listPageUidsBySequence(
    client: ImapFlow,
    skip: number,
    size: number,
  ): Promise<{ total: number; pageUids: number[] }> {
    const total = this.mailboxExists(client);
    if (total === 0) return { total: 0, pageUids: [] };

    const endSeq = total - skip;
    if (endSeq < 1) return { total, pageUids: [] };
    const startSeq = Math.max(1, endSeq - size + 1);

    const pageUids: number[] = [];
    for await (const msg of client.fetch(`${startSeq}:${endSeq}`, { uid: true })) {
      if (msg.uid) pageUids.push(msg.uid);
    }
    pageUids.sort((a, b) => b - a);
    return { total, pageUids };
  }

  private messageMatchesThread(
    ids: Set<string>,
    parsed: {
      messageId: string | null;
      inReplyTo: string | null;
      references: string | string[] | undefined | null;
      subject: string;
    },
  ): boolean {
    const msgId = normMsgId(parsed.messageId);
    const irt = normMsgId(parsed.inReplyTo);
    const refs = parseReferenceIds(parsed.references);
    if (msgId && ids.has(msgId)) return true;
    if (irt && ids.has(irt)) return true;
    if (refs.some((r) => ids.has(r))) return true;
    return false;
  }

  private threadItemFromParsed(
    uid: number,
    folder: MailFolder,
    mailboxEmail: string,
    parsed: ParsedMail,
  ): MailThreadItem {
    const from = parsed.from?.value?.[0];
    const fromEmail = from?.address ?? 'unknown';
    const outbound =
      folder === 'SENT' || fromEmail.toLowerCase() === mailboxEmail.toLowerCase();
    return {
      uid,
      folder,
      direction: outbound ? 'OUTBOUND' : 'INBOUND',
      fromEmail,
      fromName: from?.name ?? null,
      toAddresses: flattenAddresses(parsed.to),
      subject: parsed.subject ?? '(No subject)',
      bodyText: parsed.text ?? null,
      bodyHtml: typeof parsed.html === 'string' ? parsed.html : null,
      sentAt: (parsed.date ?? new Date()).toISOString(),
      messageId: parsed.messageId ?? null,
      attachments: attachmentMetaFromParsed(parsed.attachments),
    };
  }

  private async parseUidsToThreadItems(
    client: ImapFlow,
    uids: number[],
    folder: MailFolder,
    mailboxEmail: string,
    preParsed?: { uid: number; parsed: ParsedMail },
  ): Promise<MailThreadItem[]> {
    const unique = [...new Set(uids)];
    if (!unique.length && !preParsed) return [];

    const byUid = new Map<number, MailThreadItem>();
    if (preParsed) {
      byUid.set(
        preParsed.uid,
        this.threadItemFromParsed(preParsed.uid, folder, mailboxEmail, preParsed.parsed),
      );
    }

    const toFetch = unique.filter((u) => u !== preParsed?.uid);
    if (toFetch.length > 0) {
      const chunks: number[][] = [];
      for (let i = 0; i < toFetch.length; i += 25) {
        chunks.push(toFetch.slice(i, i + 25));
      }
      for (const chunk of chunks) {
        const sources: Array<{ uid: number; source: Buffer }> = [];
        for await (const msg of client.fetch(chunk.join(','), { uid: true, source: true }, { uid: true })) {
          if (msg.uid && msg.source) sources.push({ uid: msg.uid, source: msg.source });
        }
        const parsedRows = await Promise.all(
          sources.map(async ({ uid, source }) => ({
            uid,
            parsed: await simpleParser(source),
          })),
        );
        for (const row of parsedRows) {
          byUid.set(row.uid, this.threadItemFromParsed(row.uid, folder, mailboxEmail, row.parsed));
        }
      }
    }

    const order = preParsed ? [preParsed.uid, ...unique.filter((u) => u !== preParsed.uid)] : unique;
    return order.map((u) => byUid.get(u)).filter((r): r is MailThreadItem => !!r);
  }

  private async parseUidToThreadItem(
    client: ImapFlow,
    uid: number,
    folder: MailFolder,
    mailboxEmail: string,
  ): Promise<MailThreadItem | null> {
    const items = await this.parseUidsToThreadItems(client, [uid], folder, mailboxEmail);
    return items[0] ?? null;
  }

  private appendUniqueThreadItems(
    thread: MailThreadItem[],
    seen: Set<string>,
    items: MailThreadItem[],
  ) {
    for (const item of items) {
      const key = normMsgId(item.messageId) ?? `${item.folder}-${item.uid}`;
      if (seen.has(key)) continue;
      seen.add(key);
      thread.push(item);
    }
  }

  async getAttachment(
    account: MailboxAccount,
    folder: MailFolder,
    uid: number,
    index: number,
  ): Promise<{ filename: string; contentType: string; content: Buffer }> {
    if (!Number.isFinite(uid) || uid < 1 || !Number.isFinite(index) || index < 0) {
      throw new BadRequestException('Invalid attachment request');
    }

    return this.withSession(account, async (client) => {
      const mailboxPath = await resolveMailboxPath(client, folder);
      if (!mailboxPath) throw new NotFoundException('Mailbox folder not found');

      const lock = await client.getMailboxLock(mailboxPath);
      try {
        let found = false;
        let result: { filename: string; contentType: string; content: Buffer } | null = null;
        for await (const msg of client.fetch(String(uid), { uid: true, source: true }, { uid: true })) {
          if (!msg.uid || !msg.source) continue;
          found = true;
          const parsed = await simpleParser(msg.source);
          const att = parsed.attachments?.[index];
          if (!att?.content) throw new NotFoundException('Attachment not found');
          const content = Buffer.isBuffer(att.content) ? att.content : Buffer.from(att.content);
          result = {
            filename: att.filename?.trim() || `attachment-${index + 1}`,
            contentType: att.contentType?.trim() || 'application/octet-stream',
            content,
          };
          break;
        }
        if (!found || !result) throw new NotFoundException('Message not found');
        return result;
      } finally {
        lock.release();
      }
    });
  }

  async inboxStatus(account: MailboxAccount): Promise<{ messages: number }> {
    return this.withInbox(account, async (client) => {
      const st = await client.status('INBOX', { messages: true });
      const messages =
        st && typeof st === 'object' && 'messages' in st ? Number(st.messages) : 0;
      return { messages };
    });
  }

  /** Newest first. */
  private async listAllUids(client: ImapFlow): Promise<number[]> {
    const searchResult = await client.search({ all: true }, { uid: true });
    const uids = Array.isArray(searchResult) ? searchResult : [];
    return uids.sort((a, b) => b - a);
  }

  /** IMAP TEXT / OR header search across the open mailbox (newest first). */
  private async searchMatchingUids(client: ImapFlow, query: string): Promise<number[]> {
    const q = query.trim();
    if (!q) return this.listAllUids(client);

    const runSearch = async (criteria: Record<string, unknown>) => {
      const res = await client.search(criteria, { uid: true });
      return Array.isArray(res) ? res : [];
    };

    let uids: number[] = [];
    try {
      uids = await runSearch({ text: q });
    } catch {
      uids = [];
    }
    if (!uids.length) {
      try {
        uids = await runSearch({
          or: [{ subject: q }, { from: q }, { to: q }, { body: q }],
        });
      } catch {
        uids = [];
      }
    }
    if (!uids.length) {
      try {
        uids = await runSearch({ subject: q });
      } catch {
        uids = [];
      }
    }

    return [...new Set(uids)].sort((a, b) => b - a);
  }

  private async fetchMessageListPage(
    client: ImapFlow,
    listFolder: MailFolder,
    page: number,
    size: number,
    skip: number,
    allUids?: number[],
  ): Promise<{ items: MailListRow[]; total: number; page: number; pageSize: number; folder: MailFolder }> {
    let total: number;
    let pageUids: number[];
    if (allUids) {
      total = allUids.length;
      pageUids = allUids.slice(skip, skip + size);
    } else {
      const seqPage = await this.listPageUidsBySequence(client, skip, size);
      total = seqPage.total;
      pageUids = seqPage.pageUids;
    }
    if (!pageUids.length) {
      return { items: [], total, page, pageSize: size, folder: listFolder };
    }

    const outboundList = listFolder === 'SENT';
    const byUid = new Map<number, MailListRow>();
    for await (const msg of client.fetch(
      pageUids.join(','),
      { uid: true, envelope: true, bodyStructure: true },
      { uid: true },
    )) {
      if (!msg.uid || !msg.envelope) continue;
      const env = msg.envelope;
      const from = env.from?.[0];
      const to = env.to?.[0];
      const sentAt = env.date ?? new Date();
      const subject = env.subject ?? '(No subject)';
      const sentIso =
        sentAt instanceof Date ? sentAt.toISOString() : new Date(sentAt).toISOString();
      byUid.set(msg.uid, {
        uid: msg.uid,
        direction: outboundList ? 'OUTBOUND' : 'INBOUND',
        fromEmail: outboundList ? (to?.address ?? 'unknown') : (from?.address ?? 'unknown'),
        fromName: outboundList ? (to?.name || null) : (from?.name || null),
        subject,
        sentAt: sentIso,
        preview: '',
        hasAttachments: structureHasAttachments(msg.bodyStructure),
      });
    }

    const items = pageUids.map((uid) => byUid.get(uid)).filter((r): r is MailListRow => !!r);

    return { items, total, page, pageSize: size, folder: listFolder };
  }

  async listMessages(
    account: MailboxAccount,
    folder: MailFolder,
    page: number,
    pageSize: number,
    search?: string,
  ): Promise<{ items: MailListRow[]; total: number; page: number; pageSize: number; folder: MailFolder }> {
    const size = Math.min(Math.max(1, pageSize), MAIL_PAGE_SIZE_MAX);
    const skip = (Math.max(1, page) - 1) * size;
    const q = search?.trim() ?? '';

    const listInClient = async (client: ImapFlow) => {
      const matching = q ? await this.searchMatchingUids(client, q) : undefined;
      return this.fetchMessageListPage(client, folder, page, size, skip, matching);
    };

    if (folder === 'INBOX') {
      return this.withInbox(account, listInClient);
    }

    return this.withSession(account, async (client) => {
      const path = await resolveMailboxPath(client, folder);
      if (!path) {
        return { items: [], total: 0, page, pageSize: size, folder };
      }
      const lock = await client.getMailboxLock(path);
      try {
        return await listInClient(client);
      } finally {
        lock.release();
      }
    });
  }

  async getMessage(account: MailboxAccount, uid: number, folder: MailFolder = 'INBOX'): Promise<MailDetail> {
    if (!Number.isFinite(uid) || uid < 1) throw new BadRequestException('Invalid message uid');
    if (folder !== 'INBOX') return this.getMessageInFolder(account, uid, folder);

    return this.withSession(account, async (client) => {
      const sentPath = await this.resolveSentPath(client, account);

      let anchorParsed: ParsedMail | null = null;
      let anchorUid: number | null = null;
      const inboxUids = new Set<number>();

      const inboxLock = await client.getMailboxLock('INBOX');
      try {
        for await (const msg of client.fetch(String(uid), { uid: true, source: true }, { uid: true })) {
          if (!msg.uid || !msg.source) continue;
          anchorUid = msg.uid;
          anchorParsed = await simpleParser(msg.source);
          break;
        }
        if (!anchorParsed || anchorUid == null) throw new NotFoundException('Message not found');

        inboxUids.add(anchorUid);
        const threadIds = collectThreadIdSet({
          messageId: anchorParsed.messageId ?? null,
          inReplyTo: typeof anchorParsed.inReplyTo === 'string' ? anchorParsed.inReplyTo : null,
          references: anchorParsed.references,
        });
        for (const u of await this.collectThreadUids(client, threadIds)) inboxUids.add(u);
      } finally {
        inboxLock.release();
      }

      const sentUids = new Set<number>();
      if (sentPath) {
        const sentLock = await client.getMailboxLock(sentPath);
        try {
          const threadIds = collectThreadIdSet({
            messageId: anchorParsed.messageId ?? null,
            inReplyTo: typeof anchorParsed.inReplyTo === 'string' ? anchorParsed.inReplyTo : null,
            references: anchorParsed.references,
          });
          for (const u of await this.collectThreadUids(client, threadIds)) sentUids.add(u);
        } finally {
          sentLock.release();
        }
      }

      const thread: MailThreadItem[] = [];
      const seenMsgIds = new Set<string>();

      const inboxLock2 = await client.getMailboxLock('INBOX');
      try {
        this.appendUniqueThreadItems(
          thread,
          seenMsgIds,
          await this.parseUidsToThreadItems(
            client,
            [...inboxUids],
            'INBOX',
            account.email,
            { uid: anchorUid, parsed: anchorParsed },
          ),
        );
      } finally {
        inboxLock2.release();
      }

      if (sentPath && sentUids.size > 0) {
        const sentLock2 = await client.getMailboxLock(sentPath);
        try {
          this.appendUniqueThreadItems(
            thread,
            seenMsgIds,
            await this.parseUidsToThreadItems(client, [...sentUids], 'SENT', account.email),
          );
        } finally {
          sentLock2.release();
        }
      }

      thread.sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime());

      const from = anchorParsed.from?.value?.[0];
      const anchorSubject = anchorParsed.subject ?? '(No subject)';

      const inReplyToRaw = anchorParsed.inReplyTo;
      const inReplyTo =
        typeof inReplyToRaw === 'string'
          ? inReplyToRaw
          : Array.isArray(inReplyToRaw)
            ? String(inReplyToRaw[0] ?? '')
            : null;
      const referencesRaw = anchorParsed.references;
      const references =
        typeof referencesRaw === 'string'
          ? referencesRaw
          : Array.isArray(referencesRaw)
            ? referencesRaw.join(' ')
            : null;

      return {
        uid: anchorUid,
        mailboxEmail: account.email,
        direction: 'INBOUND',
        fromEmail: from?.address ?? 'unknown',
        fromName: from?.name ?? null,
        toAddresses: flattenAddresses(anchorParsed.to),
        ccAddresses: flattenAddresses(anchorParsed.cc),
        subject: anchorSubject,
        bodyText: anchorParsed.text ?? null,
        bodyHtml: typeof anchorParsed.html === 'string' ? anchorParsed.html : null,
        sentAt: (anchorParsed.date ?? new Date()).toISOString(),
        messageId: anchorParsed.messageId ?? null,
        inReplyTo: inReplyTo || null,
        references,
        listFolder: 'INBOX',
        thread: thread.length > 0 ? thread : [
          {
            uid: anchorUid,
            folder: 'INBOX',
            direction: 'INBOUND',
            fromEmail: from?.address ?? 'unknown',
            fromName: from?.name ?? null,
            toAddresses: flattenAddresses(anchorParsed.to),
            subject: anchorSubject,
            bodyText: anchorParsed.text ?? null,
            bodyHtml: typeof anchorParsed.html === 'string' ? anchorParsed.html : null,
            sentAt: (anchorParsed.date ?? new Date()).toISOString(),
            messageId: anchorParsed.messageId ?? null,
            attachments: attachmentMetaFromParsed(anchorParsed.attachments),
          },
        ],
      };
    });
  }

  private async getMessageInFolder(
    account: MailboxAccount,
    uid: number,
    folder: 'SENT' | 'SPAM',
  ): Promise<MailDetail> {
    return this.withSession(account, async (client) => {
      const path = await resolveMailboxPath(client, folder);
      if (!path) throw new NotFoundException(`${folder} folder is not available on this mail server`);

      const lock = await client.getMailboxLock(path);
      try {
        const item = await this.parseUidToThreadItem(client, uid, folder, account.email);
        if (!item) throw new NotFoundException('Message not found');

        return {
          uid: item.uid,
          mailboxEmail: account.email,
          direction: item.direction,
          fromEmail: item.fromEmail,
          fromName: item.fromName,
          toAddresses: item.toAddresses,
          ccAddresses: [],
          subject: item.subject,
          bodyText: item.bodyText,
          bodyHtml: item.bodyHtml,
          sentAt: item.sentAt,
          messageId: item.messageId,
          inReplyTo: null,
          references: null,
          listFolder: folder,
          thread: [item],
        };
      } finally {
        lock.release();
      }
    });
  }

  private async sendTextMail(
    account: MailboxAccount,
    opts: {
      to: string;
      subject: string;
      text: string;
      inReplyTo?: string;
      references?: string;
      attachments?: OutboundAttachment[];
    },
  ): Promise<{ smtpMessageId: string | null; sentMessage: MailThreadItem; sentUid: number | null }> {
    const server = this.serverConfig();
    const to = opts.to.trim().toLowerCase();
    const subject = opts.subject.trim();
    const text = opts.text.trim();
    const attachments = opts.attachments ?? [];
    if (!to || !subject) {
      throw new BadRequestException('To and subject are required');
    }
    if (!text && attachments.length === 0) {
      throw new BadRequestException('Message body or at least one attachment is required');
    }

    const nodemailer = await import('nodemailer');
    const transport = nodemailer.default.createTransport({
      host: server.smtpHost,
      port: server.smtpPort,
      secure: server.smtpSecure,
      auth: { user: account.email, pass: account.password },
      connectionTimeout: 15_000,
    });

    const from = { name: account.label, address: account.email };
    const mailOpts = {
      from,
      to,
      subject,
      text: text || ' ',
      inReplyTo: opts.inReplyTo,
      references: opts.references,
      attachments: attachments.map((a) => ({
        filename: a.filename,
        content: a.content,
        contentType: a.contentType,
      })),
    };

    const sent = await transport.sendMail(mailOpts);

    let sentUid: number | null = null;
    try {
      const raw = await this.compileOutboundMail({
        ...mailOpts,
        text,
        attachments,
        messageId: sent.messageId,
      });
      sentUid = await this.appendToSentFolder(account, raw);
      if (sentUid == null) {
        this.log.warn(`Mail sent via SMTP but could not append to Sent for ${account.email}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.log.warn(`Failed to save sent copy (${account.email}): ${msg}`);
    }

    const sentAt = new Date().toISOString();
    const sentMessage: MailThreadItem = {
      uid: sentUid ?? 0,
      folder: 'SENT',
      direction: 'OUTBOUND',
      fromEmail: account.email,
      fromName: account.label,
      toAddresses: [{ name: null, address: to }],
      subject,
      bodyText: text,
      bodyHtml: null,
      sentAt,
      messageId: sent.messageId ?? null,
      attachments: attachments.map((a, index) => ({
        index,
        filename: a.filename,
        contentType: a.contentType,
        size: a.content.length,
      })),
    };

    return { smtpMessageId: sent.messageId ?? null, sentMessage, sentUid };
  }

  async compose(
    account: MailboxAccount,
    to: string,
    subject: string,
    body: string,
    attachments: OutboundAttachment[] = [],
  ) {
    const { smtpMessageId, sentMessage } = await this.sendTextMail(account, {
      to,
      subject,
      text: body,
      attachments,
    });
    return { ok: true, smtpMessageId, sentMessage };
  }

  async reply(
    account: MailboxAccount,
    uid: number,
    body: string,
    attachments: OutboundAttachment[] = [],
  ) {
    const text = body.trim();
    if (!text && attachments.length === 0) {
      throw new BadRequestException('Reply body or attachment is required');
    }
    const original = await this.getMessage(account, uid);

    const replyTo = original.fromEmail;
    const subject = original.subject.match(/^re:/i)
      ? original.subject
      : `Re: ${original.subject}`;
    const refChain = [
      ...parseReferenceIds(original.references),
      ...(original.messageId ? [normMsgId(original.messageId)!] : []),
    ].filter(Boolean);
    const inReplyTo = original.messageId ?? undefined;
    const references =
      refChain.length > 0 ? refChain.map((id) => wrapMsgId(id)).join(' ') : original.messageId ?? undefined;

    const { smtpMessageId, sentMessage } = await this.sendTextMail(account, {
      to: replyTo,
      subject,
      text,
      inReplyTo,
      references,
      attachments,
    });

    const updated = await this.getMessage(account, uid);
    const threadHasSent = updated.thread.some(
      (m) =>
        m.direction === 'OUTBOUND' &&
        (normMsgId(m.messageId) === normMsgId(smtpMessageId) ||
          (m.bodyText?.trim() === text && subjectsMatchThread(m.subject, subject))),
    );
    const thread = threadHasSent
      ? updated.thread
      : [...updated.thread, sentMessage].sort(
          (a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime(),
        );

    return { ok: true, uid, smtpMessageId, sentMessage, thread };
  }

  /** Permanently removes a message from the server (Trash folder when available). */
  async deleteMessage(
    account: MailboxAccount,
    folder: MailFolder,
    uid: number,
  ): Promise<{ ok: true }> {
    if (!Number.isFinite(uid) || uid < 1) {
      throw new BadRequestException('Invalid message uid');
    }

    return this.withSession(account, async (client) => {
      const mailboxPath = await resolveMailboxPath(client, folder);
      if (!mailboxPath) throw new NotFoundException('Mailbox folder not found');

      const lock = await client.getMailboxLock(mailboxPath);
      try {
        let found = false;
        for await (const msg of client.fetch(String(uid), { uid: true }, { uid: true })) {
          if (msg.uid) found = true;
          break;
        }
        if (!found) throw new NotFoundException('Message not found');

        const trash = await this.resolveTrashPath(client);
        const useTrash = trash && trash !== mailboxPath;
        const ok = useTrash
          ? await client.messageMove(String(uid), trash!, { uid: true })
          : await client.messageDelete(String(uid), { uid: true });
        if (!ok) throw new BadRequestException('Could not delete message');
        return { ok: true as const };
      } finally {
        lock.release();
      }
    });
  }
}