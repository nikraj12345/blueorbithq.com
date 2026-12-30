export type DatePreset = '' | 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'custom';

export const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: '', label: 'Any time' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'month', label: 'This month' },
  { value: 'custom', label: 'Custom range' },
];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

/** Bounds for filtering lead enquiry / Meta event timestamps (inclusive, local calendar days). */
export function computeDateBounds(
  preset: DatePreset,
  fromStr: string,
  toStr: string,
): { from?: string; to?: string } {
  const now = new Date();

  if (preset === 'today') {
    return { from: startOfDay(now).toISOString(), to: endOfDay(now).toISOString() };
  }
  if (preset === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return { from: startOfDay(y).toISOString(), to: endOfDay(y).toISOString() };
  }
  if (preset === '7d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    return { from: startOfDay(d).toISOString(), to: endOfDay(now).toISOString() };
  }
  if (preset === '30d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 29);
    return { from: startOfDay(d).toISOString(), to: endOfDay(now).toISOString() };
  }
  if (preset === 'month') {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: startOfDay(first).toISOString(), to: endOfDay(now).toISOString() };
  }
  if (preset === 'custom') {
    return {
      from: fromStr ? new Date(`${fromStr}T00:00:00`).toISOString() : undefined,
      to: toStr ? new Date(`${toStr}T23:59:59.999`).toISOString() : undefined,
    };
  }
  return {};
}