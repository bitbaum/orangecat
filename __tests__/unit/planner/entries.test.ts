import { describe, expect, it } from 'vitest';
import { createPlannerDb } from '../../../test-utils/plannerDb';
import { readAgendaBetween, type AgendaDeps } from '@/services/planner/calendar';
import { agendaForPage } from '@/services/planner/calendar-page';
import { entryOfItem } from '@/services/planner/entry-shape';
import {
  addEntry,
  changeEntry,
  removeEntry,
  type EntryFields,
} from '@/services/planner/entry-write';

/**
 * The person's own calendar entries: what is written, what is shown on which
 * day, and that every write can be taken back with the call it answers with.
 */

const zone = 'Europe/Zurich';
const now = new Date('2026-12-24T09:00:00Z');
const opts = { zone, now };
const nothingElse: AgendaDeps = {
  zone,
  google: async () => ({ items: [], note: null }),
  linked: async () => ({ items: [], notes: [] }),
  commitments: async () => [],
};

function setup() {
  const db = createPlannerDb();
  const rows = () => db.table('calendar_entries');
  const add = async (fields: EntryFields, more = {}) => {
    const out = await addEntry(db.client, 'u1', fields, { ...opts, ...more });
    if (!out.ok) {
      throw new Error(out.error);
    }
    return out;
  };
  const change = async (id: string, fields: EntryFields, more = {}) => {
    const out = await changeEntry(db.client, 'u1', id, fields, { ...opts, ...more });
    if (!out.ok) {
      throw new Error(out.error);
    }
    return out;
  };
  /** What the page draws, day by day. */
  const page = async (from: string, until: string) => {
    const agenda = await readAgendaBetween(
      db.client,
      'u1',
      new Date(from),
      new Date(until),
      nothingElse
    );
    return agendaForPage(agenda, zone, now).byDay;
  };
  /** Everything but the stamp, which every write moves. */
  const stored = () => rows().map(({ updated_at: _at, created_at: _made, id: _id, ...r }) => r);
  return { db, rows, add, change, page, stored };
}

describe('changing an entry', () => {
  it('changes title, place, notes and times, and the undo puts back exactly what was there', async () => {
    const { add, change, stored } = setup();
    const { entry } = await add({
      title: 'Dentist',
      start: '2026-12-28T09:00',
      minutes: 30,
      where: 'Chur',
      notes: 'Bring the card',
    });
    const before = stored();
    const changed = await change(entry.id as string, {
      title: 'Dentist, second visit',
      where: null,
      notes: 'Pay',
      start: '2026-12-29T14:00',
      end: '2026-12-29T15:15',
    });
    expect(changed.entry).toMatchObject({
      title: 'Dentist, second visit',
      where: null,
      notes: 'Pay',
      start: '2026-12-29T14:00:00+01:00',
      end: '2026-12-29T15:15:00+01:00',
    });
    const { id, ...was } = changed.undo?.arguments as { id: string } & EntryFields;
    expect(changed.undo?.do).toBe('entry.change');
    await change(id, was);
    expect(stored()).toEqual(before);
  });

  it('makes it a whole day, and a whole day a time again', async () => {
    const { add, change, stored } = setup();
    const { entry } = await add({ title: 'Move', start: '2026-12-28T09:00', minutes: 60 });
    const before = stored();
    const whole = await change(entry.id as string, { all_day: true });
    expect(whole.entry).toMatchObject({ all_day: true, start: '2026-12-28', end: '2026-12-28' });
    const { id, ...was } = whole.undo?.arguments as { id: string } & EntryFields;
    await change(id, was);
    expect(stored()).toEqual(before);
  });

  it('says what it could not do, and changes nothing', async () => {
    const { db, add, stored } = setup();
    const { entry } = await add({ title: 'Dentist', start: '2026-12-28T09:00', minutes: 30 });
    const before = stored();
    const id = entry.id as string;
    const refused = async (who: string, what: EntryFields) => {
      const out = await changeEntry(db.client, who, id, what, opts);
      return out.ok ? 'changed' : out.code;
    };
    expect(await refused('u2', { title: 'Mine now' })).toBe('not_found');
    expect(await refused('u1', { start: 'some day soonish' })).toBe('unreadable');
    expect(await refused('u1', { end: '2026-12-28T08:00' })).toBe('invalid');
    expect(await refused('u1', { repeats: 'now and then' })).toBe('unreadable');
    expect(await refused('u1', { title: '  ' })).toBe('invalid');
    expect(await refused('u1', {})).toBe('invalid');
    expect(stored()).toEqual(before);
  });
});

describe('leaving out one day of a repeating entry', () => {
  const yoga = { title: 'Yoga', start: '2026-12-28T23:30', minutes: 60, repeats: 'every Monday' };
  const span = ['2026-12-27T23:00:00Z', '2027-01-20T23:00:00Z'] as const;
  const daysWith = (days: Array<{ day: string; rows: Array<{ title: string }> }>) =>
    days.filter(d => d.rows.some(i => i.title === 'Yoga')).map(d => d.day);

  it('takes out that day only, also when tapped on its part past midnight, and gives it back', async () => {
    const { add, change, page, stored } = setup();
    const { entry } = await add(yoga);
    const id = entry.id as string;
    const before = await page(...span);
    const out = await change(id, { skip: '2027-01-05' });
    expect(stored()[0].skipped).toEqual(['2027-01-04']);
    const after = await page(...span);
    expect(daysWith(before)).toContain('2027-01-04');
    expect(daysWith(after)).not.toContain('2027-01-04');
    expect(daysWith(after)).toEqual(expect.arrayContaining(['2026-12-28', '2027-01-11']));

    const {
      id: _id,
      zone: _zone,
      ...back
    } = (out.undo?.arguments ?? {}) as EntryFields & {
      id: string;
      zone?: string;
    };
    await change(id, back);
    expect(await page(...span)).toEqual(before);
  });

  it('keeps the gap when the whole entry moves, and through remove and undo', async () => {
    const { db, add, change, stored } = setup();
    const { entry } = await add(yoga);
    const id = entry.id as string;
    await change(id, { skip: '2027-01-04' });
    await change(id, { start: '2026-12-29T18:00' });
    expect(stored()[0].skipped).toEqual(['2027-01-05']);
    const before = stored();
    const removed = await removeEntry(db.client, 'u1', id, opts);
    const { zone: on, ...fields } = (removed.ok && removed.undo?.arguments) as EntryFields & {
      zone: string;
    };
    await add(fields, { zone: on });
    expect(stored()[0].skipped).toEqual(before[0].skipped);
  });

  it('refuses a day it does not happen on, and an entry that happens once', async () => {
    const { db, add } = setup();
    const weekly = await add(yoga);
    const once = await add({ title: 'Dentist', start: '2026-12-28T09:00' });
    for (const [id, skip] of [
      [weekly.entry.id, '2027-01-07'],
      [once.entry.id, '2026-12-28'],
    ]) {
      const out = await changeEntry(db.client, 'u1', id as string, { skip: skip as string }, opts);
      expect(out).toMatchObject({ ok: false, code: 'invalid' });
    }
  });
});

describe('removing an entry', () => {
  it('answers with the whole entry, which puts it back as it was', async () => {
    const { db, add, stored } = setup();
    const { entry } = await add(
      {
        title: 'Swimming',
        start: '2026-12-28T18:00',
        minutes: 45,
        where: 'Bad Ragaz',
        notes: 'Towel',
        repeats: 'every Monday',
      },
      { madeBy: 'bot-7', wordsFrom: 'others' }
    );
    const before = stored();
    const removed = await removeEntry(db.client, 'u1', entry.id as string, opts);
    if (!removed.ok) {
      throw new Error(removed.error);
    }
    expect(removed.entry).toMatchObject({ title: 'Swimming', repeats: { words: 'every Monday' } });
    expect(stored()).toEqual([]);
    const {
      made_by,
      text_from,
      zone: on,
      ...fields
    } = removed.undo?.arguments as EntryFields & {
      made_by: string;
      text_from: 'others';
      zone: string;
    };
    await add(fields, { madeBy: made_by, wordsFrom: text_from, zone: on });
    expect(stored()).toEqual(before);
  });

  it('is for its owner only', async () => {
    const { db, add, rows } = setup();
    const { entry } = await add({ title: 'Dentist', start: '2026-12-28T09:00' });
    const out = await removeEntry(db.client, 'u2', entry.id as string, opts);
    expect(out).toMatchObject({ ok: false, code: 'not_found' });
    expect(rows()).toHaveLength(1);
  });
});

describe('an entry that repeats', () => {
  it('is on each of its days, at the same hour when the clocks change', async () => {
    const { add, page } = setup();
    await add({ title: 'Choir', start: '2026-12-28T19:00', minutes: 90, repeats: 'every Monday' });
    const days = await page('2027-03-14T23:00:00Z', '2027-04-05T22:00:00Z');
    expect(days.map(d => [d.day, d.rows[0].time, d.rows[0].repeats])).toEqual([
      ['2027-03-15', '19:00 to 20:30', 'every Monday'],
      ['2027-03-22', '19:00 to 20:30', 'every Monday'],
      ['2027-03-29', '19:00 to 20:30', 'every Monday'],
      ['2027-04-05', '19:00 to 20:30', 'every Monday'],
    ]);
  });

  it('begins on the first day its words name', async () => {
    const { add } = setup();
    const { entry } = await add({ title: 'Bins', start: 'every Friday at 7' });
    expect(entry).toMatchObject({
      start: '2026-12-25T07:00:00+01:00',
      repeats: { rule: 'FREQ=WEEKLY;BYDAY=FR' },
    });
  });

  it('moves as a whole, and the undo moves it back', async () => {
    const { add, change, page, stored } = setup();
    const { entry } = await add({
      title: 'Choir',
      start: '2026-12-28T19:00',
      minutes: 90,
      repeats: 'every Monday',
    });
    const before = stored();
    // Tuesday the 5th, said while looking at Monday the 4th.
    const moved = await change(entry.id as string, { start: '2027-01-05T18:00' });
    const days = await page('2026-12-27T23:00:00Z', '2027-01-12T23:00:00Z');
    expect(days.map(d => [d.day, d.rows[0].time])).toEqual([
      ['2026-12-29', '18:00 to 19:30'],
      ['2027-01-05', '18:00 to 19:30'],
      ['2027-01-12', '18:00 to 19:30'],
    ]);
    const { id, ...was } = moved.undo?.arguments as { id: string } & EntryFields;
    await change(id, was);
    expect(stored()).toEqual(before);
  });

  it('can stop repeating, and that can be taken back', async () => {
    const { add, change, stored } = setup();
    const { entry } = await add({
      title: 'Choir',
      start: '2026-12-07T19:00',
      minutes: 90,
      repeats: 'every Monday',
    });
    const before = stored();
    const once = await change(entry.id as string, { repeats: null });
    expect(once.entry).toMatchObject({ repeats: null, start: '2026-12-28T19:00:00+01:00' });
    const { id, ...was } = once.undo?.arguments as { id: string } & EntryFields;
    await change(id, was);
    expect(stored()).toEqual(before);
  });

  it('gets a new end from the end of the day that is on the screen', async () => {
    const { add, change } = setup();
    const { entry } = await add({
      title: 'Choir',
      start: '2026-12-28T19:00',
      minutes: 60,
      repeats: 'every Monday',
    });
    const longer = await change(entry.id as string, { end: '2027-01-04T21:00' });
    expect(longer.entry).toMatchObject({
      start: '2026-12-28T19:00:00+01:00',
      end: '2026-12-28T21:00:00+01:00',
    });
  });
});

describe('an entry of several days', () => {
  it('is drawn on each of its days, also when the view begins in the middle of it', async () => {
    const { add, page } = setup();
    await add({ title: 'Skiing', start: '2026-12-26', end: '2026-12-29' });
    const days = await page('2026-12-27T23:00:00Z', '2027-01-03T23:00:00Z');
    expect(days.map(d => [d.day, d.rows.map(r => [r.title, r.time])])).toEqual([
      ['2026-12-28', [['Skiing', 'All day']]],
      ['2026-12-29', [['Skiing', 'All day']]],
    ]);
    expect(days[0].rows[0]).toMatchObject({ firstDay: '2026-12-26', lastDay: '2026-12-29' });
  });

  it('with hours takes the evening, the whole day between, and the morning', async () => {
    const { add, page } = setup();
    await add({ title: 'Night train', start: '2026-12-28T20:00', end: '2026-12-30T08:30' });
    const days = await page('2026-12-27T23:00:00Z', '2027-01-03T23:00:00Z');
    expect(
      days.map(d => [d.day, d.rows[0].time, d.rows[0].startMinute, d.rows[0].endMinute])
    ).toEqual([
      ['2026-12-28', '20:00 to 08:30', 1200, 1440],
      ['2026-12-29', 'All day', null, null],
      ['2026-12-30', 'until 08:30', 0, 510],
    ]);
  });

  it('until midnight is on one day', async () => {
    const { add, page } = setup();
    await add({ title: 'Party', start: '2026-12-31T20:00', end: '2027-01-01T00:00' });
    const days = await page('2026-12-30T23:00:00Z', '2027-01-03T23:00:00Z');
    expect(days.map(d => d.day)).toEqual(['2026-12-31']);
  });
});

describe('the agenda', () => {
  it('shows a to-do for a day without an hour', async () => {
    const { db, page } = setup();
    db.table('tasks').push({
      id: 't1',
      created_by: 'u1',
      title: 'Tax form',
      due_date: '2026-12-28T22:59:00.000Z',
      due_has_time: false,
      is_reminder: false,
      is_completed: false,
      is_archived: false,
    });
    const [day] = await page('2026-12-27T23:00:00Z', '2026-12-28T23:00:00Z');
    expect(day.rows[0]).toMatchObject({ title: 'Tax form', time: 'All day', taskId: 't1' });
  });

  it('says so when the entries could not be read, and does not look like a free day', async () => {
    const { client } = createPlannerDb();
    const broken = {
      from: () => {
        throw new Error('down');
      },
      rpc: (client as never as { rpc: unknown }).rpc,
    };
    const agenda = await readAgendaBetween(
      broken as never,
      'u1',
      now,
      new Date(now.getTime() + 86_400_000),
      nothingElse
    );
    expect(agenda.googleNote).toContain('Your own entries could not be read just now.');
  });

  it('hands programs outside whose words an entry is, and what they may change', async () => {
    const { db, add } = setup();
    await add(
      { title: 'From a letter', start: '2026-12-28T09:00' },
      { madeBy: 'bot-7', wordsFrom: 'others' }
    );
    const agenda = await readAgendaBetween(
      db.client,
      'u1',
      new Date('2026-12-27T23:00:00Z'),
      new Date('2026-12-28T23:00:00Z'),
      {
        ...nothingElse,
        linked: async () => ({
          items: [
            {
              source: 'linked',
              title: 'Team sync',
              start: '2026-12-28T13:00:00.000Z',
              allDay: false,
              calendarName: 'Work',
            },
          ],
          notes: [],
        }),
      }
    );
    expect(agenda.items.map(i => entryOfItem(i, zone))).toMatchObject([
      { title: 'From a letter', text_from: 'others', made_by: 'bot-7', editable: true },
      { title: 'Team sync', text_from: 'others', made_by: null, editable: false, calendar: 'Work' },
    ]);
  });
});
