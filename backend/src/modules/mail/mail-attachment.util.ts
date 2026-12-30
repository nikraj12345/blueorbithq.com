import { BadRequestException } from '@nestjs/common';
import type { Attachment } from 'mailparser';

export const MAIL_MAX_ATTACHMENTS = 5;
export const MAIL_MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAIL_MAX_TOTAL_ATTACHMENT_BYTES = 15 * 1024 * 1024;

export type MailAttachmentMeta = {
  index: number;
  filename: string;
  contentType: string;
  size: number;
};

export type OutboundAttachment = {
  filename: string;
  content: Buffer;
  contentType: string;
};

function extensionFromContentType(contentType: string | undefined): string {
  const ct = (contentType ?? '').toLowerCase().split(';')[0]?.trim() ?? '';
  const map: Record<string, string> = {
    'application/pdf': '.pdf',
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'text/csv': '.csv',
    'application/zip': '.zip',
    'application/msword': '.doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'application/vnd.ms-excel': '.xls',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  };
  return map[ct] ?? '';
}

function attachmentFilename(a: Attachment, index: number, unnamedCounter: number): string {
  const direct = a.filename?.trim();
  if (direct) return direct;
  const cid = a.cid?.replace(/^<|>$/g, '').trim();
  if (cid) return `inline-${cid}`;
  const ext = extensionFromContentType(a.contentType);
  return `attachment-${unnamedCounter}${ext || ''}`;
}

/** Metadata for every downloadable part mailparser exposes (indices match parsed.attachments). */
export function attachmentMetaFromParsed(attachments: Attachment[] | undefined): MailAttachmentMeta[] {
  if (!attachments?.length) return [];
  let unnamed = 0;
  const out: MailAttachmentMeta[] = [];
  for (let index = 0; index < attachments.length; index++) {
    const a = attachments[index]!;
    const size = a.size ?? (Buffer.isBuffer(a.content) ? a.content.length : 0);
    if (!a.content || size === 0) continue;
    unnamed += 1;
    out.push({
      index,
      filename: attachmentFilename(a, index, unnamed),
      contentType: a.contentType?.trim() || 'application/octet-stream',
      size,
    });
  }
  return out;
}

export function decodeOutboundAttachments(
  items: { filename: string; contentBase64: string; contentType?: string }[] | undefined,
): OutboundAttachment[] {
  if (!items?.length) return [];
  if (items.length > MAIL_MAX_ATTACHMENTS) {
    throw new BadRequestException(`At most ${MAIL_MAX_ATTACHMENTS} attachments allowed`);
  }
  let total = 0;
  const out: OutboundAttachment[] = [];
  for (const item of items) {
    const filename = item.filename?.trim();
    if (!filename) throw new BadRequestException('Each attachment needs a filename');
    const raw = item.contentBase64?.trim();
    if (!raw) throw new BadRequestException('Invalid attachment data');
    let buf: Buffer;
    try {
      buf = Buffer.from(raw, 'base64');
    } catch {
      throw new BadRequestException(`Could not read attachment: ${filename}`);
    }
    if (buf.length === 0) throw new BadRequestException(`Empty attachment: ${filename}`);
    if (buf.length > MAIL_MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException(`Attachment too large (max ${MAIL_MAX_ATTACHMENT_BYTES / 1024 / 1024} MB): ${filename}`);
    }
    total += buf.length;
    if (total > MAIL_MAX_TOTAL_ATTACHMENT_BYTES) {
      throw new BadRequestException('Total attachment size exceeds limit');
    }
    out.push({
      filename,
      content: buf,
      contentType: item.contentType?.trim() || 'application/octet-stream',
    });
  }
  return out;
}