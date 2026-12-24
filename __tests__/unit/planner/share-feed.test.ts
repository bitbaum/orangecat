import { describe, expect, it } from 'vitest';
import { createPlannerDb } from '../../../test-utils/plannerDb';
import { addEntry, changeEntry } from '@/services/planner/entry-write';
import { readCalendarFile } from '@/services/planner/ics-read';
import { feedForToken, readShare, shareTodos } from '@/services/planner/share';

/**
 * The calendar a phone subscribes to, read back the way a calendar app reads
 * it: what repeats keeps its hour when the clocks change, several days are
 * several days, and to-dos are in it only when the person said so.
 */

const zone = 'Europe/Zurich';
const now = new Date('2026-12-24T09:00:00Z');
const token = 'a'.repeat(43);

function setup(share: Record<string, unknown> = {}) {
  const db = createPlannerDb({
    calendar_share_tokens: [{ token, user_id: 'u1', include_todos: false, ...share }],
  });
  const file = () => feedForToken(db.client, token, now, async () => []);
  const read = async (from: string, until: string) =>
    (await readCalendarFile((await file()) ?? '', new Date(from), new Date(until), 'x')).items.map(
      i => [i.title, i.start, i.end]
    );
  return { db, file, read };
}

const task = (id: string, extra: Record<string, unknown>) => ({
  id,
  created_by: 'u1',
  title: id,
  description: null,
  is_reminder: false,
  is_completed: false,
  is_archived: false,
  updated_at: '2026-12-24T08:00:00.000Z',
  ...extra,
});

describe('the subscribed calendar', () => {
  it('keeps a weekly entry at its hour across the change of clocks', async () => {
    const { db, file, read } = setup();
    await addEntry(
      db.client,
      'u1',
      { title: 'Choir', start: '2026-12-28T19:00', minutes: 90, repeats: 'every Monday' },
      { zone, now }
    );
    expect(await file()).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO');
    expect(await read('2027-03-21T00:00:00Z', '2027-03-30T00:00:00Z')).toEqual([
      ['Choir', '2027-03-22T18:00:00.000Z', '2027-03-22T19:30:00.000Z'],
      ['Choir', '2027-03-29T17:00:00.000Z', '2027-03-29T18:30:00.000Z'],
    ]);
  });

  it('leaves out a day that was taken out, timed or whole', async () => {
    const { db, file, read } = setup();
    const daily = { repeats: 'every day' };
    for (const [title, start] of [
      ['Walk', '2026-12-28T07:00'],
      ['Diet', '2026-12-28'],
    ]) {
      const added = await addEntry(db.client, 'u1', { title, start, ...daily }, { zone, now });
      const id = (added.ok && added.entry.id) as string;
      await changeEntry(db.client, 'u1', id, { skip: '2026-12-29' }, { zone, now });
    }
    expect(await file()).toContain('EXDATE;TZID=Europe/Zurich:20261229T070000');
    expect(await file()).toContain('EXDATE;VALUE=DATE:20261229');
    const starts = (await read('2026-12-28T00:00:00Z', '2026-12-31T00:00:00Z')).map(([, at]) =>
      String(at).slice(0, 10)
    );
    expect(starts).toContain('2026-12-30');
    expect(starts).not.toContain('2026-12-29');
  });

  it('gives several whole days as several, also when they come back every year', async () => {
    const { db, read } = setup();
    await addEntry(
      db.client,
      'u1',
      { title: 'Skiing', start: '2026-12-26', end: '2026-12-29', repeats: 'every year' },
      { zone, now }
    );
    expect(await read('2027-12-01T00:00:00Z', '2028-01-01T00:00:00Z')).toEqual([
      ['Skiing', '2027-12-26', '2027-12-29'],
    ]);
  });

  it('has an entry that began long ago and still repeats', async () => {
    const { db, read } = setup();
    await addEntry(
      db.client,
      'u1',
      { title: 'Rent', start: '2024-01-01', repeats: 'every month' },
      { zone, now }
    );
    expect(await read('2027-01-31T00:00:00Z', '2027-02-02T00:00:00Z')).toEqual([
      ['Rent', '2027-02-01', null],
    ]);
  });

  it('has no to-dos until they are switched on, then only those with a day', async () => {
    const { db, file } = setup();
    db.table('tasks').push(
      task('Tax form', { due_date: '2026-12-28T22:59:00.000Z', due_has_time: false }),
      task('Call Ana', { due_date: '2026-12-29T09:00:00.000Z', due_has_time: true }),
      task('Some day', { due_date: null }),
      task('Finished', { due_date: '2026-12-28T09:00:00.000Z', is_completed: true }),
      task('Not mine', { due_date: '2026-12-28T09:00:00.000Z', created_by: 'u2' })
    );
    expect(await file()).not.toContain('Tax form');
    expect(await shareTodos(db.client, 'u1', true)).toBe(true);
    expect((await readShare(db.client, 'u1')).todos).toBe(true);
    const on = (await file()) ?? '';
    expect(on).toContain('DTSTART;VALUE=DATE:20261228');
    expect(on).toContain('DTSTART:20261229T090000Z');
    expect(on.match(/TRANSP:TRANSPARENT/g)).toHaveLength(2);
    expect(on).not.toMatch(/Some day|Finished|Not mine/);
  });

  it('has one somebody asked for only after it was accepted', async () => {
    const { db, file } = setup({ include_todos: true });
    db.table('tasks').push(
      task('Water the plants', {
        created_by: 'u2',
        due_date: '2026-12-28T22:59:00.000Z',
        due_has_time: false,
      })
    );
    const ask = {
      id: 'r1',
      task_id: 'Water the plants',
      requested_by: 'u2',
      requested_user_id: 'u1',
      message: null,
      status: 'pending',
    };
    db.table('task_requests').push(ask);
    expect(await file()).not.toContain('Water the plants');
    ask.status = 'accepted';
    expect(await file()).toContain('Water the plants');
  });

  it('cannot be given to-dos when there is no link', async () => {
    const { client } = createPlannerDb();
    expect(await shareTodos(client, 'u1', true)).toBe(false);
    expect(await readShare(client, 'u1')).toEqual({ links: null, todos: false });
  });

  it('fails when the entries cannot be read, so a phone keeps what it has', async () => {
    const { db } = setup();
    const from = (name: string) => {
      if (name === 'calendar_entries') {
        throw new Error('down');
      }
      return (db.client as unknown as { from: (n: string) => unknown }).from(name);
    };
    await expect(feedForToken({ from } as never, token, now, async () => [])).rejects.toThrow();
  });
});
