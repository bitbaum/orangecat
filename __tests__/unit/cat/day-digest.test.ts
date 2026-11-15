import { describe, expect, it } from 'vitest';
import { composeDayDigest, dayDigestNotice } from '@/services/cat/day-digest';
import type { AgendaItem } from '@/services/planner/calendar';

const zone = 'Europe/Zurich';
const today = '2026-11-16';

const entry = (title: string, start: string, extra: Partial<AgendaItem> = {}): AgendaItem => ({
  source: 'calendar',
  title,
  start,
  allDay: false,
  ...extra,
});

describe('Your day, the morning message', () => {
  it('lists the day in the person’s clock, calendar first, then the list', () => {
    const d = composeDayDigest(
      [
        entry('Dentist', '2026-11-16T08:00:00.000Z', { location: 'Chur' }),
        entry('AOZ: Termin GEP', '2026-11-16T14:00:00.000Z', {
          calendarName: 'Work',
          source: 'linked',
        }),
        {
          source: 'task',
          title: 'Call the bank',
          start: '2026-11-16T17:00:00.000Z',
          allDay: false,
        },
      ],
      ['File the tax return'],
      zone,
      today
    );
    expect(d).toEqual({
      day: today,
      title: expect.stringMatching(/: 2 things in your calendar, 1 to do, 1 overdue$/),
      lines: [
        '9:00 AM Dentist · Chur',
        '3:00 PM AOZ: Termin GEP (Work)',
        'To do: Call the bank',
        'Overdue: File the tax return',
      ],
    });
  });

  it('says nothing on an empty day', () => {
    expect(composeDayDigest([], [], zone, today)).toBeNull();
  });

  it('keeps an all-day entry only on its own day', () => {
    const d = composeDayDigest(
      [
        entry('Yesterday’s trip', '2026-11-14T23:00:00.000Z', { allDay: true }),
        entry('Holiday', '2026-11-16', { allDay: true, source: 'linked' }),
      ],
      [],
      zone,
      today
    );
    expect(d?.lines).toEqual(['All day Holiday']);
  });

  it('caps the lines and says how many more', () => {
    const items = Array.from({ length: 12 }, (_, i) =>
      entry(`Thing ${i}`, `2026-11-16T${String(6 + i).padStart(2, '0')}:00:00.000Z`)
    );
    const d = composeDayDigest(items, [], zone, today);
    expect(d?.lines).toHaveLength(8);
    expect(d?.lines.at(-1)).toBe('+5 more');
  });

  it('goes to the phone with the calendar one tap away, once a day', () => {
    const d = composeDayDigest([entry('Dentist', '2026-11-16T08:00:00.000Z')], [], zone, today)!;
    expect(dayDigestNotice(d)).toMatchObject({
      action: { label: 'Open calendar', path: '/dashboard/calendar' },
      key: `cat-brief:day:${today}`,
      body: '9:00 AM Dentist',
    });
  });
});

describe('Your day as the Cat’s message in Messages', () => {
  it('reads as a message that can be answered', async () => {
    const { dayDigestMessage } = await import('@/services/cat/day-digest');
    const d = composeDayDigest([entry('Dentist', '2026-11-16T08:00:00.000Z')], [], zone, today)!;
    expect(dayDigestMessage(d, 'https://orangecat.ch/')).toBe(
      [
        d.title,
        '',
        '9:00 AM Dentist',
        '',
        'Your calendar: https://orangecat.ch/dashboard/calendar',
        'Reply here to change anything.',
      ].join('\n')
    );
  });
});
