import { describe, expect, it } from 'vitest';
import { comingDaysLine, knownDue, momentText } from '@/services/planner/when-text';
import { parseReminderDate } from '@/services/planner/when';
import { parseWhen } from '@/services/planner/calendar';
import { todayLine } from '@/services/cat/today-line';
import { rulesSection } from '@/services/companions/rules';

/**
 * Live, 2026-12-24: "Remind me to buy milk tomorrow at 9" was confirmed for
 * the right day and stored as 1 September 2001. Thursday, 11:00 in Zurich.
 */
const now = new Date('2026-12-24T10:00:00Z');
const zurich = (when: string, at: Date = now) =>
  parseReminderDate(when, { zone: 'Europe/Zurich', now: at });
/** Every row: the words, and the instant they mean in Zurich. */
const all = (rows: Array<[string, string | null]>) => {
  for (const [words, instant] of rows) {
    expect(zurich(words), words).toBe(instant && new Date(instant).toISOString());
  }
};

describe('the three that were stored in 2001', () => {
  it('"tomorrow at 9" is tomorrow, not 1 September 2001', () => {
    expect(zurich('tomorrow at 9')).toBe('2026-12-25T08:00:00.000Z');
    expect(zurich('tomorrow 9')).toBe('2026-12-25T08:00:00.000Z');
  });
  it('"Monday at 10" is the coming Monday, not 1 October 2001', () => {
    expect(zurich('Monday at 10')).toBe('2026-12-28T09:00:00.000Z');
  });
  it('"25 December 9:00" is this Christmas, not that of 2001', () => {
    expect(zurich('25 December 9:00')).toBe('2026-12-25T08:00:00.000Z');
  });
});

describe('a date in ISO form', () => {
  it('is the wall clock of the zone unless it says its own offset', () => {
    all([
      ['2026-12-25', '2026-12-25T09:00+01:00'],
      ['2026-12-25T14:30', '2026-12-25T14:30+01:00'],
      ['2026-12-25 14:30:15', '2026-12-25T14:30:15+01:00'],
      ['2026-12-25T14:30:00.123Z', '2026-12-25T14:30:00.123Z'],
      ['2026-12-25T14:30:00.123456+00:00', '2026-12-25T14:30:00.123Z'],
      ['2026-12-25T14:30-0500', '2026-12-25T19:30Z'],
      ['2026-12-25 14:30 +02:00', '2026-12-25T12:30Z'],
      ['2026-12-25 at 9', '2026-12-25T09:00+01:00'],
    ]);
  });

  it('is read with the hyphens and spaces models write', () => {
    all([
      ['2026\u201112\u201125T09:00', '2026-12-25T09:00+01:00'],
      ['2026\u201312\u201325\u202F09:00', '2026-12-25T09:00+01:00'],
      ['2026\u221212\u221225\u00A009:00', '2026-12-25T09:00+01:00'],
      ['tomorrow at 9\u202Fam', '2026-12-25T09:00+01:00'],
    ]);
  });

  it('is nothing when there is no such day or hour', () => {
    all([
      ['2026-02-30', null],
      ['2026-13-01T09:00', null],
      ['2026-12-25T25:00', null],
      ['2026-12-25T09:00+99:00', null],
    ]);
  });
});

describe('a time from now', () => {
  it('counts minutes and hours, in English and German', () => {
    all([
      ['in 30 minutes', '2026-12-24T10:30Z'],
      ['in 2 hours', '2026-12-24T12:00Z'],
      ['in an hour', '2026-12-24T11:00Z'],
      ['in half an hour', '2026-12-24T10:30Z'],
      ['in 45 Minuten', '2026-12-24T10:45Z'],
      ['in 3 Stunden', '2026-12-24T13:00Z'],
      ['in einer Stunde', '2026-12-24T11:00Z'],
      ['in einer halben Stunde', '2026-12-24T10:30Z'],
      ['in 30 min', '2026-12-24T10:30Z'],
      ['in 10 mins', '2026-12-24T10:10Z'],
      ['in 2 hrs', '2026-12-24T12:00Z'],
      ['in 2 Std', '2026-12-24T12:00Z'],
      ['in 1 h', '2026-12-24T11:00Z'],
    ]);
  });

  it('keeps the clock for days, weeks and months', () => {
    all([
      ['in 3 days', '2026-12-27T10:00Z'],
      ['in 2 Tagen', '2026-12-26T10:00Z'],
      ['in 2 weeks', '2027-01-07T10:00Z'],
      ['in einer Woche', '2026-12-31T10:00Z'],
      ['in 1 month', '2027-01-24T10:00Z'],
      ['in 2 Monaten', '2027-02-24T10:00Z'],
    ]);
    // There is no 31 February.
    expect(zurich('in 1 month', new Date('2027-01-31T10:00:00Z'))).toBe('2027-02-28T10:00:00.000Z');
    // Eleven stays eleven when the clocks change in between.
    expect(zurich('in 2 days', new Date('2027-03-27T10:00:00Z'))).toBe('2027-03-29T09:00:00.000Z');
  });
});

describe('days and times as people say them', () => {
  it('reads the day, and nine when no time is said', () => {
    all([
      ['tomorrow', '2026-12-25T09:00+01:00'],
      ['Tomorrow 9am.', '2026-12-25T09:00+01:00'],
      ['next Friday 14:30', '2026-12-25T14:30+01:00'],
      ['16.11. 10 Uhr', '2027-11-16T10:00+01:00'],
      ['16.11.', '2027-11-16T09:00+01:00'],
      ['morgen um 9', '2026-12-25T09:00+01:00'],
      ['übermorgen', '2026-12-26T09:00+01:00'],
      ['nächste Woche', '2026-12-31T09:00+01:00'],
      ['next week', '2026-12-31T09:00+01:00'],
      ['next month', '2027-01-01T09:00+01:00'],
      ['nächsten Monat', '2027-01-01T09:00+01:00'],
    ]);
  });

  it('reads a date with its weekday or year, and refuses one that contradicts itself', () => {
    all([
      ['Monday, December 28, 2026 at 10:00', '2026-12-28T10:00+01:00'],
      ['Montag, 28. Dezember um 10 Uhr', '2026-12-28T10:00+01:00'],
      ['the 25th of December at 9 a.m.', '2026-12-25T09:00+01:00'],
      ['25 December 2027 9:00', '2027-12-25T09:00+01:00'],
      // How a confirmation writes it, said back.
      ['Fri 25 Dec 2026, 09:00', '2026-12-25T09:00+01:00'],
      // 26 December 2026 is a Saturday.
      ['Monday 26 December at 10', null],
      ['Monday, 26 December 2026, 10:00', null],
    ]);
  });

  it('gives a part of the day its time, and a time its part of the day', () => {
    all([
      ['tomorrow morning', '2026-12-25T09:00+01:00'],
      ['tomorrow at noon', '2026-12-25T12:00+01:00'],
      ['Monday afternoon', '2026-12-28T15:00+01:00'],
      ['tomorrow evening', '2026-12-25T19:00+01:00'],
      ['tonight', '2026-12-24T19:00+01:00'],
      ['heute Abend', '2026-12-24T19:00+01:00'],
      ['morgen Mittag', '2026-12-25T12:00+01:00'],
      ['tonight at 8', '2026-12-24T20:00+01:00'],
      ['heute Abend um 8', '2026-12-24T20:00+01:00'],
      ['tomorrow afternoon at 3', '2026-12-25T15:00+01:00'],
      ['tonight at 8am', null],
      ['tomorrow morning at 15:00', null],
    ]);
  });

  it('knows the German "Morgen" that is a morning from the one that is tomorrow', () => {
    all([
      ['Montag Morgen um 8', '2026-12-28T08:00+01:00'],
      ['am Montagmorgen', '2026-12-28T09:00+01:00'],
      ['Mittwochabend um 8', '2026-12-30T20:00+01:00'],
      ['Montagmittag', '2026-12-28T12:00+01:00'],
      ['um 8 Uhr morgens', '2026-12-25T08:00+01:00'],
      ['morgen am Morgen', '2026-12-25T09:00+01:00'],
      // Tomorrow, and the weekday it is.
      ['Freitag, morgen um 15 Uhr', '2026-12-25T15:00+01:00'],
      ['Montag, morgen um 15 Uhr', null],
    ]);
    // At five in the morning, "am Morgen" is still to come today.
    expect(zurich('am Morgen', new Date('2026-12-24T04:00:00Z'))).toBe('2026-12-24T08:00:00.000Z');
  });

  it('refuses two different days, even when both fall on the same weekday', () => {
    // 25 December 2026 and 1 January 2027 are both Fridays.
    all([
      ['25. Dezember und 1. Januar', null],
      ['25.12. 1.1.', null],
      ['2026-12-25 2027-01-01', null],
      ['1 January 2027 tomorrow', null],
      ['25 December 2026 tomorrow', '2026-12-25T09:00+01:00'],
      ['Friday, 25 December', '2026-12-25T09:00+01:00'],
    ]);
  });

  it('turns the year on the person’s own clock', () => {
    // Half past midnight on 1 January in Zurich, still 31 December in New York.
    const turn = new Date('2026-12-31T23:30:00Z');
    expect(zurich('tomorrow', turn)).toBe('2027-01-02T08:00:00.000Z');
    expect(zurich('31 December', turn)).toBe('2027-12-31T08:00:00.000Z');
    expect(zurich('next month', turn)).toBe('2027-02-01T08:00:00.000Z');
    const there = { zone: 'America/New_York', now: turn };
    expect(parseReminderDate('tomorrow', there)).toBe('2027-01-01T14:00:00.000Z');
    expect(parseReminderDate('next month', there)).toBe('2027-01-01T14:00:00.000Z');
  });

  it('takes a time alone as today while it is ahead, else tomorrow', () => {
    all([
      ['at 9', '2026-12-25T09:00+01:00'],
      ['9am', '2026-12-25T09:00+01:00'],
      ['17:30', '2026-12-24T17:30+01:00'],
      ['um 14 Uhr', '2026-12-24T14:00+01:00'],
      ['in the evening', '2026-12-24T19:00+01:00'],
      // Exactly now has passed.
      ['11:00', '2026-12-25T11:00+01:00'],
    ]);
  });

  it('is null for everything else, never a guess', () => {
    for (const words of [
      '',
      '   ',
      'soon',
      'sometime tomorrow',
      'when I feel like it',
      'maybe 5',
      '9',
      '9.10',
      'Monday or Tuesday',
      'every Monday',
      'tomorrow at 9 or 10',
      'tomorrow 9:00 to 10:00',
      'today next week',
      'heute morgen',
      '9am PST',
      '30 February',
      '2001',
      'null',
      'in 99999 days',
    ]) {
      expect(zurich(words), words).toBeNull();
    }
  });
});

describe('whose clock', () => {
  it('is the person’s: the same words are three instants', () => {
    const at = (zone: string) => parseReminderDate('tomorrow at 9', { zone, now });
    expect(at('Europe/Zurich')).toBe('2026-12-25T08:00:00.000Z');
    expect(at('America/New_York')).toBe('2026-12-25T14:00:00.000Z');
    expect(at('UTC')).toBe('2026-12-25T09:00:00.000Z');
  });

  it('decides what today is', () => {
    // 04:30 UTC: already the 25th in Zurich, still the 24th in New York.
    const late = new Date('2026-12-25T04:30:00Z');
    expect(parseReminderDate('tomorrow', { zone: 'Europe/Zurich', now: late })).toBe(
      '2026-12-26T08:00:00.000Z'
    );
    expect(parseReminderDate('tomorrow', { zone: 'America/New_York', now: late })).toBe(
      '2026-12-25T14:00:00.000Z'
    );
  });

  it('is Zurich when the zone is missing or not one', () => {
    for (const zone of [null, undefined, 'Mars/Olympus']) {
      expect(parseReminderDate('tomorrow at 9', { zone, now })).toBe('2026-12-25T08:00:00.000Z');
    }
  });

  it('keeps nine at nine across both clock changes of 2027', () => {
    // Forward on 28 March, back on 31 October.
    expect(zurich('tomorrow at 9', new Date('2027-03-26T10:00:00Z'))).toBe(
      '2027-03-27T08:00:00.000Z'
    );
    expect(zurich('tomorrow at 9', new Date('2027-03-27T10:00:00Z'))).toBe(
      '2027-03-28T07:00:00.000Z'
    );
    expect(zurich('tomorrow at 9', new Date('2027-10-29T10:00:00Z'))).toBe(
      '2027-10-30T07:00:00.000Z'
    );
    expect(zurich('tomorrow at 9', new Date('2027-10-30T10:00:00Z'))).toBe(
      '2027-10-31T08:00:00.000Z'
    );
    // 02:30 does not exist that night: the clock reads 03:30.
    expect(zurich('2027-03-28T02:30')).toBe('2027-03-28T01:30:00.000Z');
  });

  it('gives a day alone the time the caller names', () => {
    const at = (when: string) =>
      parseReminderDate(when, { zone: 'Europe/Zurich', now, dayAt: '23:59' });
    expect(at('tomorrow')).toBe('2026-12-25T22:59:00.000Z');
    expect(at('2026-12-25')).toBe('2026-12-25T22:59:00.000Z');
    expect(at('tomorrow at 9')).toBe('2026-12-25T08:00:00.000Z');
  });
});

describe('a calendar time', () => {
  it('reads a date alone as its midnight, however the hyphens are written', () => {
    expect(parseWhen('2026\u201112\u201125', 'Europe/Zurich')).toBe('2026-12-24T23:00:00.000Z');
  });

  it('reads words in the same clock as everything else', () => {
    expect(parseWhen('Monday at 10', 'Europe/Zurich', { now })).toBe('2026-12-28T09:00:00.000Z');
    expect(parseWhen('Monday at 10', null, { now })).toBe('2026-12-28T10:00:00.000Z');
  });
});

describe('a stored date in words', () => {
  it('has its weekday and the person’s clock', () => {
    expect(momentText('2026-12-25T08:00:00.000Z', 'Europe/Zurich')).toBe('Fri 25 Dec 2026, 09:00');
    expect(momentText('2026-12-25T04:30:00+00:00', 'America/New_York')).toBe(
      'Thu 24 Dec 2026, 23:30'
    );
    expect(momentText('2026-12-25T23:00:00.000Z', 'Europe/Zurich')).toBe('Sat 26 Dec 2026, 00:00');
  });

  it('is no date when it lies before anyone used this', () => {
    expect(knownDue('2001-09-01T07:00:00+00:00')).toBeNull();
    expect(knownDue(null)).toBeNull();
    expect(knownDue('2026-12-25T08:00:00+00:00')).toBe('2026-12-25T08:00:00+00:00');
  });
});

describe('the days a model is given', () => {
  it('are the coming fourteen with their weekdays, on the person’s clock', () => {
    const line = comingDaysLine(now, 'Europe/Zurich');
    expect(line).toMatch(/^The coming days: Fri 2026-12-25, Sat 2026-12-26, Sun 2026-12-27, Mon /);
    expect(line).toContain('Thu 2027-01-07. Take the date of a weekday from this list');
    expect(line.match(/\d{4}-\d{2}-\d{2}/g)).toHaveLength(14);
    const late = new Date('2026-12-24T23:30:00Z');
    expect(comingDaysLine(late, 'Europe/Zurich')).toMatch(/^The coming days: Sat 2026-12-26/);
    expect(comingDaysLine(late, 'America/New_York')).toMatch(/^The coming days: Fri 2026-12-25/);
  });

  it('are told to the Cat and to a person’s own bot', () => {
    const line = comingDaysLine(now, 'Europe/Zurich');
    expect(todayLine(now, 'Europe/Zurich')).toContain(line);
    expect(rulesSection({ rules: null, timeZone: 'Europe/Zurich' }, now)).toContain(line);
  });
});
