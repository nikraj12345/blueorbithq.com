import type { MailAttachmentUpload } from './types';

export const MAIL_MAX_ATTACHMENTS = 5;
export const MAIL_MAX_FILE_BYTES = 10 * 1024 * 1024;

export function formatMailFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const data = reader.result;
      if (typeof data !== 'string') {
        reject(new Error('Could not read file'));
        return;
      }
      const base64 = data.split(',')[1];
      if (!base64) reject(new Error('Could not read file'));
      else resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

export async function filesToMailAttachments(files: File[]): Promise<MailAttachmentUpload[]> {
  if (files.length > MAIL_MAX_ATTACHMENTS) {
    throw new Error(`At most ${MAIL_MAX_ATTACHMENTS} files allowed`);
  }
  const out: MailAttachmentUpload[] = [];
  for (const file of files) {
    if (file.size > MAIL_MAX_FILE_BYTES) {
      throw new Error(`${file.name} is too large (max ${formatMailFileSize(MAIL_MAX_FILE_BYTES)})`);
    }
    const contentBase64 = await readFileBase64(file);
    out.push({
      filename: file.name,
      contentBase64,
      contentType: file.type || undefined,
    });
  }
  return out;
}

export function mergeMailFiles(
  existing: File[],
  incoming: FileList | File[],
): { files: File[]; added: number; errors: string[] } {
  const merged = [...existing];
  const errors: string[] = [];
  for (const file of Array.from(incoming)) {
    if (merged.length >= MAIL_MAX_ATTACHMENTS) {
      errors.push(`You can attach up to ${MAIL_MAX_ATTACHMENTS} files`);
      break;
    }
    if (file.size > MAIL_MAX_FILE_BYTES) {
      errors.push(
        `${file.name} is too large (max ${formatMailFileSize(MAIL_MAX_FILE_BYTES)})`,
      );
      continue;
    }
    merged.push(file);
  }
  return { files: merged, added: merged.length - existing.length, errors };
}