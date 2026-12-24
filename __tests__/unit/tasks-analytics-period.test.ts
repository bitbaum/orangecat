import { describe, expect, it } from 'vitest';
import { dayStart, periodDays } from '@/services/tasks/analyticsPeriod';

/** Counts of "today" and "the last days" begin at the person's midnight, not the server's. */
describe('the days an analysis counts', () => {
  // Half past eleven in the evening in Zurich, still the 23rd; in Tokyo it is the 24th.
  const late = new Date('2026-12-23T22:30:00Z');

  it('begin at midnight where the person is', () => {
    expect(dayStart('Europe/Zurich', 0, late)).toBe('2026-12-22T23:00:00.000Z');
    expect(dayStart('Asia/Tokyo', 0, late)).toBe('2026-12-23T15:00:00.000Z');
  });

  it('count whole days back across a change of clocks', () => {
    const spring = new Date('2027-03-30T10:00:00Z');
    expect(dayStart('Europe/Zurich', 7, spring)).toBe('2027-03-22T23:00:00.000Z');
  });

  it('stay between a day and a year', () => {
    expect(periodDays(null, 30)).toBe(30);
    expect(periodDays('nonsense', 90)).toBe(90);
    expect(periodDays('9999', 30)).toBe(365);
    expect(periodDays('-4', 30)).toBe(1);
  });
});
