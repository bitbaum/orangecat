import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlannerDb } from '../../../test-utils/plannerDb';
import { lokiAddress } from '@/config/ecosystem';
import type { sendTaskToLoki } from '@/services/loki/task-dispatch';
import { lokiWordsOf, sendTodoToLoki } from '@/services/planner/todo-loki';
import { addTodo } from '@/services/planner/todo-write';

const now = new Date('2026-12-24T10:00:00Z');
const opts = { zone: 'Europe/Zurich', now };
const RUN = '11111111-1111-4111-8111-111111111111';
const URL_THERE = `https://loki.orangecat.ch/runs/${RUN}`;

type Sent = Awaited<ReturnType<typeof sendTaskToLoki>>;
type Input = Parameters<typeof sendTaskToLoki>[0];

let db = createPlannerDb();
let id = '';
beforeEach(async () => {
  db = createPlannerDb({
    actors: [{ id: 'actor-ana', user_id: 'ana', actor_type: 'user' }],
    profiles: [{ id: 'ana', username: 'ana' }],
  });
  const made = await addTodo(
    db.client,
    'ana',
    { title: 'Fix the checkout https://example.org/bug', notes: 'Only on phones.' },
    opts
  );
  if (!made.ok) {
    throw new Error(made.error);
  }
  id = made.todo.id;
});

const task = () => db.table('tasks')[0];
const send = (answer: Sent, seen: Input[] = [], meanwhile?: () => void) =>
  vi.fn(async (input: Input) => {
    seen.push(input);
    meanwhile?.();
    return answer;
  }) as unknown as typeof sendTaskToLoki;
const taken = (over = {}): Sent => ({
  ok: true,
  summary: '',
  results: [
    { project: 'shop', ok: true, mode: 'direct', runId: RUN, statusUrl: URL_THERE, ...over },
  ],
});

describe('sending a to-do to Loki', () => {
  it('sends its words with the ref that brings the news back, and keeps where it went', async () => {
    const seen: Input[] = [];
    const sent = await sendTodoToLoki(db.client, 'ana', id, 'shop', opts, send(taken(), seen));
    expect(seen[0]).toMatchObject({ actorId: 'actor-ana', projects: ['shop'], ref: `todo:${id}` });
    expect(seen[0].task).toBe(
      'Fix the checkout\n\nOnly on phones.\n\nLinks:\nhttps://example.org/bug'
    );
    expect(sent).toMatchObject({
      ok: true,
      certain: true,
      todo: { loki: { state: 'working', project: 'shop', url: URL_THERE } },
    });
    expect(task().loki_run_id).toBe(RUN);
  });

  it('waits its turn when the project is busy, with Loki’s own sentence', async () => {
    const answer = taken({ mode: 'queued', message: 'It starts after the run before it.' });
    expect(await sendTodoToLoki(db.client, 'ana', id, 'shop', opts, send(answer))).toMatchObject({
      todo: { loki: { state: 'waiting', note: 'It starts after the run before it.' } },
    });
  });

  it('is as it was when Loki says no, and says why', async () => {
    const no: Sent = { ok: false, reason: 'for the model', detail: 'shop has no code yet.' };
    expect(await sendTodoToLoki(db.client, 'ana', id, 'shop', opts, send(no))).toEqual({
      ok: false,
      code: 'conflict',
      error: 'It was not sent. shop has no code yet.',
    });
    expect(task().loki_state).toBeNull();
    expect(
      await sendTodoToLoki(
        db.client,
        'ana',
        id,
        'shop',
        opts,
        send(taken({ ok: false, message: 'It is paused.' }))
      )
    ).toMatchObject({ ok: false, error: 'It was not sent. It is paused.' });
  });

  it('never says "not sent" when Loki did not answer', async () => {
    const silence: Sent = { ok: false, reason: 'no answer', unsure: true };
    const sent = await sendTodoToLoki(db.client, 'ana', id, 'shop', opts, send(silence));
    expect(sent).toMatchObject({ ok: true, certain: false, todo: { loki: { state: 'waiting' } } });
    expect(task().loki_note).toContain('may or may not');
  });

  it('two taps are one run; sending again has to be asked for', async () => {
    const calls: Input[] = [];
    const first = sendTodoToLoki(db.client, 'ana', id, 'shop', opts, send(taken(), calls));
    const second = sendTodoToLoki(db.client, 'ana', id, 'shop', opts, send(taken(), calls));
    const both = await Promise.all([first, second]);
    expect(both.filter(r => r.ok)).toHaveLength(1);
    expect(calls).toHaveLength(1);
    const again = { ...opts, now: new Date('2026-12-24T11:00:00Z'), again: true };
    expect(
      await sendTodoToLoki(db.client, 'ana', id, 'shop', again, send(taken(), calls))
    ).toMatchObject({ ok: true });
    expect(calls).toHaveLength(2);
  });

  it('news that is faster than our own answer stays', async () => {
    const news = () =>
      Object.assign(task(), {
        loki_state: 'needs_you',
        loki_note: 'Which shop?',
        loki_at: '2026-12-24T10:00:05.000Z',
      });
    expect(
      await sendTodoToLoki(db.client, 'ana', id, 'shop', opts, send(taken(), [], news))
    ).toMatchObject({ todo: { loki: { state: 'needs_you', note: 'Which shop?' } } });
  });

  it('is only for the person whose to-do it is, and only while it is open', async () => {
    const never = send(taken());
    expect(await sendTodoToLoki(db.client, 'ben', id, 'shop', opts, never)).toMatchObject({
      code: 'not_found',
    });
    task().is_completed = true;
    expect(await sendTodoToLoki(db.client, 'ana', id, 'shop', opts, never)).toMatchObject({
      code: 'conflict',
    });
    expect(never).not.toHaveBeenCalled();
  });

  it('a link that is not on Loki’s own address is not shown', () => {
    expect(lokiAddress(URL_THERE)).toBe(URL_THERE);
    expect(lokiAddress('https://loki.orangecat.ch.evil.example/runs')).toBeNull();
    expect(lokiAddress('javascript:alert(1)')).toBeNull();
  });

  it('the words are the title alone when there is nothing else', () => {
    expect(lokiWordsOf({ title: 'Ship it', notes: null, attachments: [] })).toBe('Ship it');
  });
});
