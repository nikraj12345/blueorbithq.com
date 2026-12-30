import { endOfIstDay, istDateKey, startOfIstDay, startOfIstMonth } from './time';

describe('IST time helpers', () => {
  // 10 Dec 2026, 20:00 UTC = 11 Dec 2026, 01:30 IST
  const lateNightUtc = new Date('2026-12-10T20:00:00Z');

  it('computes the IST calendar day, not the UTC one', () => {
    expect(istDateKey(lateNightUtc)).toBe('2026-12-11');
    expect(startOfIstDay(lateNightUtc).toISOString()).toBe('2026-12-10T18:30:00.000Z');
    expect(endOfIstDay(lateNightUtc).toISOString()).toBe('2026-12-11T18:29:59.999Z');
  });

  it('computes the start of the IST month', () => {
    expect(startOfIstMonth(new Date('2026-12-15T10:00:00Z')).toISOString()).toBe('2026-11-30T18:30:00.000Z');
  });
});
