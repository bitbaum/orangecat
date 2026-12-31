/**
 * The to-dos, the calendar, the bots and the approvals, as a program outside
 * uses them. The database here is the one the pages' tests use: rows are really
 * filtered, so a tool that forgets whose rows it wants hands over somebody
 * else's and the test fails.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const held = vi.hoisted(() => ({
  db: null as unknown as { client: unknown },
  after: [] as Array<() => unknown>,
  ran: [] as string[],
  person: true,
  /** The person's yes on the page lands a moment before this no. */
  yesFirst: false,
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => held.db.client,
  getAdminClient: () => held.db.client,
}));
vi.mock('next/server', async original => ({
  ...(await original<typeof import('next/server')>()),
  after: (work: () => unknown) => void held.after.push(work),
}));
vi.mock('@/services/ai/sendMessage', () => ({ sendAiMessage: vi.fn() }));
vi.mock('@/services/google/connection', () => ({ getGoogleConnection: async () => null }));
vi.mock('@/services/planner/feeds', () => ({
  readLinkedCalendars: async () => ({
    items: [],
    notes: ['Your Work calendar could not be read.'],
  }),
}));
vi.mock('@/services/planner/commitments', () => ({ readCommitments: async () => [] }));
vi.mock('@/services/planner/delegate', () => ({ advanceBot: vi.fn(async () => 1) }));
vi.mock('@/services/companions/hands-server', () => ({
  handsFor: async () => ({
    allowed: [
      { action: { id: 'tasks_read', name: 'Read To-do List' }, auto: true },
      { action: { id: 'create_event', name: 'Create Event' }, auto: false },
    ],
  }),
}));
vi.mock('@/domain/actors', () => ({ getUserActorId: async () => 'actor-1' }));
vi.mock('@/services/auth/clientAsPerson', () => ({
  clientAsPerson: async () =>
    held.person ? { client: held.db.client, end: async () => undefined } : null,
}));
// The actions themselves have their own tests. This one runs whatever is asked, and counts.
vi.mock('@/services/cat/action-executor', () => ({
  createActionExecutor: () => ({
    confirmPendingAction: async (_user: string, _actor: string, id: string) => {
      const card = db.table('cat_pending_actions').find(c => c.id === id);
      if (card?.status !== 'pending') {
        return { success: false, actionId: '', status: 'failed', error: 'already' };
      }
      card.status = 'confirmed';
      held.ran.push(id);
      return {
        success: true,
        actionId: 'create_event',
        status: 'completed',
        claimed: true,
        data: { displayMessage: '📅 Event "Winter concert" created (live)', url: '/events/e1' },
      };
    },
    rejectPendingAction: async (_user: string, id: string) => {
      const card = db.table('cat_pending_actions').find(c => c.id === id);
      if (held.yesFirst) {
        Object.assign(card ?? {}, { status: 'confirmed' });
      }
      if (card?.status !== 'pending') {
        return false;
      }
      card.status = 'rejected';
      return true;
    },
  }),
}));

import type { McpCaller } from '@/services/mcp/auth';
import { PLANNER_TOOLS } from '@/services/mcp/planner';
import { createPlannerDb } from '../../../test-utils/plannerDb';

const NOW = new Date('2026-12-24T08:00:00.000Z');
const LATER = '2026-12-25T08:00:00.000Z';
const uuid = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const [TODO, THEIR_TODO, ENTRY, THEIR_ENTRY, BOT, THEIR_BOT, CARD, THEIR_CARD, OLD_CARD] =
  Array.from({ length: 9 }, (_, i) => uuid(i + 1));

const caller: McpCaller = {
  userId: 'u1',
  actorId: 'actor-1',
  scopes: [
    'planner.read',
    'planner.write',
    'bots.read',
    'bots.run',
    'approvals.read',
    'approvals.decide',
  ],
  source: 'oidc',
  clientId: 'panel',
  bearer: 't',
};

const todoRow = (id: string, by: string, title: string) => ({
  id,
  created_by: by,
  title,
  description: null,
  due_date: '2026-12-24T14:00:00.000Z',
  due_has_time: true,
  is_reminder: false,
  reminded_at: null,
  is_completed: false,
  completed_at: null,
  completed_by: null,
  is_archived: false,
  priority: 'normal',
  repeat_rule: null,
  made_by: 'me',
  words_from: 'me',
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
});
const entryRow = (id: string, by: string, title: string) => ({
  id,
  user_id: by,
  title,
  starts_at: '2026-12-24T08:00:00.000Z',
  ends_at: '2026-12-24T08:45:00.000Z',
  all_day: false,
  location: 'Bahnhofstrasse 12',
  notes: null,
  made_by: 'me',
  repeat_rule: null,
  zone: 'Europe/Zurich',
  words_from: 'me',
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
});
const cardRow = (id: string, by: string, more: Record<string, unknown> = {}) => ({
  id,
  user_id: by,
  action_id: 'create_event',
  parameters: { title: 'Winter concert', publish: true },
  description: 'Create event "Winter concert"',
  status: 'pending',
  conversation_id: null,
  expires_at: LATER,
  created_at: NOW.toISOString(),
  ...more,
});

let db: ReturnType<typeof createPlannerDb>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  db = createPlannerDb({
    tasks: [
      todoRow(TODO, 'u1', 'Send the invoice'),
      todoRow(THEIR_TODO, 'u2', 'A secret of theirs'),
    ],
    calendar_entries: [
      entryRow(ENTRY, 'u1', 'Dentist'),
      entryRow(THEIR_ENTRY, 'u2', 'A secret of theirs'),
    ],
    ai_assistants: [
      { id: BOT, user_id: 'u1', title: 'Scout', description: 'Finds places.', status: 'active' },
      { id: THEIR_BOT, user_id: 'u2', title: 'A secret of theirs', status: 'active' },
    ],
    cat_pending_actions: [
      cardRow(CARD, 'u1'),
      cardRow(THEIR_CARD, 'u2', { description: 'A secret of theirs' }),
      cardRow(OLD_CARD, 'u1', { expires_at: '2026-12-23T08:00:00.000Z' }),
    ],
  });
  Object.assign(held, { db, after: [], ran: [], person: true, yesFirst: false });
});

interface Undo {
  tool: string;
  arguments: Record<string, unknown>;
}

/** Calls a tool the way the server does: what goes in and what comes out is checked against its shapes. */
async function call(name: string, args: Record<string, unknown> = {}, who: McpCaller = caller) {
  const tool = PLANNER_TOOLS.find(t => t.name === `orangecat_${name}`);
  if (!tool) {
    throw new Error(`no tool ${name}`);
  }
  const said = z.strictObject(tool.inputSchema).parse(args) as Record<string, unknown>;
  const result = await tool.run(said, { caller: who, request: new Request('https://x.test') });
  const words = (result.content[0] as { text: string }).text;
  if (result.isError) {
    return { error: words, words, data: {} as Record<string, never> };
  }
  const data = result.structuredContent as Record<string, unknown>;
  expect(z.object(tool.outputSchema as z.ZodRawShape).parse(data)).toEqual(data);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { error: null, words, data: data as Record<string, any> };
}
const takeBack = (undo: Undo) => call(undo.tool.replace('orangecat_', ''), undo.arguments);

/** Everything a row says, but for the time it was touched. */
const without = (row: Record<string, unknown> | undefined, ...keys: string[]) =>
  Object.fromEntries(
    Object.entries(row ?? {}).filter(([k]) => !['updated_at', 'created_at', ...keys].includes(k))
  );
const task = (id: string) => db.table('tasks').find(t => t.id === id);
const entry = (id: string) => db.table('calendar_entries').find(e => e.id === id);

describe('somebody else’s things', () => {
  it.each([
    ['update_todo', { id: THEIR_TODO, title: 'Mine now' }],
    ['update_todo', { id: THEIR_TODO, bot_id: null }],
    ['remove_todo', { id: THEIR_TODO }],
    ['update_calendar_entry', { id: THEIR_ENTRY, title: 'Mine now' }],
    ['remove_calendar_entry', { id: THEIR_ENTRY }],
    ['give_to_bot', { bot_id: BOT, todo_id: THEIR_TODO }],
    ['give_to_bot', { bot_id: THEIR_BOT, todo_id: TODO }],
    ['give_to_bot', { bot_id: THEIR_BOT, title: 'New' }],
    ['job', { id: THEIR_TODO }],
    ['decide', { id: THEIR_CARD, decision: 'yes' }],
    ['decide', { id: THEIR_CARD, decision: 'no' }],
  ])('%s says it is not there, and changes nothing', async (name, args) => {
    const before = structuredClone(db.tables);
    const { error } = await call(name, args);
    expect(error).toMatch(/not on your list|No such entry|not one of yours|Nothing with that id/);
    expect(error).not.toContain('secret');
    expect(db.tables).toEqual({ ...before, ...pick(db.tables, before) });
    expect(held.ran).toEqual([]);
  });

  /** Tables that only came to be by being asked for are empty, and that is no change. */
  function pick(after: Record<string, unknown[]>, before: Record<string, unknown[]>) {
    return Object.fromEntries(Object.entries(after).filter(([k, v]) => !before[k] && !v.length));
  }

  it.each([
    ['agenda', {}],
    ['todos', {}],
    ['bots', {}],
    ['waiting', {}],
  ])('%s shows none of it', async (name, args) => {
    const { data } = await call(name, args);
    expect(JSON.stringify(data)).not.toContain('secret');
    expect(JSON.stringify(data).length).toBeGreaterThan(100);
  });
});

describe('the agenda', () => {
  it('is today, in the person’s zone, with what could not be read', async () => {
    const { data } = await call('agenda');
    expect(data).toMatchObject({
      changed: true,
      ask_again_after: 300,
      zone: 'Europe/Zurich',
      from: '2026-12-24T00:00:00+01:00',
      to: '2026-12-25T00:00:00+01:00',
      as_of: '2026-12-24T09:00:00+01:00',
      notes: ['Your Work calendar could not be read.'],
    });
    expect(data.events).toMatchObject([
      { id: ENTRY, start: '2026-12-24T09:00:00+01:00', editable: true },
    ]);
    // The to-do that is due is in one list, not in both.
    expect(data.todos).toMatchObject([{ id: TODO, due: '2026-12-24T15:00:00+01:00' }]);
    // The page that opens this very to-do.
    expect(data.todos[0].url).toMatch(new RegExp(`/dashboard/tasks\\?open=${TODO}$`));
    expect(data.waiting).toMatchObject([
      { id: CARD, asked_by: { kind: 'cat' }, reaches_others: true, text_from: 'cat' },
    ]);
  });

  it('answers "not changed" to its own marker, until something changes', async () => {
    const first = (await call('agenda')).data;
    const again = (await call('agenda', { if_marker: first.marker })).data;
    expect(again).toEqual({
      changed: false,
      marker: first.marker,
      as_of: '2026-12-24T09:00:00+01:00',
      ask_again_after: 300,
    });
    const markers = [first.marker];
    const changes: Array<() => unknown> = [
      () => call('update_todo', { id: TODO, title: 'Send both invoices' }),
      () => call('add_calendar_entry', { title: 'Lunch', start: '2026-12-24T12:00' }),
      () => call('remove_calendar_entry', { id: ENTRY }),
      () => call('decide', { id: CARD, decision: 'no' }),
      () => vi.setSystemTime(new Date('2026-12-24T14:10:00.000Z')), // now the to-do is late
    ];
    for (const change of changes) {
      await change();
      const { data } = await call('agenda', { if_marker: markers.at(-1) });
      expect(data.changed).toBe(true);
      markers.push(data.marker);
    }
    expect(new Set(markers).size).toBe(markers.length);
    // The same marker for another question is no answer to it.
    const other = await call('agenda', { if_marker: markers.at(-1), to: '2026-12-26' });
    expect(other.data.changed).toBe(true);
  });

  it('leaves out what waits when it may not be seen, and says so', async () => {
    const { data } = await call('agenda', {}, { ...caller, scopes: ['planner.read'] });
    expect(data.waiting).toEqual([]);
    expect(data.notes.join(' ')).toContain('may not see it');
  });

  it.each([
    [{ from: 'some day soonish' }, 'could not read'],
    [{ from: '2026-12-24', to: '2026-12-23' }, 'cannot end before'],
    [{ from: '2026-12-24', to: '2027-06-01' }, '45 days'],
  ])('refuses a span it cannot give: %j', async (args, why) => {
    expect((await call('agenda', args)).error).toContain(why);
  });
});

describe('every change can be taken back', () => {
  it('adding a to-do, in the person’s own words', async () => {
    const { data } = await call('add_todo', { title: 'Call Ana', due: 'tomorrow 9' });
    expect(data.todo).toMatchObject({ due: '2026-12-25T09:00:00+01:00', text_from: 'bot' });
    expect(task(data.todo.id)?.made_by).toBe('panel');
    await takeBack(data.undo);
    expect(task(data.todo.id)?.is_archived).toBe(true);
  });

  it.each([
    { title: 'Another', notes: 'With this' },
    { due: '2026-12-30' },
    { due: null },
    { priority: 'urgent', reminder: true },
    { repeats: 'every week' },
    { done: true },
    { removed: true },
  ])('changing a to-do: %j', async change => {
    const before = without(task(TODO), 'words_from');
    const { data } = await call('update_todo', { id: TODO, ...change });
    expect(without(task(TODO), 'words_from')).not.toEqual(before);
    await takeBack(data.undo);
    expect(without(task(TODO), 'words_from')).toEqual(before);
  });

  it('removing a to-do; removing it again changes nothing', async () => {
    const { data } = await call('remove_todo', { id: TODO });
    expect(data.removed).toEqual({ id: TODO, title: 'Send the invoice' });
    expect((await call('remove_todo', { id: TODO })).data.undo).toBeNull();
    await takeBack(data.undo);
    expect(task(TODO)?.is_archived).toBe(false);
  });

  it('adding an entry; the same one again is not a second one', async () => {
    const lunch = { title: 'Lunch', start: '2026-12-24T12:00', minutes: 60 };
    const { data } = await call('add_calendar_entry', lunch);
    expect(data.entry).toMatchObject({ end: '2026-12-24T13:00:00+01:00', text_from: 'bot' });
    // The rows here are stamped by the test database's own clock.
    expect((await call('add_calendar_entry', lunch)).data).toMatchObject({
      already_there: true,
      undo: null,
    });
    await takeBack(data.undo);
    expect(entry(data.entry.id)).toBeUndefined();
  });

  it.each([
    { start: '2026-12-24T10:00' },
    { title: 'Doctor', where: null, notes: 'Bring the card' },
    { all_day: true },
    { start: '2026-12-28', zone: 'America/New_York' },
    { repeats: 'every Thursday' },
  ])('changing an entry: %j', async change => {
    const before = without(entry(ENTRY), 'words_from');
    const { data } = await call('update_calendar_entry', { id: ENTRY, ...change });
    expect(without(entry(ENTRY), 'words_from')).not.toEqual(before);
    await takeBack(data.undo);
    expect(without(entry(ENTRY), 'words_from')).toEqual(before);
  });

  it('removing an entry: it comes back as the program’s, with everything it had', async () => {
    const before = without(entry(ENTRY), 'id', 'words_from', 'made_by');
    const { data } = await call('remove_calendar_entry', { id: ENTRY });
    expect(entry(ENTRY)).toBeUndefined();
    expect(data.undo.arguments).not.toHaveProperty('made_by');
    const back = await takeBack(data.undo);
    const row = entry(back.data.entry.id);
    expect(without(row, 'id', 'words_from', 'made_by')).toEqual(before);
    // A program cannot write as the person, not even something that was theirs.
    expect(row).toMatchObject({ made_by: 'panel', words_from: 'bot' });
  });
});

describe('words that cannot be trusted or read', () => {
  it('are never made more trusted than the program that sends them', async () => {
    const mine = await call('add_todo', { title: 'A', text_from: 'me' });
    expect(mine.data.todo.text_from).toBe('bot');
    const theirs = await call('add_todo', { title: 'B', text_from: 'others' });
    expect(theirs.data.todo.text_from).toBe('others');
  });

  it('are an error, never a guess', async () => {
    const count = db.table('tasks').length;
    const { error } = await call('add_todo', { title: 'A', due: 'sometime' });
    expect(error).toBe('I could not read the day and time from "sometime".');
    expect(db.table('tasks')).toHaveLength(count);
  });

  it('say where something that lives elsewhere is changed', async () => {
    const { error } = await call('update_calendar_entry', { id: 'g_4k2jv7r0q8', title: 'X' });
    expect(error).toContain('Google Calendar');
  });
});

describe('a bot', () => {
  it('is listed with what it does alone and what it asks first', async () => {
    const { data } = await call('bots');
    expect(data.bots).toMatchObject([
      {
        id: BOT,
        name: 'Scout',
        does_alone: ['Read your to-do list'],
        asks_first: ['Make an event'],
        working_on: [],
      },
    ]);
  });

  it('gets the work at once, and it is told of only after the answer', async () => {
    const { data } = await call('give_to_bot', { bot_id: BOT, todo_id: TODO });
    expect(data.job).toMatchObject({
      id: TODO,
      bot: { id: BOT, name: 'Scout' },
      state: 'working',
      result: null,
    });
    expect(held.after).toHaveLength(1);
    expect((await call('job', { id: TODO })).data.job.state).toBe('working');
    expect((await call('bots')).data.bots[0].working_on).toMatchObject([{ id: TODO }]);
    expect((await call('give_to_bot', { bot_id: BOT, todo_id: TODO })).error).toContain(
      'already working'
    );

    const back = await takeBack(data.undo);
    expect(back.data.todo.with_bot).toBeNull();
    expect((await call('job', { id: TODO })).error).toBe('No bot has that to-do.');
    // And the way back of that is to hand it over again.
    expect((await takeBack(back.data.undo)).data.job.state).toBe('working');
  });

  it('can be given something new, and says what it reported without its marks', async () => {
    const { data } = await call('give_to_bot', { bot_id: BOT, title: 'Find three venues' });
    Object.assign(task(data.job.id) ?? {}, {
      delegate_state: 'reported',
      delegate_note: 'Three places fit. [task: finished]',
      delegate_turn_at: null,
      delegate_ended_at: '2026-12-24T08:03:40.000Z',
    });
    expect((await call('job', { id: data.job.id })).data.job).toMatchObject({
      state: 'reported',
      finished_at: '2026-12-24T09:03:40+01:00',
      result: { text: 'Three places fit.', text_from: 'bot' },
    });
  });

  it('is told of one thing at a time', async () => {
    expect((await call('give_to_bot', { bot_id: BOT })).error).toContain('One of the two');
    const both = { bot_id: BOT, todo_id: TODO, title: 'New' };
    expect((await call('give_to_bot', both)).error).toContain('One of the two');
    expect((await call('update_todo', { id: TODO, bot_id: null, done: true })).error).toContain(
      'two calls'
    );
  });
});

describe('a yes', () => {
  it('runs once; asked again it says what the first one did', async () => {
    const first = await call('decide', { id: CARD, decision: 'yes' });
    expect(first.data).toMatchObject({
      decision: 'yes',
      outcome: { ok: true, sentence: 'Event "Winter concert" created (live)', text_from: 'cat' },
      undo: null,
    });
    expect(first.data.outcome.url).toMatch(/^https?:\/\/.+\/events\/e1$/);
    // The other answer comes too late to count.
    for (const decision of ['yes', 'no']) {
      const again = await call('decide', { id: CARD, decision });
      expect(again.data).toEqual(first.data);
      expect(again.words).toContain('already');
    }
    expect(held.ran).toEqual([CARD]);
  });

  it('does nothing when it was asked too long ago', async () => {
    const { error } = await call('decide', { id: OLD_CARD, decision: 'yes' });
    expect(error).toContain('too long ago');
    expect(held.ran).toEqual([]);
  });

  it('does nothing when it cannot be done with the person’s own rights', async () => {
    held.person = false;
    const { error } = await call('decide', { id: CARD, decision: 'yes' });
    expect(error).toContain('Nothing was done. Answer it on the page');
    expect(held.ran).toEqual([]);
    expect(db.table('cat_pending_actions').find(c => c.id === CARD)?.status).toBe('pending');
  });

  it('never runs an action with the server’s rights, whatever the question turns into', async () => {
    // Read as a list for a bot, then the person's own row says something else.
    held.person = false;
    const { answerYes } = await import('@/services/cat/answer-waiting');
    const who = { supabase: null, admin: db.client, userId: 'u1' };
    const { result } = await answerYes(who, 'actor-1', CARD);
    expect(result).toMatchObject({ success: false, claimed: false });
    expect(held.ran).toEqual([]);
    expect(db.table('cat_pending_actions').find(c => c.id === CARD)?.status).toBe('pending');
  });

  it('that came first is not written over by a no', async () => {
    held.yesFirst = true;
    await call('decide', { id: CARD, decision: 'no' });
    const card = db.table('cat_pending_actions').find(c => c.id === CARD);
    expect(card?.status).toBe('confirmed');
    expect(card?.outcome).toBeUndefined();
    expect(JSON.stringify(db.tables)).not.toContain('You said no');
  });

  it.each(['send_payment', 'fund_project'])(
    'that pays (%s) is not taken from an app: the person gives it on the page',
    async action => {
      const card = db.table('cat_pending_actions').find(c => c.id === CARD);
      Object.assign(card ?? {}, { action_id: action });

      const { error } = await call('decide', { id: CARD, decision: 'yes' });

      expect(error).toContain('the yes is theirs to give on the page');
      expect(held.ran).toEqual([]);
      expect(card?.status).toBe('pending');
      // A no is still taken from here.
      expect((await call('decide', { id: CARD, decision: 'no' })).data.decision).toBe('no');
      expect(held.ran).toEqual([]);
    }
  );

  it('is not what a no is: nothing runs, and a later yes does not either', async () => {
    const no = await call('decide', { id: CARD, decision: 'no', reason: 'Too early' });
    expect(no.data).toMatchObject({ decision: 'no', undo: null });
    expect((await call('decide', { id: CARD, decision: 'yes' })).data.decision).toBe('no');
    expect(held.ran).toEqual([]);
  });

  it('is described by us, not by who asks', async () => {
    const { data } = await call('waiting');
    expect(data.waiting).toMatchObject([
      {
        id: CARD,
        yes_does: 'Makes the event "Winter concert" and puts it on your page. Anyone can see it.',
        reaches_others: true,
        for_todo: null,
      },
    ]);
  });
});
