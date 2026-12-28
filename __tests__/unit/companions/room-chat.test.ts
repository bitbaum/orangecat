/**
 * A group of bots on the shared chat frame: the group as the frame's one
 * conversation, and one message with the round it sets off, each member's
 * answer handed over as it lands.
 */
import { describe, expect, it, vi } from 'vitest';
import { ChatTurnError, type ChatTurn } from '@bitbaum/chatkit/react';
import {
  roomConversationStore,
  roomTransport,
  shownRoomLines,
  type RoomTurnReply,
} from '@/components/companions/talk/room-chat';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import type { RoomMember, RoomMessage, RoomView } from '@/services/companions/rooms/types';

const ROOM = '9ab72dc0-9ad8-4f1e-a496-cfa4ccbfafea';
const member = (id: string, name: string, job: string | null = null): RoomMember => ({
  id,
  kind: 'companion',
  assistantId: id,
  fleetSlug: null,
  name,
  job,
  avatarUrl: null,
  position: 0,
});
const ada = member('a', 'Ada', 'reads letters');
const lex = member('l', 'Lex');
const line = (id: string, role: 'user' | 'assistant', content: string, by?: RoomMember) =>
  ({
    id,
    role,
    memberId: by?.id ?? null,
    speaker: by?.name ?? null,
    content,
    createdAt: '2026-12-28T10:00:00.000Z',
  }) as RoomMessage;
const view = (messages: RoomMessage[]): RoomView =>
  ({
    id: ROOM,
    title: 'Two',
    avatarUrl: null,
    members: [ada, lex],
    messages,
  }) as unknown as RoomView;

/** A server that answers each call from a list, and remembers what it was asked. */
function server(replies: (RoomTurnReply | { status: number; message?: string })[]) {
  const asked: { url: string; body: Record<string, unknown> }[] = [];
  const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    asked.push({ url: String(url), body: JSON.parse(String(init?.body ?? '{}')) });
    const next = replies.shift();
    if (!next) {
      throw new Error('asked more often than the test expects');
    }
    if ('status' in next) {
      return new Response(JSON.stringify({ success: false, error: { message: next.message } }), {
        status: next.status,
      });
    }
    return new Response(JSON.stringify({ success: true, data: next }));
  }) as unknown as typeof fetch;
  return { asked, fetcher };
}

/** A turn as the frame hands it over, recording what the transport does with it. */
function turn(text: string, extra: Partial<ChatTurn> = {}) {
  const answers: { content: string; who?: string; failed?: boolean; why?: string }[] = [];
  const live: { who?: string; status?: string }[] = [];
  const t = {
    conversationId: ROOM,
    chatId: ROOM,
    temporary: false,
    text,
    attachments: [],
    history: [],
    signal: new AbortController().signal,
    update: (l: { speaker?: { name: string }; status?: string }) =>
      live.push({ who: l.speaker?.name, status: l.status }),
    stopKeepsPartial: () => undefined,
    answer: (m: unknown) => {
      const a = typeof m === 'string' ? { content: m } : (m as Record<string, never>);
      answers.push({
        content: a.content,
        who: (a.speaker as { name?: string } | undefined)?.name,
        ...(a.failed ? { failed: true, why: (a.failure as { message?: string })?.message } : {}),
      });
    },
    retry: false,
    answered: [],
    ...extra,
  } as unknown as ChatTurn;
  return { t, answers, live };
}

const done = { queue: [], turnsLeft: 0 };

describe('the group as the one conversation of its chat', () => {
  it('shows the stored lines with who said each, the job beside the name', () => {
    const shown = shownRoomLines(
      view([
        line('1', 'user', 'hello'),
        line('2', 'assistant', 'Hi.', ada),
        line('3', 'assistant', 'Yo.', lex),
      ])
    );
    expect(shown.map(m => [m.role, m.content, (m.speaker as { name?: string })?.name])).toEqual([
      ['user', 'hello', undefined],
      ['assistant', 'Hi.', 'Ada · reads letters'],
      ['assistant', 'Yo.', 'Lex'],
    ]);
    expect((shown[1].speaker as { id?: string }).id).toBe('a');
  });

  it('leaves a job that is a whole sentence out of the name over a line', () => {
    const cau = member('c', 'Causius', 'Bring the letter: it finds the rules, keeps the deadline');
    const shown = shownRoomLines({
      ...view([line('1', 'assistant', 'Here.', cau)]),
      members: [cau],
    } as RoomView);
    expect((shown[0].speaker as { name?: string }).name).toBe('Causius');
  });

  it('is listed alone, opens by its own id only, and writes nothing itself', async () => {
    const again = vi.fn(async () =>
      view([line('1', 'user', 'hello'), line('2', 'assistant', 'Hi.', ada)])
    );
    const store = roomConversationStore(
      ROOM,
      Promise.resolve(view([line('1', 'user', 'hello')])),
      again
    );
    expect((await store.list()).map(c => [c.id, c.title])).toEqual([[ROOM, 'Two']]);
    expect((await store.get(ROOM))?.messages).toHaveLength(1);
    expect(await store.get('another')).toBeNull();
    // The list and the first opening are one read; the server is not asked again.
    expect(again).not.toHaveBeenCalled();
    await store.append(ROOM, { id: 'x', role: 'user', content: 'again' });
    // Opened again, it is read fresh: the store itself wrote nothing.
    expect((await store.get(ROOM))?.messages).toHaveLength(2);
    expect(again).toHaveBeenCalledTimes(1);
  });

  it('a group that is gone is no conversation', async () => {
    const store = roomConversationStore(ROOM, Promise.resolve(null), async () => null);
    expect(await store.list()).toEqual([]);
    expect(await store.get(ROOM)).toBeNull();
  });
});

describe('one message to a group', () => {
  it('is sent once, and each member answers in turn under its own name', async () => {
    const { asked, fetcher } = server([
      {
        messages: [line('u', 'user', 'what now?'), line('1', 'assistant', 'Plan it.', ada)],
        failed: null,
        round: { queue: ['l'], turnsLeft: 5 },
      },
      { messages: [line('2', 'assistant', 'Agreed.', lex)], failed: null, round: done },
    ]);
    const writing: (string | null)[] = [];
    const rounds = vi.fn();
    const send = roomTransport(
      ROOM,
      { members: () => [ada, lex], onWriting: m => writing.push(m?.name ?? null), onRound: rounds },
      fetcher
    );
    const { t, answers, live } = turn('  what now?  ');
    expect(await send(t)).toBeUndefined();
    expect(asked.map(a => a.url)).toEqual([
      API_ROUTES.AI_ASSISTANTS.ROOM_MESSAGES(ROOM),
      API_ROUTES.AI_ASSISTANTS.ROOM_TURN(ROOM),
    ]);
    expect(asked[0].body.content).toBe('what now?');
    expect(asked[1].body).toEqual({ round: { queue: ['l'], turnsLeft: 5 } });
    expect(answers).toEqual([
      { content: 'Plan it.', who: 'Ada · reads letters' },
      { content: 'Agreed.', who: 'Lex' },
    ]);
    // The person's own line is the frame's: it is never handed back as an answer.
    expect(answers.some(a => a.content === 'what now?')).toBe(false);
    expect(live).toEqual([{ who: 'Lex', status: COMPANION_COPY.talk.room.working('Lex') }]);
    expect(writing).toEqual(['Lex', null]);
    expect(rounds).toHaveBeenCalledTimes(1);
  });

  it('a member that cannot answer says so in its own name, and the next one still answers', async () => {
    const { fetcher } = server([
      {
        messages: [line('u', 'user', 'go')],
        failed: { memberId: 'a', speaker: 'Ada', error: { code: 'INSUFFICIENT_CREDITS' } },
        round: { queue: ['l'], turnsLeft: 5 },
      },
      { messages: [line('2', 'assistant', 'Here.', lex)], failed: null, round: done },
    ]);
    const { t, answers } = turn('go');
    await roomTransport(ROOM, { members: () => [ada, lex] }, fetcher)(t);
    expect(answers).toEqual([
      {
        content: '',
        who: 'Ada · reads letters',
        failed: true,
        why: COMPANION_COPY.talk.room.failedTurn('Ada', COMPANION_COPY.room.notEnoughCredits),
      },
      { content: 'Here.', who: 'Lex' },
    ]);
  });

  it('Try again opens the round again and does not send the message a second time', async () => {
    const { asked, fetcher } = server([
      {
        messages: [line('u', 'user', 'go'), line('1', 'assistant', 'One.', ada)],
        failed: null,
        round: { queue: ['l'], turnsLeft: 5 },
      },
      {
        messages: [],
        failed: { memberId: 'l', speaker: 'Lex', error: { code: 'X', message: 'timed out' } },
        round: done,
      },
      { messages: [line('2', 'assistant', 'Two.', lex)], failed: null, round: done },
    ]);
    const send = roomTransport(ROOM, { members: () => [ada, lex] }, fetcher);
    await send(turn('go').t);
    const again = turn('go', { retry: true });
    await send(again.t);
    expect(asked.map(a => [a.url, a.body])).toEqual([
      [API_ROUTES.AI_ASSISTANTS.ROOM_MESSAGES(ROOM), { id: asked[0].body.id, content: 'go' }],
      [API_ROUTES.AI_ASSISTANTS.ROOM_TURN(ROOM), { round: { queue: ['l'], turnsLeft: 5 } }],
      [API_ROUTES.AI_ASSISTANTS.ROOM_TURN(ROOM), { again: true }],
    ]);
    expect(again.answers).toEqual([{ content: 'Two.', who: 'Lex' }]);
  });

  it('after a reload, Try again asks the server and never sends the stored message anew', async () => {
    const { asked, fetcher } = server([
      { messages: [line('2', 'assistant', 'Late.', lex)], failed: null, round: done },
    ]);
    const { t, answers } = turn('go', { retry: true });
    await roomTransport(ROOM, { members: () => [ada, lex] }, fetcher)(t);
    expect(asked).toEqual([
      { url: API_ROUTES.AI_ASSISTANTS.ROOM_TURN(ROOM), body: { again: true } },
    ]);
    expect(answers).toEqual([{ content: 'Late.', who: 'Lex' }]);
  });

  it('Try again shows an answer that was finished after Stop, and none a second time', async () => {
    // Found on the live site (28 Dec): Lex finished on the server after the
    // person pressed Stop; Try again asked nobody and the page showed nothing.
    const one = line('1', 'assistant', 'One.', ada);
    const two = line('2', 'assistant', 'Two.', lex);
    const { asked, fetcher } = server([
      { messages: [], since: [one, two], failed: null, round: done },
    ]);
    const again = turn('go', {
      retry: true,
      answered: [{ id: 'a1', role: 'assistant', content: 'One.' }] as ChatTurn['answered'],
    });
    await roomTransport(ROOM, { members: () => [ada, lex] }, fetcher)(again.t);
    expect(asked[0].body).toEqual({ again: true });
    expect(again.answers).toEqual([{ content: 'Two.', who: 'Lex' }]);
  });

  it('after the first answer of a round opened again, each next answer comes once', async () => {
    const one = line('1', 'assistant', 'One.', ada);
    const two = line('2', 'assistant', 'Two.', lex);
    const { fetcher } = server([
      { messages: [one], since: [one], failed: null, round: { queue: ['l'], turnsLeft: 4 } },
      { messages: [two], failed: null, round: done },
    ]);
    const again = turn('go', { retry: true });
    await roomTransport(ROOM, { members: () => [ada, lex] }, fetcher)(again.t);
    expect(again.answers.map(a => a.content)).toEqual(['One.', 'Two.']);
  });

  it('a reason that names the member already is not given the name twice', async () => {
    const { fetcher } = server([
      {
        messages: [line('u', 'user', 'go')],
        failed: {
          memberId: 'l',
          speaker: 'Lex',
          error: { code: 'AI_ERROR', message: 'Lex did not answer in time.' },
        },
        round: done,
      },
    ]);
    const { t, answers } = turn('go');
    await roomTransport(ROOM, { members: () => [ada, lex] }, fetcher)(t);
    expect(answers).toEqual([
      { content: '', who: 'Lex', failed: true, why: 'Lex did not answer in time.' },
    ]);
  });

  it('a message that never reached the server is sent again by Try again', async () => {
    const { asked, fetcher } = server([
      { status: 500, message: 'The server is busy.' },
      {
        messages: [line('u', 'user', 'go'), line('1', 'assistant', 'One.', ada)],
        failed: null,
        round: done,
      },
    ]);
    const rounds = vi.fn();
    const send = roomTransport(ROOM, { members: () => [ada, lex], onRound: rounds }, fetcher);
    const failed = await send(turn('go').t).catch(e => e);
    expect(failed).toBeInstanceOf(ChatTurnError);
    expect((failed as Error).message).toBe('The server is busy.');
    const again = turn('go', { retry: true });
    await send(again.t);
    expect(asked.map(a => a.url)).toEqual([
      API_ROUTES.AI_ASSISTANTS.ROOM_MESSAGES(ROOM),
      API_ROUTES.AI_ASSISTANTS.ROOM_MESSAGES(ROOM),
    ]);
    expect(again.answers).toEqual([{ content: 'One.', who: 'Ada · reads letters' }]);
    // Under the same id: had the first one arrived after all, the server
    // would keep the line once.
    expect(asked[0].body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(asked[1].body.id).toBe(asked[0].body.id);
    // The list is told after a failed round too: its row may have changed.
    expect(rounds).toHaveBeenCalledTimes(2);
  });

  it('Stop before the server answered, then Try again: the same line, not a second one', async () => {
    // Found on the live site (28 Dec): the page gave up waiting, the server
    // had the message already, and Try again stored it a second time.
    const stop = new AbortController();
    const asked: Record<string, unknown>[] = [];
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      asked.push(JSON.parse(String(init?.body)));
      if (asked.length === 1) {
        stop.abort();
        throw new DOMException('Aborted', 'AbortError');
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: { messages: [line('1', 'assistant', 'One.', ada)], failed: null, round: done },
        })
      );
    }) as unknown as typeof fetch;
    const send = roomTransport(ROOM, { members: () => [ada, lex] }, fetcher);
    await send(turn('go', { signal: stop.signal }).t).catch(() => undefined);
    const again = turn('go', { retry: true });
    await send(again.t);
    expect(asked[1].id).toBe(asked[0].id);
    expect(again.answers).toEqual([{ content: 'One.', who: 'Ada · reads letters' }]);
    // The next message is a new line with an id of its own.
    fetcher.mockImplementationOnce(async (_url: RequestInfo | URL, init?: RequestInit) => {
      asked.push(JSON.parse(String(init?.body)));
      return new Response(
        JSON.stringify({ success: true, data: { messages: [], failed: null, round: done } })
      );
    });
    await send(turn('and now?').t);
    expect(asked[2].id).not.toBe(asked[0].id);
  });

  it("a refusal without words says the product's own sentence, never a status code", async () => {
    const { fetcher } = server([{ status: 502 }]);
    const failed = await roomTransport(
      ROOM,
      { members: () => [ada] },
      fetcher
    )(turn('go').t).catch(e => e);
    expect((failed as Error).message).toBe(COMPANION_COPY.room.sendFailed);
  });

  it('stops asking for the next member once the person pressed Stop', async () => {
    const stop = new AbortController();
    const { asked, fetcher } = server([
      {
        messages: [line('u', 'user', 'go'), line('1', 'assistant', 'One.', ada)],
        failed: null,
        round: { queue: ['l'], turnsLeft: 5 },
      },
    ]);
    const { t } = turn('go', { signal: stop.signal });
    stop.abort();
    await roomTransport(ROOM, { members: () => [ada, lex] }, fetcher)(t);
    expect(asked).toHaveLength(1);
  });
});
