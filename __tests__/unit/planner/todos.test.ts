import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlannerDb } from '../../../test-utils/plannerDb';

const admin = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => admin.client }));
vi.mock('@/services/companions/rules', async orig => ({
  ...((await orig()) as object),
  getBotSettings: async () => ({ rules: null, timeZone: null }),
}));

import { answerAsk } from '@/services/planner/todo-ask';
import { readTodos } from '@/services/planner/todo-read';
import { addTodo, changeTodo, removeTodo, type TodoResult } from '@/services/planner/todo-write';
import { completeTask, createTask, openTasksText, openTaskOf } from '@/services/planner/tasks';

/** Thursday 24 December 2026, eleven in Zurich. */
const now = new Date('2026-12-24T10:00:00Z');
const opts = { zone: 'Europe/Zurich', now };

let db = createPlannerDb();
beforeEach(() => {
  db = createPlannerDb({
    profiles: [
      { id: 'ana', name: 'Ana', username: 'ana', display_name: 'Ana' },
      { id: 'ben', name: 'Ben', username: 'ben', display_name: 'Ben' },
    ],
  });
  admin.client = db.client;
});

const ok = (r: TodoResult) => {
  if (!r.ok) {
    throw new Error(`${r.code}: ${r.error}`);
  }
  return r;
};
const add = async (fields: Parameters<typeof addTodo>[2], extra = {}) =>
  ok(await addTodo(db.client, 'ana', fields, { ...opts, ...extra }));
const change = (id: string, fields: Parameters<typeof changeTodo>[3], who = 'ana', extra = {}) =>
  changeTodo(db.client, who, id, fields, { ...opts, ...extra });
const undo = async (r: TodoResult, who = 'ana') => {
  const { id, ...fields } = ok(r).undo.arguments;
  return ok(await change(String(id), fields, who));
};
const askBen = (task: string, status = 'pending') =>
  db.table('task_requests').push({
    id: `ask-${task}`,
    task_id: task,
    requested_by: 'ana',
    requested_user_id: 'ben',
    message: 'Can you?',
    status,
  });

describe('a day without a time is a day', () => {
  it.each(['Friday', '2026-12-25', 'tomorrow', '2026-12-25T23:59:00+01:00', 'in 1 day'])(
    '%s has no clock time',
    async due => {
      const { todo } = await add({ title: 'Tax form', due });
      expect(todo).toMatchObject({
        due: '2026-12-25T23:59:00+01:00',
        due_has_time: false,
        due_day: '2026-12-25',
        due_time: null,
      });
      expect(openTasksText([openTaskOf(todo)], opts.zone, now)).toContain(
        '- Tax form · due Fri 25 Dec 2026 [task_id:'
      );
    }
  );

  it.each([
    ['tomorrow 9am', '2026-12-25T09:00:00+01:00'],
    ['2026-07-01T09:00', '2026-07-01T09:00:00+02:00'],
    ['in 2 hours', '2026-12-24T13:00:00+01:00'],
  ])('%s has one', async (due, stored) => {
    expect((await add({ title: 'Call', due })).todo).toMatchObject({
      due: stored,
      due_has_time: true,
    });
  });

  it('is late only once the day is over', async () => {
    expect((await add({ title: 'x', due: '2026-12-24' })).todo.overdue).toBe(false);
    expect((await add({ title: 'x', due: '2026-12-23' })).todo.overdue).toBe(true);
    expect((await add({ title: 'x', due: '2026-12-24T10:30' })).todo.overdue).toBe(true);
  });

  it('is never guessed: words that cannot be read are refused', async () => {
    expect(await addTodo(db.client, 'ana', { title: 'x', due: 'sometime' }, opts)).toEqual({
      ok: false,
      code: 'unreadable',
      error: 'I could not read the day and time from "sometime".',
    });
    expect(db.table('tasks')).toHaveLength(0);
  });

  it('is kept by the Cat without a date, which says so', async () => {
    const out = await createTask(db.client, 'ana', { title: 'x', due_date: 'sometime' }, opts);
    expect(out.data).toMatchObject({ title: 'x', due: null });
  });
});

describe('changing a to-do', () => {
  it('changes every field at once, and the undo puts every one back', async () => {
    const { todo } = await add({ title: 'Call', notes: 'old', due: '2026-12-25' });
    const changed = ok(
      await change(todo.id, {
        title: 'Call Marta',
        notes: null,
        due: '2026-12-28T10:00',
        priority: 'high',
        reminder: true,
        repeats: 'every Monday',
      })
    );
    expect(changed.todo).toMatchObject({
      title: 'Call Marta',
      notes: null,
      due: '2026-12-28T10:00:00+01:00',
      priority: 'high',
      reminder: true,
      repeats: { rule: 'FREQ=WEEKLY;BYDAY=MO', words: 'every Monday' },
    });
    const back = await undo(changed);
    const { updated_at: _a, ...was } = todo;
    const { updated_at: _b, ...is } = back.todo;
    expect(is).toEqual(was);
  });

  it('“at 10” is ten on the day it already has', async () => {
    const { todo } = await add({ title: 'Call', due: '2026-12-28' });
    expect(ok(await change(todo.id, { due: 'at 10' })).todo.due).toBe('2026-12-28T10:00:00+01:00');
  });

  it('a reminder given a day rings at nine, and one that could not ring is refused', async () => {
    const { todo } = await add({ title: 'Call', due: '2026-12-28' });
    const rings = ok(await change(todo.id, { reminder: true }));
    expect(rings.todo).toMatchObject({ due: '2026-12-28T09:00:00+01:00', due_has_time: true });
    expect((await undo(rings)).todo).toMatchObject({ reminder: false, due_has_time: false });

    const undated = (await add({ title: 'x' })).todo;
    expect(await change(undated.id, { reminder: true })).toMatchObject({ code: 'invalid' });
    const past = (await add({ title: 'x', due: '2026-12-24' })).todo;
    expect(await change(past.id, { reminder: true })).toMatchObject({
      code: 'invalid',
      error: 'That time has already passed, so nothing would ring. Say a later one.',
    });
  });

  it('without a date it neither rings nor repeats, and the undo brings all three back', async () => {
    const { todo } = await add({ title: 'x', due: 'every Monday at 9', reminder: true });
    const cleared = ok(await change(todo.id, { due: null }));
    expect(cleared.todo).toMatchObject({ due: null, reminder: false, repeats: null });
    expect((await undo(cleared)).todo).toMatchObject({
      due: '2026-12-28T09:00:00+01:00',
      reminder: true,
      repeats: { words: 'every Monday' },
    });
  });

  it('refuses honestly', async () => {
    const { todo } = await add({ title: 'x' });
    expect(await change(todo.id, { title: ' ' })).toMatchObject({ code: 'invalid' });
    expect(await change(todo.id, { due: 'sometime' })).toMatchObject({ code: 'unreadable' });
    expect(await change(todo.id, { repeats: 'sometimes' })).toMatchObject({ code: 'unreadable' });
    expect(await change(todo.id, { priority: 'very' })).toMatchObject({ code: 'unreadable' });
    expect(await change(todo.id, {})).toMatchObject({ code: 'invalid' });
    expect(await change('nope', { title: 'y' })).toMatchObject({ code: 'not_found' });
    expect(await change(todo.id, { title: 'y' }, 'stranger')).toMatchObject({ code: 'not_found' });
  });
});

describe('done, and deleted', () => {
  it('ticks off, is no error twice, and comes back', async () => {
    const { todo } = await add({ title: 'Invoice', due: '2026-12-24' });
    const done = ok(await change(todo.id, { done: true }));
    expect(done).toMatchObject({
      already: false,
      todo: { done: true },
      undo: { do: 'todo.change', arguments: { id: todo.id, done: false } },
    });
    expect(ok(await change(todo.id, { done: true })).already).toBe(true);
    expect(db.table('task_completions')).toHaveLength(1);
    expect((await undo(done)).todo).toMatchObject({ done: false, done_at: null });
    expect(db.table('task_completions')).toHaveLength(0);
    expect(ok(await change(todo.id, { done: false })).already).toBe(true);
  });

  it('is deleted, is no error twice, cannot be changed meanwhile, and comes back', async () => {
    const { todo } = await add({ title: 'Invoice' });
    const gone = await removeTodo(db.client, 'ana', todo.id, opts);
    expect(ok(gone).todo.removed).toBe(true);
    expect((await readTodos(db.client, 'ana', opts))?.todos).toEqual([]);
    expect(await change(todo.id, { title: 'y' })).toMatchObject({ code: 'conflict' });
    expect((await undo(gone)).todo.removed).toBe(false);
    expect((await readTodos(db.client, 'ana', opts))?.total).toBe(1);
  });

  it('the undo of adding one removes it', async () => {
    const made = await add({ title: 'x' });
    expect(made.undo).toEqual({ do: 'todo.remove', arguments: { id: made.todo.id } });
  });
});

describe('one that repeats', () => {
  it('starts on the first such day when none is named', async () => {
    expect((await add({ title: 'Bins', repeats: 'every Monday' })).todo).toMatchObject({
      due_day: '2026-12-28',
      due_time: null,
    });
  });

  it('moves to its next date in the person’s clock, and says so', async () => {
    const { todo } = await add({ title: 'Bins', due: 'every Monday at 9' });
    const out = await completeTask(db.client, 'ana', { task_id: todo.id }, opts);
    expect((out.data as { displayMessage: string }).displayMessage).toBe(
      '✅ Marked "Bins" as completed. It comes back on Mon 4 Jan 2027, 09:00'
    );
    // A second tap is the same tick.
    await completeTask(db.client, 'ana', { task_id: todo.id }, opts);
    expect(db.table('tasks')[0]).toMatchObject({
      is_completed: false,
      due_date: '2027-01-04T08:00:00.000Z',
    });
    const back = ok(await change(todo.id, { done: false }));
    expect(back.todo).toMatchObject({ done: false, due: '2026-12-28T09:00:00+01:00' });
  });

  it('keeps nine o’clock across summer time', async () => {
    const { todo } = await add({
      title: 'Rent',
      due: '2027-02-28T09:00',
      repeats: 'every month',
    });
    const later = { ...opts, now: new Date('2027-02-28T10:00:00Z') };
    const next = ok(await changeTodo(db.client, 'ana', todo.id, { done: true }, later));
    expect(next.todo.due).toBe('2027-03-28T09:00:00+02:00');
  });

  it('ticked off late comes back once, not once for each week missed', async () => {
    const { todo } = await add({ title: 'Bins', due: '2026-12-07', repeats: 'every Monday' });
    expect(ok(await change(todo.id, { done: true })).todo.due_day).toBe('2026-12-28');
  });

  it('an old screen cannot tick off next week’s', async () => {
    const { todo } = await add({ title: 'Bins', repeats: 'every Monday' });
    const tick = { tick: { dueDay: '2026-12-28' } };
    ok(await change(todo.id, { done: true }, 'ana', tick));
    const again = ok(await change(todo.id, { done: true }, 'ana', tick));
    expect(again).toMatchObject({ already: true, todo: { due_day: '2027-01-04' } });
  });

  it('put off by a day goes back to its weekday; a monthly one follows', async () => {
    const weekly = (await add({ title: 'Bins', repeats: 'every Monday' })).todo;
    const moved = ok(await change(weekly.id, { due: '2026-12-29' })).todo;
    expect(moved.repeats?.words).toBe('every Monday');
    const monthly = (await add({ title: 'Rent', due: '2026-12-28', repeats: 'month' })).todo;
    const end = ok(await change(monthly.id, { due: '2026-12-31' })).todo;
    expect(end.repeats?.rule).toBe('FREQ=MONTHLY;BYMONTHDAY=-1');
  });
});

describe('a to-do somebody asked of me', () => {
  it('is on my list with who asked, until I say it is not for me', async () => {
    const { todo } = await add({ title: 'Water the plants' });
    askBen(todo.id);
    const list = async () => (await readTodos(db.client, 'ben', opts))?.todos ?? [];
    expect((await list())[0]).toMatchObject({
      editable: false,
      text_from: 'others',
      asked_by: { id: 'ana', name: 'Ana', message: 'Can you?', accepted: false },
    });
    expect(await answerAsk(db.client, 'ben', todo.id, 'accept')).toMatchObject({ ok: true });
    expect((await list())[0].asked_by?.accepted).toBe(true);
    expect(await answerAsk(db.client, 'ben', todo.id, 'decline')).toMatchObject({ ok: true });
    expect(await list()).toEqual([]);
    expect(await answerAsk(db.client, 'ben', todo.id, 'decline')).toMatchObject({ already: true });
    expect(db.table('notifications').map(n => [n.user_id, n.message])).toEqual([
      ['ana', 'Ben will do "Water the plants"'],
      ['ana', 'Ben cannot do "Water the plants"'],
    ]);
    expect(await answerAsk(db.client, 'eve', todo.id, 'accept')).toMatchObject({
      code: 'not_found',
    });
  });

  it('can be ticked off and reopened by me, and not changed or deleted', async () => {
    const { todo } = await add({ title: 'Water the plants' });
    askBen(todo.id);
    for (const fields of [{ title: 'y' }, { due: 'tomorrow' }, { removed: true }]) {
      expect(await change(todo.id, fields, 'ben')).toMatchObject({ code: 'not_yours' });
    }
    expect(db.table('tasks')[0].title).toBe('Water the plants');
    const done = await change(todo.id, { done: true }, 'ben');
    expect(ok(done).todo.done).toBe(true);
    expect(db.table('notifications')[0]).toMatchObject({
      user_id: 'ana',
      message: 'Ben completed "Water the plants"',
    });
    expect((await undo(done, 'ben')).todo.asked_by?.name).toBe('Ana');
    expect(db.table('task_requests')[0].status).toBe('pending');
  });
});

describe('whose words, and who wrote it', () => {
  it('a program outside counts as a bot, and its words stay that', async () => {
    const { todo } = await add({ title: 'x' }, { madeBy: 'virgil' });
    expect(todo).toMatchObject({ made_by: 'virgil', text_from: 'bot' });
    expect(ok(await change(todo.id, { title: 'mine' })).todo.text_from).toBe('bot');
    const mine = (await add({ title: 'x' })).todo;
    expect(mine.text_from).toBe('me');
    const edited = await change(mine.id, { notes: 'z' }, 'ana', { madeBy: 'cat' });
    expect(ok(edited).todo.text_from).toBe('cat');
    expect(
      ok(await change(mine.id, { priority: 'low' }, 'ana', { madeBy: 'virgil' })).todo
    ).toMatchObject({ text_from: 'cat' });
  });

  it('a row from before this was kept is not claimed to be the person’s own', async () => {
    db.table('tasks').push({
      id: 'old',
      created_by: 'ana',
      title: 'x',
      is_completed: false,
      is_archived: false,
    });
    expect((await change('old', { done: true })) as object).toMatchObject({
      todo: { text_from: 'others', made_by: null },
    });
  });
});

describe('a long list', () => {
  it('has no silent end: it counts what is left out, and hands it over', async () => {
    for (let i = 1; i <= 37; i++) {
      await add({ title: `n${i}`, due: `2027-01-${String((i % 28) + 1).padStart(2, '0')}` });
    }
    const first = await readTodos(db.client, 'ana', { ...opts, limit: 25 });
    expect(first).toMatchObject({ total: 37, more: 12 });
    const rest = await readTodos(db.client, 'ana', { ...opts, limit: 25, offset: 25 });
    expect(rest).toMatchObject({ total: 37, more: 0 });
    const all = [...(first?.todos ?? []), ...(rest?.todos ?? [])].map(t => t.id);
    expect(new Set(all).size).toBe(37);
    const words = openTasksText((first?.todos ?? []).map(openTaskOf), opts.zone, now, {
      total: 37,
    });
    expect(words).toMatch(/^37 open on your to-do list:/);
    expect(words).toContain('And 12 more: read page 2 to see them.');
  });

  it('shows what is done, the latest first, and nobody else’s', async () => {
    const a = (await add({ title: 'a' })).todo;
    const b = (await add({ title: 'b' })).todo;
    db.table('tasks').push({
      id: 'z',
      created_by: 'eve',
      title: 'z',
      is_completed: true,
      is_archived: false,
    });
    await change(a.id, { done: true });
    await change(b.id, { done: true });
    const done = await readTodos(db.client, 'ana', { ...opts, state: 'done' });
    expect(done?.todos.map(t => t.title)).toEqual(['b', 'a']);
  });
});
