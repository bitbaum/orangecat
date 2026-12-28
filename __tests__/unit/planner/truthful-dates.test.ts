import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const saved = vi.hoisted(() => ({ zone: null as string | null }));
vi.mock('@/services/companions/rules', async orig => ({
  ...((await orig()) as object),
  getBotSettings: async () => ({ rules: null, timeZone: saved.zone }),
}));

import { productivityHandlers } from '@/services/cat/handlers/productivity';
import { plannerHandlers } from '@/services/cat/handlers/planner';
import { readAgenda } from '@/services/planner/calendar';
import { moveCalendarEntry } from '@/services/planner/calendar-move';
import { feedForToken } from '@/services/planner/share';
import {
  createTask,
  openTasksText,
  readOpenTasks,
  setReminder,
  updateTask,
} from '@/services/planner/tasks';

/**
 * What the person is told is what was stored. Live, 2026-12-24: "set for
 * tomorrow at 9" was said about a reminder stored in 2001.
 */
type Row = Record<string, unknown>;
const now = new Date('2026-12-24T10:00:00Z');
const opts = { zone: 'Europe/Zurich', now };
const said = (out: { data?: unknown }) => (out.data as { displayMessage: string }).displayMessage;

/** Rows in memory with the few calls the planner makes. */
function fakeDb(seed: Record<string, Row[]> = {}) {
  const tables = seed;
  const from = (name: string) => {
    const rows = (tables[name] ??= []);
    const filters: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let insert: Row | null = null;
    const run = () => {
      if (insert) {
        rows.push({ id: `row-${rows.length + 1}`, ...insert });
        return rows.slice(-1);
      }
      const hit = rows.filter(r => filters.every(f => f(r)));
      hit.forEach(r => Object.assign(r, patch ?? {}));
      return hit;
    };
    const one = async () => ({ data: run()[0] ?? null, error: null });
    const q: Row = {
      select: () => q,
      order: () => q,
      eq: (k: string, v: unknown) => (filters.push(r => r[k] === v), q),
      in: (k: string, v: unknown[]) => (filters.push(r => v.includes(r[k])), q),
      gte: (k: string, v: string) => (filters.push(r => String(r[k]) >= v), q),
      lte: (k: string, v: string) => (filters.push(r => String(r[k]) <= v), q),
      insert: (v: Row) => ((insert = v), q),
      update: (v: Row) => ((patch = v), q),
      limit: async (n: number) => ({ data: run().slice(0, n), error: null }),
      single: one,
      maybeSingle: one,
      then: (resolve: (v: unknown) => unknown) => resolve({ data: run(), error: null }),
    };
    return q;
  };
  return { client: { from } as never, tables };
}

beforeEach(() => {
  saved.zone = null;
});

describe('a reminder', () => {
  it('is confirmed with the date that was stored, in the person’s clock', async () => {
    const db = fakeDb();
    const out = await setReminder(
      db.client,
      'u1',
      { title: 'Buy milk', due_date: 'tomorrow at 9' },
      opts
    );
    expect(db.tables.tasks[0].due_date).toBe('2026-12-25T08:00:00.000Z');
    expect(said(out)).toBe('Reminder set for Fri 25 Dec 2026, 09:00: "Buy milk"');
  });

  it('rings at nine when only a day is said', async () => {
    const db = fakeDb();
    await setReminder(db.client, 'u1', { title: 'x', due_date: 'Monday' }, opts);
    expect(db.tables.tasks[0].due_date).toBe('2026-12-28T08:00:00.000Z');
  });

  it('is not made when its time cannot be read', async () => {
    const db = fakeDb();
    const out = await setReminder(db.client, 'u1', { title: 'x', due_date: 'soonish' }, opts);
    expect(out).toEqual({
      success: false,
      error:
        'I could not read when to remind you from "soonish". Say a day and a time, such as "tomorrow at 9".',
    });
    expect(db.tables.tasks ?? []).toHaveLength(0);
  });
});

describe('a to-do', () => {
  it('given a day is due at that day’s end', async () => {
    const db = fakeDb();
    const out = await createTask(
      db.client,
      'u1',
      { title: 'Tax form', due_date: 'by Monday' },
      opts
    );
    expect(db.tables.tasks[0].due_date).toBe('2026-12-28T22:59:00.000Z');
    expect(said(out)).toMatch(/"Tax form", due Mon 28 Dec 2026$/);
  });

  it('with a date that cannot be read is kept without one, and says so', async () => {
    const db = fakeDb();
    const out = await createTask(db.client, 'u1', { title: 'Tax form', due_date: 'soonish' }, opts);
    expect(out.success).toBe(true);
    expect(db.tables.tasks[0].due_date).toBeNull();
    expect(said(out)).toContain('It has no date, because I could not read one from "soonish".');
  });

  it('without a date says nothing about one', async () => {
    const out = await createTask(fakeDb().client, 'u1', { title: 'Tax form' }, opts);
    expect(said(out)).toMatch(/"Tax form"$/);
  });
});

describe('moving one', () => {
  const rung = (): Row => ({
    id: 't1',
    created_by: 'u1',
    title: 'Call Ana',
    is_reminder: true,
    due_date: '2026-12-24T08:00:00.000Z',
    reminded_at: '2026-12-24T08:00:10.000Z',
  });

  it('to a later time lets a reminder that has rung ring again', async () => {
    const db = fakeDb({ tasks: [rung()] });
    const out = await updateTask(db.client, 'u1', { task_id: 't1', due_date: 'tomorrow' }, opts);
    expect(db.tables.tasks[0]).toMatchObject({
      due_date: '2026-12-25T08:00:00.000Z',
      reminded_at: null,
    });
    expect(said(out)).toContain('now due Fri 25 Dec 2026, 09:00');
  });

  it('to a time already past, or changing only its title, does not', async () => {
    const db = fakeDb({ tasks: [rung()] });
    await updateTask(db.client, 'u1', { task_id: 't1', due_date: '2026-12-24T09:30' }, opts);
    await updateTask(db.client, 'u1', { task_id: 't1', title: 'Call Ben' }, opts);
    expect(db.tables.tasks[0].reminded_at).toBe('2026-12-24T08:00:10.000Z');
  });

  it('to words that cannot be read changes nothing, and says so', async () => {
    const db = fakeDb({ tasks: [rung()] });
    const out = await updateTask(
      db.client,
      'u1',
      { task_id: 't1', title: 'New', due_date: 'soonish' },
      opts
    );
    expect(out.success).toBe(false);
    expect(out.error).toContain('from "soonish"');
    expect(db.tables.tasks[0]).toEqual(rung());
  });

  it('to no date clears it, as the page does', async () => {
    const db = fakeDb({ tasks: [rung()] });
    const out = await updateTask(db.client, 'u1', { task_id: 't1', due_date: '' }, opts);
    expect(db.tables.tasks[0].due_date).toBeNull();
    expect(said(out)).toContain('It has no date now.');
  });
});

describe('a row the old reader stored in 2001', () => {
  const seed = () =>
    fakeDb({
      tasks: [
        { id: 'old', title: 'Buy milk', due_date: '2001-09-01T07:00:00+00:00' },
        { id: 'new', title: 'Call Ana', due_date: '2026-12-25T08:00:00+00:00' },
      ].map(t => ({ ...t, created_by: 'u1', is_completed: false, is_archived: false })),
    });

  it('is an open to-do with no date, after the dated ones', async () => {
    const tasks = await readOpenTasks(seed().client, 'u1');
    expect(tasks?.map(t => [t.id, t.dueDate])).toEqual([
      ['new', '2026-12-25T08:00:00+00:00'],
      ['old', null],
    ]);
    const text = openTasksText(tasks ?? [], 'Europe/Zurich', now);
    expect(text).toContain('- Call Ana · due Fri 2026-12-25 09:00 [task_id: new]');
    expect(text).toContain('- Buy milk · no date [task_id: old]');
  });

  it('is not in the agenda, even of 2001', async () => {
    const quiet = {
      google: async () => ({ items: [], note: null }),
      linked: async () => ({ items: [], notes: [] }),
      commitments: async () => [],
    };
    const then = new Date('2001-08-30T00:00:00Z');
    expect((await readAgenda(seed().client, 'u1', 7, then, quiet)).items).toEqual([]);
  });
});

describe('the clock a hand uses', () => {
  // These handlers read the real clock, and a reminder in the past is refused.
  // So the day is held still: with the real one, this case failed for every
  // pull request from the morning of 28 December 2026 on, the day it names.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const add = async (turnZone?: string) => {
    const db = fakeDb();
    const entry = { title: 'Dentist', start: '2026-12-28T10:00' };
    await plannerHandlers.calendar_add(db.client, 'u1', 'a1', entry, { zone: turnZone });
    const due = { title: 'Buy milk', due_date: '2026-12-28T10:00' };
    await productivityHandlers.set_reminder(db.client, 'u1', 'a1', due, { zone: turnZone });
    expect(db.tables.tasks[0].due_date).toBe(db.tables.calendar_entries[0].starts_at);
    return db.tables.calendar_entries[0].starts_at;
  };

  it('is the saved zone, else the turn’s, else the fallback', async () => {
    expect(await add()).toBe('2026-12-28T09:00:00.000Z');
    expect(await add('America/New_York')).toBe('2026-12-28T15:00:00.000Z');
    saved.zone = 'Asia/Tokyo';
    expect(await add('America/New_York')).toBe('2026-12-28T01:00:00.000Z');
  });
});

describe('moving a calendar entry to a time alone', () => {
  it('keeps it on its own day', async () => {
    const id = '22222222-2222-4222-8222-222222222222';
    const db = fakeDb({
      calendar_entries: [
        {
          id,
          user_id: 'u1',
          title: 'Dentist',
          starts_at: '2026-12-28T08:00:00+00:00',
          ends_at: null,
          all_day: false,
        },
      ],
    });
    const move = { entry_id: id, start: 'at 10', end: '11:00' };
    const out = await moveCalendarEntry(db.client, 'u1', move, opts);
    expect(db.tables.calendar_entries[0]).toMatchObject({
      starts_at: '2026-12-28T09:00:00.000Z',
      ends_at: '2026-12-28T10:00:00.000Z',
    });
    expect(said(out)).toContain('to Mon 2026-12-28 10:00');
  });
});

describe('the calendar a phone subscribes to', () => {
  it('shows a whole day on its own day for a person who saved no zone', async () => {
    const token = 'a'.repeat(43);
    const db = fakeDb({
      calendar_share_tokens: [{ token, user_id: 'u1' }],
      calendar_entries: [
        {
          id: 'e1',
          user_id: 'u1',
          title: 'Holiday',
          // Midnight of the 28th in Zurich.
          starts_at: '2026-12-27T23:00:00+00:00',
          ends_at: null,
          all_day: true,
          location: null,
          notes: null,
          updated_at: '2026-12-24T10:00:00+00:00',
        },
      ],
    });
    const file = await feedForToken(db.client, token, now, async () => []);
    expect(file).toContain('DTSTART;VALUE=DATE:20261228');
  });
});
