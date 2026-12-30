import { format, formatDistanceToNowStrict, isToday, isTomorrow, isYesterday } from 'date-fns';
import type { ListingType } from './types';

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** ₹1.25 Cr · ₹45 L · ₹25,000: how Indian real estate prices are spoken. */
export function formatINR(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  if (value >= 1_00_00_000) return `₹${trimZeros((value / 1_00_00_000).toFixed(2))} Cr`;
  if (value >= 1_00_000) return `₹${trimZeros((value / 1_00_000).toFixed(2))} L`;
  return `₹${inr.format(value)}`;
}

export function formatINRFull(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `₹${inr.format(value)}`;
}

export function formatPrice(value: number, listingType: ListingType): string {
  return listingType === 'RENT' ? `${formatINRFull(value)}/mo` : formatINR(value);
}

export function formatBudget(min: number | null, max: number | null): string {
  if (min == null && max == null) return '—';
  if (min != null && max != null && min !== max) return `${formatINR(min)} – ${formatINR(max)}`;
  return formatINR(max ?? min);
}

function trimZeros(s: string): string {
  return s.replace(/\.?0+$/, '');
}

/** +919876543210 -> +91 98765 43210 */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return '—';
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone);
  return m ? `+91 ${m[1]} ${m[2]}` : phone;
}

export function whatsappLink(phone: string, text?: string): string {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return format(new Date(value), 'd MMM yyyy');
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return format(new Date(value), 'd MMM yyyy, h:mm a');
}

/** "Today, 4:30 PM" · "Tomorrow, 11:00 AM" · "12 Dec, 10:00 AM" */
export function formatFollowUp(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  const time = format(d, 'h:mm a');
  if (isToday(d)) return `Today, ${time}`;
  if (isTomorrow(d)) return `Tomorrow, ${time}`;
  if (isYesterday(d)) return `Yesterday, ${time}`;
  return format(d, d.getFullYear() === new Date().getFullYear() ? 'd MMM, h:mm a' : 'd MMM yyyy, h:mm a');
}

export function timeAgo(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return `${formatDistanceToNowStrict(new Date(value))} ago`;
}

export function isOverdue(value: string | null | undefined): boolean {
  return !!value && new Date(value).getTime() < Date.now();
}

/** Value for <input type="datetime-local"> in the browser's time zone. */
export function toDateTimeLocal(value: Date | string | null | undefined): string {
  if (!value) return '';
  return format(new Date(value), "yyyy-MM-dd'T'HH:mm");
}

export function fromDateTimeLocal(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

/** Meta sends option answers as slugs ("100_sq._yard"); show them as words. */
export function humanize(value: string | null | undefined): string {
  if (!value) return '';
  const s = value.replace(/_+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** CRM budget if set, otherwise the budget the person picked on the Meta form. */
export function leadBudget(lead: {
  budgetMin: number | null;
  budgetMax: number | null;
  metaAnswers?: Record<string, unknown> | null;
}): string | null {
  if (lead.budgetMin != null || lead.budgetMax != null) return formatBudget(lead.budgetMin, lead.budgetMax);
  const answer = Object.entries(lead.metaAnswers ?? {}).find(([k]) => /budget/i.test(k))?.[1];
  return typeof answer === 'string' ? humanize(answer) : null;
}

/** Stored "Form answers" notes keep Meta's raw slugs; tidy them for display only. */
export function readableNote(content: string): string {
  return content.startsWith('Form answers') ? content.replace(/_+/g, ' ') : content;
}
