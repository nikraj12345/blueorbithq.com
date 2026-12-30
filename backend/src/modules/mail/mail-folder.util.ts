import { BadRequestException } from '@nestjs/common';
import type { ImapFlow } from 'imapflow';

export type MailFolder = 'INBOX' | 'SENT' | 'SPAM';

export function parseMailFolder(value: string | undefined): MailFolder {
  const v = (value ?? 'INBOX').toUpperCase();
  if (v === 'INBOX' || v === 'SENT' || v === 'SPAM') return v;
  throw new BadRequestException('folder must be INBOX, SENT, or SPAM');
}

export async function resolveSentMailboxPath(client: ImapFlow): Promise<string | null> {
  const boxes = await client.list();
  const paths = new Set(boxes.map((b) => b.path));
  for (const box of boxes) {
    if (box.specialUse?.includes('\\Sent')) return box.path;
  }
  for (const candidate of ['INBOX.Sent', 'INBOX/Sent', 'Sent', 'Sent Items', 'Sent Messages']) {
    if (paths.has(candidate)) return candidate;
  }
  for (const box of boxes) {
    const name = box.name.toLowerCase();
    if (name === 'sent' || name === 'sent items' || name.endsWith('.sent') || name.includes('sent mail')) {
      return box.path;
    }
  }
  return null;
}

export async function resolveSpamMailboxPath(client: ImapFlow): Promise<string | null> {
  const boxes = await client.list();
  const paths = new Set(boxes.map((b) => b.path));
  for (const box of boxes) {
    if (box.specialUse?.includes('\\Junk')) return box.path;
  }
  for (const candidate of [
    'INBOX.Spam',
    'INBOX.Junk',
    'INBOX/Spam',
    'INBOX/Junk',
    'Spam',
    'Junk',
    'Junk E-mail',
    'Bulk Mail',
  ]) {
    if (paths.has(candidate)) return candidate;
  }
  for (const box of boxes) {
    const name = box.name.toLowerCase();
    if (name === 'spam' || name === 'junk' || name.includes('spam') || name.includes('junk')) {
      return box.path;
    }
  }
  return null;
}

export async function resolveMailboxPath(client: ImapFlow, folder: MailFolder): Promise<string | null> {
  if (folder === 'INBOX') return 'INBOX';
  if (folder === 'SENT') return resolveSentMailboxPath(client);
  return resolveSpamMailboxPath(client);
}