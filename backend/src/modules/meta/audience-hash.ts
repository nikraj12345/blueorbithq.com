import { createHash } from 'node:crypto';

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

/**
 * Meta's customer-list format: normalise, then SHA-256. Plain contact details never leave the server.
 * A missing value is sent as an empty string.
 */
export function hashContact(phone: string | null, email: string | null): [string, string] | null {
  const digits = (phone ?? '').replace(/\D/g, '').replace(/^0+/, '');
  const mail = (email ?? '').trim().toLowerCase();
  const p = digits.length >= 10 ? sha256(digits.length === 10 ? `91${digits}` : digits) : '';
  const e = mail.includes('@') ? sha256(mail) : '';
  return p || e ? [p, e] : null;
}
