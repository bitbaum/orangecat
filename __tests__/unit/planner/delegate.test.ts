import { describe, expect, it, vi } from 'vitest';
import {
  DELEGATE_ALLOWANCE_USED,
  DELEGATE_NOTE_MAX,
  delegateNote,
  delegatePrompt,
  runDelegation,
  type DelegationStarted,
} from '@/services/planner/delegate';
import { delegateOf, taskListPage } from '@/services/planner/tasks';

/** A client that records what was written to each table. */
function recordingClient() {
  const writes: Array<{ table: string; op: string; row: Record<string, unknown> }> = [];
  const from = (table: string) => {
    const chain: Record<string, unknown> = {};
    const self = () => chain;
    chain.eq = self;
    chain.select = self;
    chain.single = async () => ({ data: { id: 'n1' }, error: null });
    chain.then = (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null });
    return {
      update: (row: Record<string, unknown>) => {
        writes.push({ table, op: 'update', row });
        return chain;
      },
      insert: (row: Record<string, unknown>) => {
        writes.push({ table, op: 'insert', row });
        return chain;
      },
    };
  };
  return { client: { from } as never, writes };
}

const started: DelegationStarted = {
  ok: true,
  botTitle: 'Clerk',
  conversationId: 'c1',
  task: {
    id: 't1',
    title: 'Renew the domain',
    description: 'orangecat.ch, at the registrar',
    due_date: '2026-11-20T22:59:00.000Z',
    is_completed: false,
    delegate_assistant_id: null,
    delegate_state: null,
  },
};

describe('handing a task to a bot', () => {
  it('asks the bot to do it and to say what is left, and names the task', () => {
    const prompt = delegatePrompt(started.task);
    expect(prompt).toContain('"Renew the domain"');
    expect(prompt).toContain('Details: orangecat.ch, at the registrar');
    expect(prompt).toContain('It is due 2026-11-20.');
    expect(prompt).toContain('what is left for me to do');
    expect(prompt.endsWith('[task_id: t1]')).toBe(true);
    expect(
      delegatePrompt({ id: 't2', title: 'Bare', description: null, due_date: null })
    ).not.toMatch(/Details|due/);
  });

  it('keeps the first lines of the report on the task', () => {
    expect(delegateNote('Done.\n\n  Renewed   for a year.')).toBe('Done. Renewed for a year.');
    const long = delegateNote('x'.repeat(2000));
    expect(long).toHaveLength(DELEGATE_NOTE_MAX);
    expect(long.endsWith('…')).toBe(true);
  });

  it('what the bot reported is written on the task and announced, with the way to its chat', async () => {
    const { client, writes } = recordingClient();
    const send = vi.fn(async () => ({
      assistantMessage: { content: 'Renewed until 2027. Nothing left.' },
    }));
    const state = await runDelegation(client, 'u1', 'b1', started, send as never);
    expect(state).toBe('reported');
    expect(send).toHaveBeenCalledWith(client, 'u1', 'b1', 'c1', delegatePrompt(started.task));
    expect(writes[0]).toEqual({
      table: 'tasks',
      op: 'update',
      row: {
        delegate_state: 'reported',
        delegate_note: 'Renewed until 2027. Nothing left.',
        current_status: 'idle',
      },
    });
    const notice = writes.find(w => w.table === 'notifications')?.row ?? {};
    expect(JSON.stringify(notice)).toContain('Clerk · Renew the domain');
    expect(JSON.stringify(notice)).toContain('talk?with=b1');
  });

  it('a turn that fails or throws leaves the task saying so, never "working" for ever', async () => {
    for (const send of [
      async () => ({ code: 'NO_KEY' }),
      async () => Promise.reject(new Error('down')),
    ]) {
      const { client, writes } = recordingClient();
      expect(await runDelegation(client, 'u1', 'b1', started, send as never)).toBe('failed');
      expect(writes[0].row.delegate_state).toBe('failed');
      expect(String(writes[0].row.delegate_note)).toMatch(/could not be run/);
    }
  });

  // No own AI key no longer refuses the handover (owner, 2026-11-19): the turn
  // runs on the free allowance, and when that is used up the task says so.
  it('a used-up free allowance is named on the task, not a vague failure', async () => {
    const { client, writes } = recordingClient();
    const send = async () => ({ code: 'RATE_LIMITED', message: 'Daily limit reached.' });
    expect(await runDelegation(client, 'u1', 'b1', started, send as never)).toBe('failed');
    expect(writes[0].row.delegate_note).toBe(DELEGATE_ALLOWANCE_USED);
  });

  it('the list carries who has a task and what came back', () => {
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
        },
      ],
      null
    );
    expect(page.tasks[0].delegate?.note).toBe('Done.');
  });
});
