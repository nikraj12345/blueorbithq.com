import { ApiError } from '@/lib/api';

/** Integration disabled, missing config, or upstream unavailable — show a friendly unavailable page. */
export function isIntegrationUnavailable(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if ([404, 501, 502, 503].includes(err.status)) return true;
  if (err.status === 400 && /not configured|set meta|mailbox|disabled/i.test(err.message)) return true;
  return false;
}

export function isForbidden(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403;
}