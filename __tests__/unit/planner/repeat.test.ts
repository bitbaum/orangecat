import { describe, expect, it } from 'vitest';
import { readCalendarFile } from '@/services/planner/ics-read';
import {
  anchored,
  daysOf,
  moveSeries,
  nextDay,
  parseRule,
  readRepeat,
  repeatsOf,
  ruleText,
  takeRepeat,
  type RepeatRule,
} from '@/services/planner/repeat';

const rule = (text: string): RepeatRule => {
  const r = parseRule(text);
  if (!r) {
    throw new Error(`not read: ${text}`);
  }
  return r;
};

describe('how often, in words', () => {
  it.each([
    ['every day', 'FREQ=DAILY'],
    ['daily', 'FREQ=DAILY'],
    ['jeden Tag', 'FREQ=DAILY'],
    ['weekday', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'],
    ['jeden Werktag', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'],
    ['every Monday', 'FREQ=WEEKLY;BYDAY=MO'],
    ['jeden Montag und Donnerstag', 'FREQ=WEEKLY;BYDAY=MO,TH'],
    ['every Thu, Mon and Sunday', 'FREQ=WEEKLY;BYDAY=MO,TH,SU'],
    ['week', 'FREQ=WEEKLY'],
    ['every other week', 'FREQ=WEEKLY;INTERVAL=2'],
    ['alle 2 Wochen', 'FREQ=WEEKLY;INTERVAL=2'],
    ['every 3 months', 'FREQ=MONTHLY;INTERVAL=3'],
    ['jeden Monat', 'FREQ=MONTHLY'],
    ['every year', 'FREQ=YEARLY'],
    ['jedes Jahr', 'FREQ=YEARLY'],
    ['FREQ=WEEKLY;BYDAY=TH,MO', 'FREQ=WEEKLY;BYDAY=MO,TH'],
  ])('%s is %s', (words, text) => {
    const read = readRepeat(words);
    expect(read && ruleText(read)).toBe(text);
  });

  it.each([
    'sometimes',
    'every file',
    'every Monday at 9',
    'FREQ=HOURLY',
    'FREQ=DAILY;COUNT=3',
    'FREQ=DAILY;INTERVAL=0',
    'FREQ=MONTHLY;BYDAY=1MO',
    'FREQ=MONTHLY;BYMONTHDAY=5',
    '',
  ])('%s is not guessed at', words => {
    expect(readRepeat(words)).toBeNull();
  });

  it('are taken out of a line, and an adjective is left in it', () => {
    expect(takeRepeat('Water the plants every Monday at 9')?.rest.replace(/\s+/g, ' ')).toBe(
      'Water the plants at 9'
    );
    expect(takeRepeat('Take the pills daily')?.rest.trim()).toBe('Take the pills');
    expect(takeRepeat('Write the weekly report')).toBeNull();
    expect(takeRepeat('Back up every file')).toBeNull();
    expect(takeRepeat('Read the daily')).toBeNull();
  });

  it('are said back plainly', () => {
    const words = (text: string) => repeatsOf(text)?.words;
    expect(words('FREQ=WEEKLY;BYDAY=MO')).toBe('every Monday');
    expect(words('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR')).toBe('every weekday');
    expect(words('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO')).toBe('every 2 weeks on Monday');
    expect(words('FREQ=WEEKLY;BYDAY=MO,WE,FR')).toBe('every Monday, Wednesday and Friday');
    expect(words('FREQ=MONTHLY')).toBe('every month');
    expect(repeatsOf(null)).toBeNull();
  });
});

describe('the next day', () => {
  it('is after today, not one for each week missed', () => {
    // Due Monday 7 December, ticked off on Thursday the 24th.
    expect(nextDay(rule('FREQ=WEEKLY;BYDAY=MO'), '2026-12-07', '2026-12-24')).toBe('2026-12-28');
    expect(nextDay(rule('FREQ=DAILY'), '2026-12-23', '2026-12-24')).toBe('2026-12-25');
  });

  it('is after the one ticked off early', () => {
    expect(nextDay(rule('FREQ=WEEKLY;BYDAY=MO'), '2026-12-28', '2026-12-24')).toBe('2027-01-04');
  });

  it('skips the weekend for weekdays', () => {
    const r = rule('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
    expect(nextDay(r, '2026-12-25', '2026-12-25')).toBe('2026-12-28');
  });

  it('keeps every second week on its own weeks', () => {
    const r = rule('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH');
    expect(daysOf(r, '2026-12-03', '2026-12-01', '2027-01-05')).toEqual([
      '2026-12-03',
      '2026-12-14',
      '2026-12-17',
      '2026-12-28',
      '2026-12-31',
    ]);
  });

  it('keeps the 31st through short months', () => {
    const r = anchored(rule('FREQ=MONTHLY'), '2027-01-31');
    expect(daysOf(r, '2027-01-31', '2027-01-01', '2027-05-31')).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
      '2027-05-31',
    ]);
  });

  it('keeps the 30th, which February does not have', () => {
    const r = anchored(rule('FREQ=MONTHLY'), '2027-01-30');
    expect(ruleText(r)).toBe('FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1');
    expect(rule(ruleText(r))).toEqual(r);
    expect(daysOf(r, '2027-01-30', '2027-02-01', '2027-03-31')).toEqual([
      '2027-02-28',
      '2027-03-30',
    ]);
  });

  it('keeps 29 February', () => {
    const r = anchored(rule('FREQ=YEARLY'), '2028-02-29');
    expect(rule(ruleText(r))).toEqual(r);
    expect(daysOf(r, '2028-02-29', '2028-01-01', '2032-12-31')).toEqual([
      '2028-02-29',
      '2029-02-28',
      '2030-02-28',
      '2031-02-28',
      '2032-02-29',
    ]);
  });
});

describe('moving a series', () => {
  it('moves all of it by as much as the day that was dragged, and back again', () => {
    const mondays = rule('FREQ=WEEKLY;BYDAY=MO');
    const moved = moveSeries(mondays, '2026-11-02', '2026-12-29');
    expect(moved.start).toBe('2026-11-03');
    expect(ruleText(moved.rule)).toBe('FREQ=WEEKLY;BYDAY=TU');
    const back = moveSeries(moved.rule, moved.start, '2026-11-02');
    expect(back.start).toBe('2026-11-02');
    expect(ruleText(back.rule)).toBe('FREQ=WEEKLY;BYDAY=MO');
  });

  it('leaves the past alone when only the hour changes', () => {
    const moved = moveSeries(rule('FREQ=WEEKLY;BYDAY=MO'), '2026-11-02', '2026-12-28');
    expect(moved.start).toBe('2026-11-02');
  });
});

describe('the same dates as the reader of linked calendars', () => {
  it.each([
    ['FREQ=DAILY;INTERVAL=3', '2026-11-20'],
    ['FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '2026-11-20'],
    ['FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH', '2026-11-19'],
    ['FREQ=MONTHLY;BYMONTHDAY=-1', '2026-10-31'],
    ['FREQ=YEARLY', '2025-12-24'],
    ['FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1', '2024-02-29'],
  ])('%s from %s', async (text, start) => {
    const file = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//test//EN',
      'BEGIN:VEVENT',
      'UID:x',
      'SUMMARY:x',
      `DTSTART;VALUE=DATE:${start.replace(/-/g, '')}`,
      `RRULE:${text}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const from = new Date('2026-12-01T00:00:00Z');
    const until = new Date('2027-04-01T00:00:00Z');
    const { items } = await readCalendarFile(file, from, until, 'x');
    // An all-day event ends the day after, so the reader also gives the last one before the span.
    const theirs = items.map(i => i.start).filter(d => d >= '2026-12-01');
    expect(daysOf(rule(text), start, '2026-12-01', '2027-03-31')).toEqual(theirs);
    expect(theirs.length).toBeGreaterThan(0);
  });
});
