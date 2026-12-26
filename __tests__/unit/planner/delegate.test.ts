import { describe, expect, it, vi } from 'vitest';
import {
  DELEGATE_ALLOWANCE_USED,
  advanceBot,
  delegatePrompt,
  turnPrompt,
} from '@/services/planner/delegate';
import {
  DELEGATE_NOTE_MAX,
  delegateNote,
  startDelegation,
  type HandOverTask,
} from '@/services/planner/hand-over';
import { answerHandOvers, runEnded } from '@/services/planner/hand-over-answers';
import { sweepHandOvers } from '@/services/planner/hand-over-sweep';
import { botsWithWork } from '@/services/planner/hand-over-loki';
import { NEWS_BY_OTHERS_NOTE, TASK_BY_OTHERS_NOTE } from '@/services/planner/others-words';
import {
  HAND_OVER_STOPPED,
  HAND_OVER_TURNS,
  HAND_OVER_UNANSWERED,
} from '@/services/planner/hand-over-shape';
import { GO_ON, shownToPerson } from '@/services/planner/hand-over-words';
import { stopHandOver } from '@/services/planner/stop-hand-over';
import { delegateOf, taskListPage } from '@/services/planner/tasks';
import { createPlannerDb } from '../../../test-utils/plannerDb';

const NOW = new Date('2026-12-24T10:00:00.000Z');
const clock = () => NOW;
const task = (id: string, more: Record<string, unknown> = {}) => ({
  id,
  created_by: 'u1',
  title: `Task ${id}`,
  description: null,
  due_date: null,
  is_completed: false,
  is_archived: false,
  words_from: 'me',
  delegate_turns: 0,
  updated_at: '2026-12-24T09:00:00.000Z',
  ...more,
});
const withBot = (tasks: Array<Record<string, unknown>>) =>
  createPlannerDb({
    tasks,
    ai_assistants: [
      { id: 'b1', user_id: 'u1', title: 'Clerk' },
      { id: 'b2', user_id: 'someone', title: 'Not yours' },
    ],
    ai_conversations: [
      { id: 'c1', assistant_id: 'b1', user_id: 'u1', status: 'active', last_message_at: 'x' },
    ],
  });

/** A bot that answers each turn with the next of these. */
function bot(...turns: Array<Record<string, unknown> | string>) {
  const asked: string[] = [];
  const send = vi.fn(async (...args: unknown[]) => {
    asked.push(String(args[4]));
    const turn = turns.shift() ?? 'Nothing more. [task: finished]';
    return typeof turn === 'string' ? { assistantMessage: { content: turn } } : turn;
  });
  return { send: send as never, asked, spy: send };
}
const card = (id: string) => ({
  assistantMessage: { content: 'May I send it?' },
  pendingAction: {
    id,
    description: 'Send this task to the agents on shop in Loki',
    expiresAt: '2026-12-25T10:00:00.000Z',
  },
});
const notices = (db: ReturnType<typeof createPlannerDb>) => db.table('notifications');

describe('what the bot is told', () => {
  it('is asked to do it, to say what is left, and how to end', () => {
    const prompt = delegatePrompt({
      id: 't1',
      title: 'Renew the domain',
      description: 'orangecat.ch, at the registrar',
      due_date: '2026-11-20T22:59:00.000Z',
      words_from: 'me',
    });
    expect(prompt).toContain('"Renew the domain"');
    expect(prompt).toContain('Details: orangecat.ch, at the registrar');
    expect(prompt).toContain('It is due 2026-11-20.');
    expect(prompt).toContain('what is left for me to do');
    expect(prompt).toContain('[task: finished]');
    expect(prompt.endsWith('[task_id: t1]')).toBe(true);
    expect(prompt).not.toContain(TASK_BY_OTHERS_NOTE);
    expect(
      delegatePrompt({
        id: 't2',
        title: 'Bare',
        description: null,
        due_date: null,
        words_from: 'cat',
      })
    ).not.toMatch(/Details|due/);
  });

  it('hears whose words they are when they are not the person’s, on every turn', () => {
    for (const words_from of ['others', 'bot', null]) {
      const theirs = { ...task('t1'), words_from } as unknown as HandOverTask;
      expect(delegatePrompt(theirs)).toContain(TASK_BY_OTHERS_NOTE);
      expect(turnPrompt({ ...theirs, delegate_next: 'It ran.' })).toContain(TASK_BY_OTHERS_NOTE);
    }
    // What Loki or an action answered is never the person speaking.
    const mine = { ...task('t1'), delegate_next: 'It ran.' } as unknown as HandOverTask;
    expect(turnPrompt(mine)).toContain(NEWS_BY_OTHERS_NOTE);
    expect(turnPrompt(mine)).not.toContain(TASK_BY_OTHERS_NOTE);
  });

  it('is shown to the person as what they handed over, without our instructions', () => {
    const asked = { id: 't1', title: 'Ring Ana', description: 'About the bike', due_date: null };
    expect(shownToPerson(delegatePrompt({ ...asked, words_from: 'program' }))).toBe(
      'I am handing you this task from my to-do list: "Ring Ana".\nDetails: About the bike'
    );
    expect(shownToPerson(GO_ON)).toBe('Go on with the task.');
    expect(shownToPerson('End your answer with a joke.')).toBe('End your answer with a joke.');
  });

  it('is told on its last turn to start nothing new', () => {
    const last = { ...task('t1'), delegate_next: 'It ran.', delegate_turns: HAND_OVER_TURNS };
    expect(turnPrompt(last as unknown as HandOverTask)).toContain('last turn');
    expect(
      turnPrompt({ ...last, delegate_turns: HAND_OVER_TURNS - 1 } as unknown as HandOverTask)
    ).not.toContain('last turn');
  });

  it('keeps the first lines of the report on the task', () => {
    expect(delegateNote('Done.\n\n  Renewed   for a year.')).toBe('Done. Renewed for a year.');
    const long = delegateNote('x'.repeat(2000));
    expect(long).toHaveLength(DELEGATE_NOTE_MAX);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('a hand-over', () => {
  it('is reported when the bot says it is finished, and announced once', async () => {
    const db = withBot([task('t1')]);
    expect(await startDelegation(db.client, 'u1', 't1', 'b1', NOW)).toMatchObject({ ok: true });
    const { send, spy } = bot('Renewed until 2027. [task: finished]');
    expect(await advanceBot(db.client, 'u1', 'b1', { send, clock })).toBe(1);
    expect(db.table('tasks')[0]).toMatchObject({
      delegate_state: 'reported',
      delegate_note: 'Finished. Renewed until 2027.',
      current_status: 'idle',
    });
    // The to-do travels with the turn, so work it sends to Loki can come back to it.
    expect(spy.mock.calls[0]).toEqual([
      db.client,
      'u1',
      'b1',
      'c1',
      expect.any(String),
      undefined,
      undefined,
      { taskId: 't1', stillWanted: expect.any(Function) },
    ]);
    expect(notices(db)).toHaveLength(1);
    expect(JSON.stringify(notices(db)[0])).toContain('/catbot?with=b1');
  });

  it('says so when the bot cannot go on', async () => {
    const db = withBot([task('t1')]);
    await startDelegation(db.client, 'u1', 't1', 'b1', NOW);
    await advanceBot(db.client, 'u1', 'b1', {
      send: bot('I would need the login. [task: stuck]').send,
      clock,
    });
    expect(db.table('tasks')[0].delegate_note).toBe(
      'It cannot go on by itself. I would need the login.'
    );
  });

  it('is asked once more when it does not say, then the task says that', async () => {
    const db = withBot([task('t1')]);
    await startDelegation(db.client, 'u1', 't1', 'b1', NOW);
    const { send, asked } = bot('Looked at it.', 'Still looking.');
    expect(await advanceBot(db.client, 'u1', 'b1', { send, clock })).toBe(2);
    expect(asked[1]).toBe(GO_ON);
    expect(db.table('tasks')[0].delegate_note).toBe(
      'It did not say whether it is finished. Still looking.'
    );
  });

  it('has at most five turns, however much it does in each', async () => {
    const db = withBot([task('t1')]);
    await startDelegation(db.client, 'u1', 't1', 'b1', NOW);
    const busy = { assistantMessage: { content: 'One more step.' }, steps: 2 };
    const { send } = bot(...Array.from({ length: 20 }, () => busy));
    expect(await advanceBot(db.client, 'u1', 'b1', { send, clock })).toBe(HAND_OVER_TURNS);
    expect(db.table('tasks')[0]).toMatchObject({ delegate_state: 'reported' });
    expect(db.table('tasks')[0].delegate_note).toContain('stopped after 5 turns');
  });

  it('never stays "working" when a turn fails or throws', async () => {
    for (const send of [
      async () => ({ code: 'AI_ERROR' }),
      async () => Promise.reject(new Error('down')),
    ]) {
      const db = withBot([task('t1')]);
      await startDelegation(db.client, 'u1', 't1', 'b1', NOW);
      await advanceBot(db.client, 'u1', 'b1', { send: send as never, clock });
      expect(db.table('tasks')[0].delegate_state).toBe('failed');
      expect(String(db.table('tasks')[0].delegate_note)).toMatch(/could not be run/);
    }
  });

  it('several to one bot run one after another, the oldest first', async () => {
    const db = withBot([task('t1'), task('t2'), task('t3')]);
    await startDelegation(db.client, 'u1', 't2', 'b1', NOW);
    await startDelegation(db.client, 'u1', 't1', 'b1', new Date(NOW.getTime() + 1000));
    let running = 0;
    const order: string[] = [];
    const send = vi.fn(async (...args: unknown[]) => {
      running += 1;
      expect(running).toBe(1);
      order.push((args[7] as { taskId: string }).taskId);
      await new Promise(r => setTimeout(r, 5));
      running -= 1;
      return { assistantMessage: { content: 'Done. [task: finished]' } };
    });
    // Two requests at the same moment: the second finds the bot busy.
    await Promise.all([
      advanceBot(db.client, 'u1', 'b1', { send: send as never, clock }),
      new Promise(r => setTimeout(r, 1)).then(() =>
        advanceBot(db.client, 'u1', 'b1', { send: send as never, clock })
      ),
    ]);
    expect(order).toEqual(['t2', 't1']);
  });

  it('a bot that is not theirs takes no turn, whatever the row says', async () => {
    const db = withBot([
      task('t1', { delegate_assistant_id: 'b2', delegate_state: 'working', delegated_at: 'x' }),
    ]);
    const { send, spy } = bot();
    expect(await advanceBot(db.client, 'u1', 'b2', { send, clock })).toBe(0);
    expect(spy).not.toHaveBeenCalled();
    expect(await startDelegation(db.client, 'u1', 't1', 'b2', NOW)).toMatchObject({ ok: false });
    // It does not stand in front of everybody else's for ever either.
    expect(db.table('tasks')[0].delegate_state).toBe('failed');
    expect(await botsWithWork(db.client, 10)).toEqual([]);
  });
});

describe('taking it back, or giving it to another, while the bot works', () => {
  it('stops its next step, and what it asked is not asked any more', async () => {
    const db = withBot([task('t1')]);
    db.table('cat_pending_actions').push({
      id: 'p1',
      user_id: 'u1',
      action_id: 'send_message',
      status: 'pending',
    });
    await startDelegation(db.client, 'u1', 't1', 'b1', NOW);
    const wanted: boolean[] = [];
    const send = async (...args: unknown[]) => {
      const { stillWanted } = args[7] as { stillWanted: () => Promise<boolean> };
      wanted.push(await stillWanted());
      await stopHandOver(db.client, 'u1', 't1', NOW);
      wanted.push(await stillWanted());
      return card('p1');
    };
    await advanceBot(db.client, 'u1', 'b1', { send: send as never, clock });
    expect(wanted).toEqual([true, false]);
    expect(db.table('cat_pending_actions')[0].status).toBe('rejected');
    expect(db.table('tasks')[0].delegate_state).toBeNull();
    expect(notices(db)).toHaveLength(0);
  });

  it('withdraws the question of the bot that had it before', async () => {
    const db = withBot([task('t1')]);
    db.table('ai_assistants').push({ id: 'b3', user_id: 'u1', title: 'Scout' });
    db.table('cat_pending_actions').push({ id: 'p1', user_id: 'u1', status: 'pending' });
    await startDelegation(db.client, 'u1', 't1', 'b1', NOW);
    await advanceBot(db.client, 'u1', 'b1', { send: bot(card('p1')).send, clock });
    expect(await startDelegation(db.client, 'u1', 't1', 'b3', NOW)).toMatchObject({ ok: true });
    expect(db.table('cat_pending_actions')[0].status).toBe('rejected');
    expect(db.table('tasks')[0]).toMatchObject({
      delegate_assistant_id: 'b3',
      delegate_state: 'working',
    });
  });

  it('a to-do that was removed is not handed over', async () => {
    const db = withBot([task('t1', { is_archived: true })]);
    expect(await startDelegation(db.client, 'u1', 't1', 'b1', NOW)).toEqual({
      ok: false,
      refusal: 'task_not_found',
    });
  });
});

describe('the free daily allowance is the ceiling', () => {
  it('ends the whole queue with one notice when it is used up', async () => {
    const db = withBot([task('t1'), task('t2'), task('t3')]);
    for (const [i, id] of ['t1', 't2', 't3'].entries()) {
      await startDelegation(db.client, 'u1', id, 'b1', new Date(NOW.getTime() + i));
    }
    const { send, spy } = bot(
      'Done. [task: finished]',
      { code: 'RATE_LIMITED', message: 'Daily limit reached.' },
      'must not be asked'
    );
    await advanceBot(db.client, 'u1', 'b1', { send, clock });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(db.table('tasks').map(t => t.delegate_state)).toEqual(['reported', 'failed', 'failed']);
    expect(db.table('tasks')[2].delegate_note).toBe(DELEGATE_ALLOWANCE_USED);
    expect(notices(db)).toHaveLength(2);
    expect(String(notices(db)[1].message)).toContain('One more task could not be started');
  });
});

describe('what a hand-over waits for', () => {
  it('a yes: the task says exactly what it does, and the bot goes on with the result', async () => {
    const db = withBot([task('t1')]);
    await startDelegation(db.client, 'u1', 't1', 'b1', NOW);
    const { send, asked } = bot(card('p1'), 'Sent and read. [task: finished]');
    await advanceBot(db.client, 'u1', 'b1', { send, clock });
    expect(delegateOf(db.table('tasks')[0], NOW)).toMatchObject({
      state: 'needs_you',
      ask: { id: 'p1', sentence: 'Send this task to the agents on shop in Loki' },
    });
    expect(String(JSON.stringify(notices(db)[0]))).toContain('needs your yes');
    // Nothing goes on before the answer, and somebody else's answer is not one.
    expect(await advanceBot(db.client, 'u1', 'b1', { send, clock })).toBe(0);
    const yes = { yes: true, ok: true, line: 'It is sent.', runs: [] } as const;
    expect(await answerHandOvers(db.client, 'someone', 'p1', yes)).toEqual([]);
    expect(await answerHandOvers(db.client, 'u1', 'p1', yes)).toEqual(['b1']);
    await advanceBot(db.client, 'u1', 'b1', { send, clock });
    expect(asked[1]).toContain('What came back: It is sent.');
    expect(db.table('tasks')[0].delegate_state).toBe('reported');
    // The same answer again changes nothing.
    expect(await answerHandOvers(db.client, 'u1', 'p1', yes)).toEqual([]);
  });

  it('an answer that came before the turn had ended is passed on, not lost', async () => {
    const db = withBot([task('t1')]);
    await startDelegation(db.client, 'u1', 't1', 'b1', NOW);
    const asked: string[] = [];
    const send = async (...args: unknown[]) => {
      asked.push(String(args[4]));
      if (asked.length > 1) {
        return { assistantMessage: { content: 'Done. [task: finished]' } };
      }
      // The person says yes on another page while the turn is still being written down.
      db.table('cat_pending_actions').push({
        id: 'p1',
        user_id: 'u1',
        status: 'confirmed',
        outcome: { answer: 'yes', ok: true, sentence: 'It is sent.', url: null, undo: null },
      });
      return card('p1');
    };
    expect(await advanceBot(db.client, 'u1', 'b1', { send: send as never, clock })).toBe(2);
    expect(asked[1]).toContain('What came back: It is sent.');
    expect(db.table('tasks')[0].delegate_state).toBe('reported');
    expect(JSON.stringify(notices(db))).not.toContain('needs your yes');
  });

  it('a no ends it, and says what was not done', async () => {
    const db = withBot([task('t1')]);
    await startDelegation(db.client, 'u1', 't1', 'b1', NOW);
    await advanceBot(db.client, 'u1', 'b1', { send: bot(card('p1')).send, clock });
    expect(await answerHandOvers(db.client, 'u1', 'p1', { yes: false })).toEqual([]);
    expect(db.table('tasks')[0]).toMatchObject({
      delegate_state: 'reported',
      delegate_waits: null,
    });
    expect(String(db.table('tasks')[0].delegate_note)).toMatch(
      /^You said no, so this was not done/
    );
  });

  it('two runs in Loki: it goes on when both have ended, told about both', async () => {
    const db = withBot([task('t1')]);
    await startDelegation(db.client, 'u1', 't1', 'b1', NOW);
    const waitingRuns = [
      { project: 'shop', runId: 'r1' },
      { project: 'blog', runId: 'r2' },
    ];
    const { send, asked } = bot(
      { assistantMessage: { content: 'Both are on it.' }, waitingRuns },
      'Both are live. [task: finished]'
    );
    await advanceBot(db.client, 'u1', 'b1', { send, clock });
    expect(delegateOf(db.table('tasks')[0], NOW)?.state).toBe('working');
    expect(await runEnded(db.client, 'u1', { runId: 'r1', line: 'shop is done' })).toEqual([]);
    expect(await runEnded(db.client, 'u1', { runId: 'r1', line: 'shop is done' })).toEqual([]);
    expect(await runEnded(db.client, 'u1', { runId: 'r2', line: 'blog failed' })).toEqual(['b1']);
    await advanceBot(db.client, 'u1', 'b1', { send, clock });
    expect(asked[1]).toContain('shop is done');
    expect(asked[1]).toContain('blog failed');
    expect(asked[1].match(/shop is done/g)).toHaveLength(1);
  });

  it('with its turns used up, what came is the end of it', async () => {
    const db = withBot([
      task('t1', {
        delegate_assistant_id: 'b1',
        delegate_state: 'working',
        delegate_turns: HAND_OVER_TURNS,
        delegate_waits: { kind: 'run', runs: [{ project: 'shop', runId: 'r1' }], since: 'x' },
      }),
    ]);
    expect(await runEnded(db.client, 'u1', { runId: 'r1', line: 'shop is done.' })).toEqual([]);
    expect(db.table('tasks')[0].delegate_state).toBe('reported');
    expect(String(db.table('tasks')[0].delegate_note)).toContain('shop is done.');
  });
});

describe('a hand-over always ends', () => {
  const later = new Date(NOW.getTime() + 11 * 60_000);
  const lost = () =>
    withBot([
      task('t1', {
        delegate_assistant_id: 'b1',
        delegate_state: 'working',
        delegate_note: null,
        delegate_turn_at: NOW.toISOString(),
        delegated_at: NOW.toISOString(),
      }),
    ]);

  it('a turn without a report after ten minutes reads as stopped at once', () => {
    const [row] = lost().table('tasks');
    expect(delegateOf(row, new Date(NOW.getTime() + 60_000))?.state).toBe('working');
    expect(delegateOf(row, later)).toMatchObject({ state: 'failed', note: HAND_OVER_STOPPED });
  });

  it('can be handed over again at once, before any sweep', async () => {
    const db = lost();
    expect(await startDelegation(db.client, 'u1', 't1', 'b1', NOW)).toMatchObject({
      ok: false,
      refusal: 'already_working',
    });
    expect(await startDelegation(db.client, 'u1', 't1', 'b1', later)).toMatchObject({ ok: true });
  });

  it('is swept and told once', async () => {
    const db = lost();
    expect((await sweepHandOvers(db.client, 50, later)).stopped).toBe(1);
    expect((await sweepHandOvers(db.client, 50, later)).stopped).toBe(0);
    expect(notices(db)).toHaveLength(1);
    expect(db.table('tasks')[0]).toMatchObject({
      delegate_state: 'failed',
      delegate_note: HAND_OVER_STOPPED,
      delegate_turn_at: null,
    });
  });

  it('a turn that reports after it was counted as lost changes nothing', async () => {
    const db = withBot([task('t1')]);
    await startDelegation(db.client, 'u1', 't1', 'b1', NOW);
    const send = async () => {
      await sweepHandOvers(db.client, 50, later);
      return { assistantMessage: { content: 'Late. [task: finished]' } };
    };
    await advanceBot(db.client, 'u1', 'b1', { send: send as never, clock });
    expect(db.table('tasks')[0].delegate_note).toBe(HAND_OVER_STOPPED);
    expect(notices(db)).toHaveLength(1);
  });

  it('ends quietly what waits in the queue of a to-do that is over, or of a bot that is gone', async () => {
    const queued = {
      delegate_assistant_id: 'b1',
      delegate_state: 'working',
      delegate_turn_at: null,
      delegated_at: NOW.toISOString(),
      updated_at: NOW.toISOString(),
    };
    const db = withBot([
      task('ticked', { ...queued, is_completed: true, delegate_note: 'Half of it is written.' }),
      task('removed', { ...queued, is_archived: true }),
      task('no bot', { ...queued, delegate_assistant_id: null }),
      task('waits its turn', queued),
    ]);
    // A moment for Undo first.
    expect((await sweepHandOvers(db.client, 50, NOW)).over).toBe(0);
    expect((await sweepHandOvers(db.client, 50, later)).over).toBe(3);
    expect(db.table('tasks').map(t => t.delegate_state)).toEqual([
      'reported',
      null,
      null,
      'working',
    ]);
    expect(db.table('tasks')[0].delegate_note).toBe('Half of it is written.');
    expect(notices(db)).toHaveLength(0);
  });

  it('a wait dated far ahead is no way to stay for ever', async () => {
    const db = withBot([
      task('t1', {
        delegate_assistant_id: 'b1',
        delegate_state: 'working',
        delegated_at: '2026-12-01T00:00:00.000Z',
        delegate_waits: {
          kind: 'run',
          runs: [{ project: 'shop', runId: 'r1' }],
          since: '2999-01-01T00:00:00.000Z',
        },
      }),
    ]);
    expect((await sweepHandOvers(db.client, 50, NOW)).gaveUp).toBe(1);
  });

  it('one person’s long list does not keep the others waiting', async () => {
    const queued = (id: string, by: string, at: string) =>
      task(id, {
        created_by: by,
        delegate_assistant_id: `bot of ${by}`,
        delegate_state: 'working',
        delegated_at: at,
      });
    const db = withBot([
      ...Array.from({ length: 40 }, (_, i) => queued(`a${i}`, 'u1', '2026-12-24T08:00:00.000Z')),
      queued('b', 'u2', '2026-12-24T09:00:00.000Z'),
    ]);
    expect((await botsWithWork(db.client, 12)).map(b => b.userId)).toEqual(['u1', 'u2']);
  });

  it('a question nobody answered in a day ends too', async () => {
    const db = withBot([task('t1')]);
    await startDelegation(db.client, 'u1', 't1', 'b1', NOW);
    await advanceBot(db.client, 'u1', 'b1', { send: bot(card('p1')).send, clock });
    const nextDay = new Date(NOW.getTime() + 25 * 60 * 60_000);
    expect(delegateOf(db.table('tasks')[0], nextDay)?.state).toBe('failed');
    expect((await sweepHandOvers(db.client, 50, NOW)).unanswered).toBe(0);
    expect((await sweepHandOvers(db.client, 50, nextDay)).unanswered).toBe(1);
    expect(db.table('tasks')[0].delegate_note).toBe(HAND_OVER_UNANSWERED);
  });
});

describe('the list', () => {
  it('carries who has a task and what came back', () => {
    expect(
      delegateOf({ delegate_assistant_id: 'b1', delegate_state: 'working', delegate_note: null })
    ).toEqual({
      assistantId: 'b1',
      state: 'working',
      note: null,
    });
    expect(delegateOf({ delegate_assistant_id: null, delegate_state: null })).toBeNull();
    expect(delegateOf({ delegate_assistant_id: 'b1', delegate_state: 'odd' })).toBeNull();
    const page = taskListPage(
      [
        {
          id: 't1',
          title: 'Renew',
          dueDate: null,
          priority: 'normal',
          isReminder: false,
          delegate: { assistantId: 'b1', state: 'reported', note: 'Done.' },
          attachments: [],
        },
      ],
      null
    );
    expect(page.tasks[0].delegate?.note).toBe('Done.');
  });
});
