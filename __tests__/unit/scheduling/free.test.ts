import { describe, expect, it } from 'vitest';
import { freeStarts, freeWindows, isTaken, mergeBusy } from '@/domain/scheduling/free';
import { busyFromAgenda } from '@/services/scheduling/busy';
import { isProviderTaken } from '@/services/scheduling/service-slots';
import { freeTimeText } from '@/services/planner/free-time';
import type { Agenda } from '@/services/planner/calendar';

const ZURICH = 'Europe/Zurich';
const at = (iso: string) => Date.parse(iso);
const hours = { start: '09:00', end: '12:00' };
// Monday 16 Nov 2026, Zurich is UTC+1.
const day = '2026-11-16';
const longAgo = at('2026-11-01T00:00:00Z');

describe('free start times', () => {
  it('offers every half hour a booking still fits before closing', () => {
    expect(
      freeStarts({ day, zone: ZURICH, hours, lengthMinutes: 60, busy: [], nowMs: longAgo })
    ).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00']);
  });

  it('leaves out what the calendar already holds, in the provider’s own clock', () => {
    // Dentist 10:00–10:30 Zurich = 09:00–09:30 UTC.
    const busy = [{ start: at('2026-11-16T09:00:00Z'), end: at('2026-11-16T09:30:00Z') }];
    expect(
      freeStarts({ day, zone: ZURICH, hours, lengthMinutes: 60, busy, nowMs: longAgo })
    ).toEqual(['09:00', '10:30', '11:00']);
  });

  it('keeps room around what is there when asked to', () => {
    const busy = [{ start: at('2026-11-16T09:00:00Z'), end: at('2026-11-16T09:30:00Z') }];
    expect(
      freeStarts({
        day,
        zone: ZURICH,
        hours,
        lengthMinutes: 30,
        busy,
        nowMs: longAgo,
        bufferMinutes: 30,
      })
    ).toEqual(['09:00', '11:00', '11:30']);
  });

  it('needs notice: nothing in the next two hours, nothing in the past', () => {
    // 09:40 Zurich on the day.
    const nowMs = at('2026-11-16T08:40:00Z');
    expect(
      freeStarts({
        day,
        zone: ZURICH,
        hours: { start: '09:00', end: '14:00' },
        lengthMinutes: 60,
        busy: [],
        nowMs,
      })
    ).toEqual(['12:00', '12:30', '13:00']);
    expect(
      freeStarts({ day: '2026-11-13', zone: ZURICH, hours, lengthMinutes: 60, busy: [], nowMs })
    ).toEqual([]);
  });

  it('is closed on a day the listing is not open', () => {
    // 16 Nov 2026 is a Monday (1).
    expect(
      freeStarts({
        day,
        zone: ZURICH,
        hours,
        openWeekdays: [2, 3],
        lengthMinutes: 60,
        busy: [],
        nowMs: longAgo,
      })
    ).toEqual([]);
  });

  it('nine stays nine across the clock change', () => {
    // 25 Oct 2026: Zurich goes from UTC+2 to UTC+1 at 03:00.
    const before = [{ start: at('2026-10-24T07:00:00Z'), end: at('2026-10-24T08:00:00Z') }]; // 09–10 on the 24th
    const after = [{ start: at('2026-10-26T08:00:00Z'), end: at('2026-10-26T09:00:00Z') }]; // 09–10 on the 26th
    const ask = (d: string, busy: typeof before) =>
      freeStarts({
        day: d,
        zone: ZURICH,
        hours,
        lengthMinutes: 60,
        busy,
        nowMs: at('2026-10-01T00:00:00Z'),
        stepMinutes: 60,
      });
    expect(ask('2026-10-24', before)).toEqual(['10:00', '11:00']);
    expect(ask('2026-10-26', after)).toEqual(['10:00', '11:00']);
  });
});

describe('what holds time', () => {
  it('overlapping stretches are one', () => {
    expect(
      mergeBusy([
        { start: 5, end: 9 },
        { start: 1, end: 6 },
        { start: 20, end: 21 },
        { start: 3, end: 3 },
      ])
    ).toEqual([
      { start: 1, end: 9 },
      { start: 20, end: 21 },
    ]);
    expect(isTaken(9, 12, [{ start: 1, end: 9 }])).toBe(false);
    expect(isTaken(8, 12, [{ start: 1, end: 9 }])).toBe(true);
  });

  it('a task falling due and a whole-day note hold no time; an entry with no end holds an hour', () => {
    const busy = busyFromAgenda([
      { source: 'task', title: 'Tax form', start: '2026-11-16T10:00:00Z', allDay: false },
      { source: 'calendar', title: 'Holiday', start: '2026-11-16', allDay: true },
      { source: 'linked', title: 'Birthday', start: '2026-11-16T00:00:00Z', allDay: true },
      { source: 'calendar', title: 'Call', start: '2026-11-16T13:00:00Z', allDay: false },
      {
        source: 'booking',
        title: 'Haircut',
        start: '2026-11-16T15:00:00Z',
        end: '2026-11-16T15:45:00Z',
        allDay: false,
      },
    ]);
    expect(busy).toEqual([
      { start: at('2026-11-16T13:00:00Z'), end: at('2026-11-16T14:00:00Z') },
      { start: at('2026-11-16T15:00:00Z'), end: at('2026-11-16T15:45:00Z') },
    ]);
  });

  it('a booking is refused when the provider’s calendar holds that time, whatever holds it', async () => {
    const busy = async () => [
      { start: at('2026-11-16T09:00:00Z'), end: at('2026-11-16T10:00:00Z') },
    ];
    expect(await isProviderTaken('a1', '2026-11-16T09:30:00Z', '2026-11-16T10:30:00Z', busy)).toBe(
      true
    );
    expect(await isProviderTaken('a1', '2026-11-16T10:00:00Z', '2026-11-16T11:00:00Z', busy)).toBe(
      false
    );
    expect(await isProviderTaken('a1', 'nonsense', '2026-11-16T11:00:00Z', busy)).toBe(false);
  });
});

describe('when am I free', () => {
  const agenda: Agenda = {
    days: 2,
    googleNote: null,
    items: [
      {
        source: 'calendar',
        title: 'Dentist',
        start: '2026-11-16T09:00:00Z',
        end: '2026-11-16T09:30:00Z',
        allDay: false,
      },
      {
        source: 'event',
        title: 'Meetup',
        start: '2026-11-16T17:00:00Z',
        end: '2026-11-16T19:00:00Z',
        allDay: false,
      },
    ],
  };

  it('the open stretches of a day, on the quarter hour', () => {
    expect(
      freeWindows({
        day,
        zone: ZURICH,
        hours: { start: '08:00', end: '20:00' },
        busy: busyFromAgenda(agenda.items),
      })
    ).toEqual([
      { from: '08:00', to: '10:00', minutes: 120 },
      { from: '10:30', to: '18:00', minutes: 450 },
    ]);
  });

  it('is written per day for whoever reads the agenda, and starts from now', () => {
    // 11:05 Zurich on the 16th.
    const text = freeTimeText(agenda, ZURICH, new Date('2026-11-16T10:05:00Z'));
    expect(text).toBe(
      [
        'Free between 08:00 and 20:00 (times in Europe/Zurich), from what is in the calendar:',
        '- 2026-11-16: 11:15 to 18:00',
        '- 2026-11-17: 08:00 to 20:00',
      ].join('\n')
    );
  });

  it('says nothing when the clock is unknown', () => {
    expect(freeTimeText(agenda, null)).toBe('');
  });
});
