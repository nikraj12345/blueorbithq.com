import { BadRequestException } from '@nestjs/common';
import { parsePhoneNumberFromString } from 'libphonenumber-js';

/**
 * Normalise any Indian/international phone input to E.164 (+919876543210).
 * Accepts "98765 43210", "09876543210", "+91-98765-43210", "919876543210".
 * Returns null when the number is not valid.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  const digits = trimmed.replace(/\D/g, '');
  // "919876543210" (12 digits starting 91) without a plus sign
  if (!trimmed.startsWith('+') && digits.length === 12 && digits.startsWith('91')) candidate = `+${digits}`;

  const parsed = parsePhoneNumberFromString(candidate, 'IN');
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}

export function normalizePhoneOrThrow(raw: string, field = 'phone'): string {
  const phone = normalizePhone(raw);
  if (!phone)
    throw new BadRequestException({ message: `Enter a valid ${field} number`, code: 'INVALID_PHONE' });
  return phone;
}

/** Digits only, for "contains" search across formats. */
export function phoneSearchDigits(q: string): string | null {
  const digits = q.replace(/\D/g, '');
  return digits.length >= 4 ? digits.replace(/^0+/, '') : null;
}
