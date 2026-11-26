import { describe, expect, it } from 'vitest';
import { CAT_ACTIONS } from '@/config/cat-actions';
import { moveCalendarEntry } from '@/services/planner/calendar-move';
import type { AgendaDeps, AgendaItem } from '@/services/planner/calendar';

/**
 * Moving an entry in the person's own calendar: only their own entries
 * move, a new start keeps the length unless a new one is given, and an
 * entry from a linked calendar or Google says where it is changed.
 */

type Row = Record<string, unknown>;

/** Rows in memory with the few calls a move makes. */
function fakeDb(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = { ...seed };
  const from = (name: string) => {
    const rows = (tables[name] ??= []);
    const filters: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    const run = () => {
      const hit = rows.filter(r => filters.every(f => f(r)));
      if (patch) {
        hit.forEach(r => Object.assign(r, patch));
      }
      return hit;
    };
    const q: Record<string, unknown> = {
      select: () => q,
      order: () => q,
      update: (v: Row) => ((patch = v), q),
      eq: (k: string, v: unknown) => (filters.push(r => r[k] === v), q),
      gte: (k: string, v: string) => (filters.push(r => String(r[k]) >= v), q),
      lte: (k: string, v: string) => (filters.push(r => String(r[k]) <= v), q),
      limit: (count: number) => Promise.resolve({ data: run().slice(0, count), error: null }),
      then: (resolve: (v: unknown) => unknown) => resolve({ data: run(), error: null }),
    };
    return q;
  };
  return { client: { from } as never, tables };
}

const ID = '11111111-1111-4111-8111-111111111111';
const own = (extra: Row = {}): Row => ({
  id: ID,
  user_id: 'u1',
  title: 'Dentist',
  starts_at: '2026-11-16T08:00:00.000Z',
  ends_at: '2026-11-16T08:30:00.000Z',
  all_day: false,
  location: 'Chur',
  made_by: 'cat',
  ...extra,
});

const outside = (items: AgendaItem[]): AgendaDeps => ({
  google: async () => ({ items: items.filter(i => i.source === 'google'), note: null }),
  linked: async () => ({ items: items.filter(i => i.source === 'linked'), notes: [] }),
  commitments: async () => [],
});
const now = new Date('2026-11-15T12:00:00Z');

describe('calendar_move', () => {
  // It does not ask first, unlike calendar_remove: "reschedule to 7pm" in
  // Messages is done, not proposed (#1842). Nothing is lost by a move.
  it('is a registered action at the same risk as calendar_remove', () => {
    const move = CAT_ACTIONS.calendar_move;
    const remove = CAT_ACTIONS.calendar_remove;
    expect(move.enabled).toBe(true);
    expect(move.riskLevel).toBe(remove.riskLevel);
    expect(move.requiresConfirmation).toBe(false);
    expect(move.category).toBe(remove.category);
  });

  it('moves an own entry to a new start in the person’s zone and keeps its length', async () => {
    const db = fakeDb({ calendar_entries: [own()] });
    const moved = await moveCalendarEntry(
      db.client,
      'u1',
      { entry_id: ID, start: '2026-11-17T10:00' },
      { zone: 'Europe/Zurich', now }
    );
    expect(moved.success).toBe(true);
    const row = db.tables.calendar_entries[0];
    expect(row.starts_at).toBe('2026-11-17T09:00:00.000Z');
    expect(row.ends_at).toBe('2026-11-17T09:30:00.000Z');
    expect(row.title).toBe('Dentist');
    expect(row.location).toBe('Chur');
    expect(String((moved.data as Row).displayMessage)).toContain('2026-11-17 10:00');
  });

  it('takes a new length, title and place when they are given', async () => {
    const db = fakeDb({ calendar_entries: [own()] });
    const moved = await moveCalendarEntry(
      db.client,
      'u1',
      {
        entry_id: ID,
        start: '2026-11-17T10:00',
        minutes: 60,
        title: 'Dentist check',
        location: 'Thusis',
      },
      { zone: 'Europe/Zurich', now }
    );
    expect(moved.success).toBe(true);
    expect(db.tables.calendar_entries[0]).toMatchObject({
      ends_at: '2026-11-17T10:00:00.000Z',
      title: 'Dentist check',
      location: 'Thusis',
    });
  });

  it('finds an own entry by its title when no entry_id was given', async () => {
    const db = fakeDb({ calendar_entries: [own()] });
    const moved = await moveCalendarEntry(
      db.client,
      'u1',
      { entry_id: 'dentist', start: '2026-11-18T08:00' },
      { zone: 'Europe/Zurich', now, deps: outside([]) }
    );
    expect(moved.success).toBe(true);
    expect(db.tables.calendar_entries[0].starts_at).toBe('2026-11-18T07:00:00.000Z');
  });

  it('refuses an entry from a linked or Google calendar and says where to change it', async () => {
    const db = fakeDb({ calendar_entries: [own()] });
    const deps = outside([
      {
        source: 'linked',
        title: 'Team sync',
        start: '2026-11-16T13:00:00.000Z',
        allDay: false,
        calendarName: 'Work',
      },
      {
        source: 'google',
        title: 'Lunch with Anna',
        start: '2026-11-16T11:00:00.000Z',
        allDay: false,
      },
    ]);
    const linked = await moveCalendarEntry(
      db.client,
      'u1',
      { entry_id: 'Team sync', start: '2026-11-16T15:00' },
      { zone: 'Europe/Zurich', now, deps }
    );
    expect(linked.success).toBe(false);
    expect(linked.error).toContain('linked Work calendar');
    const google = await moveCalendarEntry(
      db.client,
      'u1',
      { entry_id: 'Lunch with Anna', start: '2026-11-16T13:00' },
      { zone: 'Europe/Zurich', now, deps }
    );
    expect(google.success).toBe(false);
    expect(google.error).toContain('Change it in Google Calendar');
    expect(db.tables.calendar_entries[0].starts_at).toBe('2026-11-16T08:00:00.000Z');
  });

  it('moves nothing for an unknown id, or for someone else’s entry', async () => {
    const db = fakeDb({ calendar_entries: [own()] });
    const unknown = await moveCalendarEntry(
      db.client,
      'u1',
      { entry_id: '22222222-2222-4222-8222-222222222222', start: '2026-11-17T10:00' },
      { zone: 'Europe/Zurich', now }
    );
    expect(unknown).toEqual({ success: false, error: 'No such entry in your calendar.' });
    const notTheirs = await moveCalendarEntry(
      db.client,
      'u2',
      { entry_id: ID, start: '2026-11-17T10:00' },
      { zone: 'Europe/Zurich', now }
    );
    expect(notTheirs.success).toBe(false);
    expect(db.tables.calendar_entries[0].starts_at).toBe('2026-11-16T08:00:00.000Z');
  });

  it('asks what changes, and refuses an end before the start', async () => {
    const db = fakeDb({ calendar_entries: [own()] });
    expect((await moveCalendarEntry(db.client, 'u1', { entry_id: ID }, { now })).success).toBe(
      false
    );
    const backwards = await moveCalendarEntry(
      db.client,
      'u1',
      { entry_id: ID, start: '2026-11-17T10:00', end: '2026-11-17T09:00' },
      { zone: 'Europe/Zurich', now }
    );
    expect(backwards.error).toBe('It cannot end before it starts.');
  });
});
