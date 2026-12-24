/**
 * Unit tests for parseReminderDate — the natural-language date parser
 * used by the Cat's set_reminder action.
 */

import { parseReminderDate } from '@/services/cat/action-executor';

describe('parseReminderDate', () => {
  const MINUTE = 60 * 1000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  // Allow a 5-second window for test execution time
  const TOLERANCE_MS = 5000;

  function expectApprox(result: string | null, expectedMs: number) {
    expect(result).not.toBeNull();
    const delta = Math.abs(new Date(result!).getTime() - expectedMs);
    expect(delta).toBeLessThan(TOLERANCE_MS);
  }

  describe('"in N unit" patterns', () => {
    it('parses "in 30 minutes"', () => {
      const expected = Date.now() + 30 * MINUTE;
      expectApprox(parseReminderDate('in 30 minutes'), expected);
    });

    it('parses "in 1 minute" (singular)', () => {
      const expected = Date.now() + MINUTE;
      expectApprox(parseReminderDate('in 1 minute'), expected);
    });

    it('parses "in 2 hours"', () => {
      const expected = Date.now() + 2 * HOUR;
      expectApprox(parseReminderDate('in 2 hours'), expected);
    });

    it('parses "in 1 hour" (singular)', () => {
      const expected = Date.now() + HOUR;
      expectApprox(parseReminderDate('in 1 hour'), expected);
    });

    it('parses "in 3 days"', () => {
      const expected = Date.now() + 3 * DAY;
      expectApprox(parseReminderDate('in 3 days', { zone: 'UTC' }), expected);
    });

    it('parses "in 1 day" (singular)', () => {
      const expected = Date.now() + DAY;
      expectApprox(parseReminderDate('in 1 day', { zone: 'UTC' }), expected);
    });

    it('parses "in 2 weeks"', () => {
      const expected = Date.now() + 14 * DAY;
      expectApprox(parseReminderDate('in 2 weeks', { zone: 'UTC' }), expected);
    });

    it('parses "in 1 week" (singular)', () => {
      const expected = Date.now() + 7 * DAY;
      expectApprox(parseReminderDate('in 1 week', { zone: 'UTC' }), expected);
    });
  });

  // Nine on the PERSON's clock. These pinned nine in the server's own zone.
  describe('named shortcuts', () => {
    const at = { zone: 'Europe/Zurich', now: new Date('2026-12-24T10:00:00Z') };

    it('parses "tomorrow" as next day at 9 AM', () => {
      expect(parseReminderDate('tomorrow', at)).toBe('2026-12-25T08:00:00.000Z');
    });

    it('parses "next week" as 7 days out at 9 AM', () => {
      expect(parseReminderDate('next week', at)).toBe('2026-12-31T08:00:00.000Z');
    });

    it('parses "next month" as first of next month at 9 AM', () => {
      expect(parseReminderDate('next month', at)).toBe('2027-01-01T08:00:00.000Z');
    });
  });

  describe('ISO date strings', () => {
    it('passes through a valid ISO string', () => {
      const iso = '2027-06-15T10:00:00.000Z';
      expect(parseReminderDate(iso)).toBe(new Date(iso).toISOString());
    });

    it('parses a date-only string', () => {
      const result = parseReminderDate('2027-12-31');
      expect(result).not.toBeNull();
      expect(new Date(result!).getFullYear()).toBe(2027);
    });
  });

  describe('invalid inputs', () => {
    it('returns null for empty string', () => {
      expect(parseReminderDate('')).toBeNull();
    });

    it('returns null for unrecognised natural-language strings', () => {
      expect(parseReminderDate('soon')).toBeNull();
      expect(parseReminderDate('eventually')).toBeNull();
      expect(parseReminderDate('when I feel like it')).toBeNull();
    });
  });
});
