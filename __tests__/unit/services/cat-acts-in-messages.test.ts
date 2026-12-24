/**
 * The Cat in Messages acts, and says only what happened.
 *
 * Owner, 2026-11-16, in their own conversation with the Cat: "reschedule to
 * 7pm". The Cat answered "Done. Visit Anja is now at 7:00 PM Monday." and the
 * entry had not moved: the Messages Cat had no tools. Pinned here: in a direct
 * conversation the newest message runs through the Cat's hands as the sender,
 * and a reply that claims a change no tool made is not posted as said.
 */

const provider = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock('@/services/cat/provider-resolver', () => ({ resolveProvider: provider.resolve }));
const transport = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('@/services/cat/tool-transport', () => ({ postToolStep: transport.post }));
const hands = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('@/services/cat/action-as-tool', () => ({ runActionAsTool: hands.run }));
vi.mock('@/services/cat/tool-capability', () => ({
  toolPlanForModel: () => ({ sendTools: true }),
  observedToolVerdict: () => null,
}));
vi.mock('@/services/ai/vendor-spend-cap', () => ({ reservePlatformCall: async () => undefined }));
vi.mock('@/domain/actors', () => ({
  lookupUserActor: async () => ({ ok: true, actorId: 'actor-1' }),
}));

import { catActs, guardUnbackedClaim } from '@/services/mentions/cat-acts';

const increment = vi.fn(async () => undefined);
const resolved = (over: Record<string, unknown> = {}) => ({
  modelToUse: 'm',
  toolEndpoint: 'https://example.test/v1/chat/completions',
  toolKey: 'k',
  fallbacks: [],
  hasByok: false,
  metered: false,
  keyService: { incrementPlatformUsage: increment },
  ...over,
});
const callsTool = (name: string, args: Record<string, unknown>) => ({
  ok: true,
  status: 200,
  data: {
    choices: [
      {
        finish_reason: 'tool_calls',
        message: {
          content: null,
          tool_calls: [
            {
              id: `c-${name}`,
              type: 'function',
              function: { name, arguments: JSON.stringify(args) },
            },
          ],
        },
      },
    ],
  },
});
const says = (content: string) => ({
  ok: true,
  status: 200,
  data: { choices: [{ finish_reason: 'stop', message: { content } }] },
});
const run = () =>
  catActs({} as never, {
    requesterId: 'u1',
    systemPrompt: 'sys',
    prompt: 'They: reschedule to 7pm',
    message: 'reschedule to 7pm',
  });

beforeEach(() => {
  provider.resolve.mockReset().mockResolvedValue(resolved());
  transport.post.mockReset();
  hands.run.mockReset();
  increment.mockClear();
});

describe('the Cat in Messages, with hands', () => {
  it('reads the calendar, moves the entry as the sender, then says so', async () => {
    transport.post
      .mockResolvedValueOnce(callsTool('calendar_read', {}))
      .mockResolvedValueOnce(
        callsTool('calendar_move', { entry_id: 'e1', start: '2026-11-16T19:00' })
      )
      .mockResolvedValueOnce(says('Moved Visit Anja to 7:00 PM Monday.'));
    hands.run
      .mockResolvedValueOnce('Read Calendar: DONE. Visit Anja [entry_id: e1]')
      .mockResolvedValueOnce('Move in Calendar: DONE. Moved "Visit Anja"');

    const out = await run();
    expect(out).toEqual({
      reply: 'Moved Visit Anja to 7:00 PM Monday.',
      done: ['calendar_read', 'calendar_move'],
      called: ['calendar_read', 'calendar_move'],
    });
    // As the person who wrote, with their actor: never anyone the model names.
    for (const call of hands.run.mock.calls) {
      expect(call[1]).toBe('u1');
      expect(call[2]).toBe('actor-1');
    }
    // The model is offered the move, and told how to change an entry.
    const first = transport.post.mock.calls[0]![0] as {
      tools: Array<{ function: { name: string } }>;
      messages: Array<{ content: string }>;
    };
    expect(first.tools.map(t => t.function.name)).toContain('calendar_move');
    expect(first.messages[0]!.content).toContain('calendar_move');
    // It writes to the calendar, so it is told what day it is.
    expect(first.messages[0]!.content).toContain('The coming days: ');
    // On the free allowance, the turn is counted.
    expect(increment).toHaveBeenCalledWith('u1', 1, 0);
  });

  it('a "done" with no tool that completed is not posted as said', async () => {
    transport.post
      .mockResolvedValueOnce(callsTool('calendar_move', { entry_id: 'e1', start: 'x' }))
      .mockResolvedValueOnce(says('Done. Visit Anja is now at 7:00 PM Monday.'));
    hands.run.mockResolvedValueOnce('Move in Calendar: FAILED — No such entry in your calendar.');
    const out = await run();
    expect(out?.done).toEqual([]);
    expect(out?.reply).not.toMatch(/^Done/);
    expect(out?.reply).toContain('not changed anything');
  });

  it('hands the turn back when no model on the chain can use tools', async () => {
    provider.resolve.mockResolvedValue(resolved({ toolEndpoint: null, toolKey: null }));
    await expect(run()).resolves.toBeNull();
    expect(transport.post).not.toHaveBeenCalled();
  });

  it('hands the turn back when the free allowance is spent (the resolver refuses)', async () => {
    provider.resolve.mockResolvedValue(new Response('{}', { status: 429 }));
    await expect(run()).resolves.toBeNull();
  });

  it('hands the turn back when the provider refuses before anything ran', async () => {
    transport.post.mockResolvedValue({ ok: false, status: 400, bodyText: 'no tools' });
    await expect(run()).resolves.toBeNull();
    expect(hands.run).not.toHaveBeenCalled();
  });
});

describe('guardUnbackedClaim', () => {
  it('lets a claim through only when something was done', () => {
    expect(guardUnbackedClaim('Done. Moved it.', ['calendar_move'])).toBe('Done. Moved it.');
    expect(guardUnbackedClaim('Done. Moved it.', [])).toContain('not changed anything');
    expect(guardUnbackedClaim('Rescheduled to 7pm.', [])).toContain('not changed anything');
    expect(guardUnbackedClaim('You have two things on Monday.', [])).toBe(
      'You have two things on Monday.'
    );
  });
});
