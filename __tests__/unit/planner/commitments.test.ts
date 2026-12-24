import { describe, expect, it } from 'vitest';
import { agendaText, readAgendaBetween, type AgendaItem } from '@/services/planner/calendar';
import { agendaForPage } from '@/services/planner/calendar-page';
import { bookingTitle, eventPlace } from '@/services/planner/commitments';

/** A client whose every table is empty: the agenda's own readers find nothing. */
function emptyClient() {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  for (const m of ['select', 'eq', 'gte', 'lte', 'lt', 'in', 'or', 'order']) {
    chain[m] = self;
  }
  chain.limit = async () => ({ data: [], error: null });
  return { from: () => chain } as never;
}

const from = new Date('2026-11-16T00:00:00Z');
const until = new Date('2026-11-23T00:00:00Z');
const none = {
  google: async () => ({ items: [], note: null }),
  linked: async () => ({ items: [], notes: [] }),
};

describe('bookings and events in the calendar', () => {
  it('a request nobody agreed to yet says whose move it is', () => {
    expect(bookingTitle('Haircut', 'confirmed', false)).toBe('Haircut');
    expect(bookingTitle('Haircut', 'pending', false)).toBe('Haircut (to confirm)');
    expect(bookingTitle('Haircut', 'pending', true)).toBe('Haircut (requested)');
    expect(bookingTitle('', 'confirmed', true)).toBe('Booking');
  });

  it('an event is somewhere, online, or nowhere stated', () => {
    expect(eventPlace({ venue_name: 'Volkshaus', venue_city: 'Zürich', is_online: false })).toBe(
      'Volkshaus, Zürich'
    );
    expect(eventPlace({ venue_name: null, venue_city: null, is_online: true })).toBe('Online');
    expect(eventPlace({ venue_name: null, venue_city: null, is_online: false })).toBeNull();
  });

  it('sit in the one agenda in time order, each with the page that acts on it', async () => {
    const commitments = async (): Promise<AgendaItem[]> => [
      {
        source: 'event',
        title: 'Bitcoin meetup',
        start: '2026-11-18T18:00:00.000Z',
        end: '2026-11-18T20:00:00.000Z',
        allDay: false,
        location: 'Online',
        href: '/events/ev1',
      },
      {
        source: 'booking',
        title: 'Haircut (to confirm)',
        start: '2026-11-17T09:00:00.000Z',
        end: '2026-11-17T09:30:00.000Z',
        allDay: false,
        href: '/dashboard/bookings/b1',
      },
    ];
    const agenda = await readAgendaBetween(emptyClient(), 'u1', from, until, {
      ...none,
      commitments,
    });
    expect(agenda.items.map(i => `${i.source}:${i.title}`)).toEqual([
      'booking:Haircut (to confirm)',
      'event:Bitcoin meetup',
    ]);
    // What the Cat is told names the kind and the page.
    const text = agendaText(agenda, 'Europe/Zurich');
    expect(text).toContain(
      '- Tue 2026-11-17 10:00 to 10:30 · Haircut (to confirm) · booking (/dashboard/bookings/b1)'
    );
    expect(text).toContain('· Bitcoin meetup · Online · event (/events/ev1)');
    // What the page draws carries the link, and no Remove (not an own entry).
    const rows = agendaForPage(agenda, 'Europe/Zurich', from).byDay.flatMap(d => d.rows);
    expect(rows.map(r => r.href)).toEqual(['/dashboard/bookings/b1', '/events/ev1']);
    expect(rows.every(r => r.entryId === undefined)).toBe(true);
  });

  it('a calendar still opens when they cannot be read', async () => {
    const agenda = await readAgendaBetween(emptyClient(), 'u1', from, until, {
      ...none,
      commitments: async () => {
        throw new Error('down');
      },
    });
    expect(agenda.items).toEqual([]);
  });
});

describe('a to-do given a time (live, 2026-11-15)', () => {
  it('shows once, as its calendar entry, not again as "Task due"', async () => {
    const rows: Record<string, unknown[]> = {
      calendar: [
        {
          id: 'e1',
          title: 'Pick up the parcel',
          starts_at: '2026-11-17T15:30:00+00:00',
          ends_at: '2026-11-17T16:30:00+00:00',
          all_day: false,
          location: null,
          made_by: 'me',
        },
      ],
      tasks: [
        {
          id: 't1',
          title: 'Pick up the parcel',
          due_date: '2026-11-17T15:30:00.000Z',
          is_reminder: false,
        },
        {
          id: 't2',
          title: 'Call the bank',
          due_date: '2026-11-17T15:30:00.000Z',
          is_reminder: false,
        },
      ],
    };
    const client = {
      from: (table: string) => {
        const chain: Record<string, unknown> = {};
        for (const m of [
          'select',
          'eq',
          'gte',
          'lte',
          'lt',
          'in',
          'or',
          'order',
          'is',
          'neq',
          'not',
        ]) {
          chain[m] = () => chain;
        }
        const key = /task/i.test(table) ? 'tasks' : /calendar|entr/i.test(table) ? 'calendar' : '';
        chain.limit = async () => ({ data: rows[key] ?? [], error: null });
        return chain;
      },
    } as never;
    const agenda = await readAgendaBetween(client, 'u1', from, until, {
      ...none,
      commitments: async () => [],
    });
    expect(agenda.items.map(i => `${i.source}:${i.title}`)).toEqual([
      'calendar:Pick up the parcel',
      'task:Call the bank',
    ]);
  });
});

describe('the calendar read flags what a model might miss (live, 2026-11-15)', () => {
  it('marks a start in the small hours and an entry OrangeCat cannot change', () => {
    const text = agendaText(
      {
        days: 7,
        googleNote: null,
        items: [
          {
            source: 'linked',
            title: 'for Monday p.m. Visit Anja',
            start: '2026-11-16T01:00:00.000Z',
            end: '2026-11-16T02:00:00.000Z',
            allDay: false,
            calendarName: 'Family',
          },
          {
            source: 'calendar',
            id: 'e1',
            title: 'Theater',
            start: '2026-11-20T18:00:00.000Z',
            allDay: false,
          },
        ],
      },
      'Europe/Zurich'
    );
    expect(text).toContain('02:00');
    expect(text).toMatch(/Visit Anja.*starts in the small hours, check the time · read-only here/);
    expect(text).toMatch(/19:00 · Theater \[entry_id: e1\]/);
  });
});
