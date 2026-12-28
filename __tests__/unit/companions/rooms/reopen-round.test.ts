/**
 * "Try again" in a group: the round of the person's last message is opened
 * once more for whoever has not answered it. The message is not stored again
 * and nobody answers twice.
 */
import { describe, expect, it, vi } from 'vitest';
import { roomTurnSchema } from '@/lib/api/companion-rooms';
import { MAX_BOT_TURNS } from '@/services/companions/rooms/plan';
import type { RoomMember, RoomMessage, RoomView } from '@/services/companions/rooms/types';

const routed = vi.hoisted(() => ({ pick: [] as RoomMember[] }));
vi.mock('@/services/companions/rooms/router', () => ({
  pickResponders: vi.fn(async () => routed.pick),
  pickNext: vi.fn(async () => null),
}));
vi.mock('@/services/companions/rooms/respond', () => ({ speakInRoom: vi.fn() }));

import { alreadySaid, answersSoFar, reopenRound } from '@/services/companions/rooms/round';
import { roomMessageSchema } from '@/lib/api/companion-rooms';

const member = (id: string, name: string, position: number): RoomMember => ({
  id,
  kind: 'companion',
  assistantId: id,
  fleetSlug: null,
  name,
  job: null,
  avatarUrl: null,
  position,
});
const ada = member('a', 'Ada', 0);
const lex = member('l', 'Lex', 1);
const doc = member('d', 'Doc', 2);

let n = 0;
const said = (role: 'user' | 'assistant', content: string, by?: RoomMember): RoomMessage => ({
  id: `m${++n}`,
  role,
  memberId: by?.id ?? null,
  speaker: by?.name ?? null,
  content,
  createdAt: '2026-12-28T10:00:00.000Z',
});
const room = (messages: RoomMessage[]): RoomView =>
  ({
    id: 'r1',
    title: 'Three',
    avatarUrl: null,
    members: [ada, lex, doc],
    messages,
    createdAt: '2026-12-28T09:00:00.000Z',
    updatedAt: '2026-12-28T10:00:00.000Z',
  }) as unknown as RoomView;

describe('the round of the last message, opened again', () => {
  it('asks whoever was addressed and has not answered yet, in the order addressed', async () => {
    const state = await reopenRound(
      room([said('user', '@everyone what now?'), said('assistant', 'Plan it.', ada)])
    );
    expect(state.queue).toEqual(['l', 'd']);
    expect(state.turnsLeft).toBe(MAX_BOT_TURNS - 1);
  });

  it('asks nobody when everyone addressed has answered', async () => {
    const state = await reopenRound(
      room([said('user', '@Lex a word?'), said('assistant', 'Here.', lex)])
    );
    expect(state.queue).toEqual([]);
  });

  it('looks only at what came after the last message of the person', async () => {
    const state = await reopenRound(
      room([
        said('user', '@Lex first'),
        said('assistant', 'One.', lex),
        said('user', '@Lex and again'),
      ])
    );
    expect(state.queue).toEqual(['l']);
  });

  it('with nobody addressed, asks the router as the first time', async () => {
    routed.pick = [doc];
    const state = await reopenRound(room([said('user', 'is this a deadline?')]));
    expect(state.queue).toEqual(['d']);
  });

  it('opens nothing in a group where the person has not written', async () => {
    expect(await reopenRound(room([]))).toEqual({ queue: [], turnsLeft: 0 });
  });

  it('always has a turn for each member it asks, however long the round already ran', async () => {
    const long = [said('user', '@everyone go')];
    for (let i = 0; i < MAX_BOT_TURNS; i++) {
      long.push(said('assistant', `line ${i}`, ada));
    }
    const state = await reopenRound(room(long));
    expect(state.queue).toEqual(['l', 'd']);
    expect(state.turnsLeft).toBe(2);
  });
});

describe('what the turn route takes', () => {
  it('a round handed back, or the word to open the last one again, and nothing else', () => {
    expect(roomTurnSchema.safeParse({ round: { queue: ['a'], turnsLeft: 2 } }).success).toBe(true);
    expect(roomTurnSchema.safeParse({ again: true }).success).toBe(true);
    expect(roomTurnSchema.safeParse({ again: false }).success).toBe(false);
    expect(roomTurnSchema.safeParse({}).success).toBe(false);
  });
});

describe('a round in which members hand each other the floor', () => {
  it('asks the member another one addressed, when it could not answer', async () => {
    // The router chose Ada alone; her line handed Lex the floor; Lex timed out.
    routed.pick = [ada];
    const state = await reopenRound(
      room([said('user', 'what now?'), said('assistant', 'Plan it. @Lex', ada)])
    );
    expect(state.queue).toEqual(['l']);
    expect(state.turnsLeft).toBeGreaterThanOrEqual(1);
  });

  it('does not ask a member again because the round is opened in another order', async () => {
    // Opened anew, the router names Lex first; in the round Ada had spoken first.
    routed.pick = [lex, ada];
    const state = await reopenRound(
      room([said('user', 'what now?'), said('assistant', 'Plan it.', ada)])
    );
    expect(state.queue).toEqual(['l']);
  });

  it('asks a member a second time when a later line addressed it again', async () => {
    routed.pick = [ada, lex];
    const state = await reopenRound(
      room([
        said('user', 'what now?'),
        said('assistant', 'Plan it.', ada),
        said('assistant', '@Ada which plan?', lex),
      ])
    );
    expect(state.queue).toEqual(['a']);
  });

  it('asks nobody once every hand-over was answered', async () => {
    routed.pick = [ada];
    const state = await reopenRound(
      room([
        said('user', 'what now?'),
        said('assistant', 'Plan it. @Lex', ada),
        said('assistant', 'Agreed.', lex),
      ])
    );
    expect(state.queue).toEqual([]);
  });
});

describe('a message that comes a second time', () => {
  const ID = '0b8f3c1e-5a52-4d0b-9a57-3c1f2a7e9d10';
  const mine = { ...said('user', 'hello'), id: ID };

  it('is known by the id the page gave it', () => {
    expect(alreadySaid(room([mine, said('assistant', 'Hi.', ada)]), ID)).toBe(true);
  });

  it('is new when the group has no such line, or when the page gave no id', () => {
    expect(alreadySaid(room([said('user', 'hello')]), ID)).toBe(false);
    expect(alreadySaid(room([mine]), undefined)).toBe(false);
  });

  it("is never mistaken for a member's line with that id", () => {
    expect(alreadySaid(room([{ ...said('assistant', 'Hi.', ada), id: ID }]), ID)).toBe(false);
  });

  it('opens the round where it stood: whoever answered does not answer again', async () => {
    const state = await reopenRound(
      room([{ ...said('user', '@everyone hello'), id: ID }, said('assistant', 'Hi.', ada)])
    );
    expect(state.queue).toEqual(['l', 'd']);
  });

  it('takes an id only in the shape of one', () => {
    expect(roomMessageSchema.safeParse({ id: ID, content: 'hello' }).success).toBe(true);
    expect(roomMessageSchema.safeParse({ content: 'hello' }).success).toBe(true);
    expect(roomMessageSchema.safeParse({ id: 'mine', content: 'hello' }).success).toBe(false);
  });
});

describe('the answers a message has so far', () => {
  it('are the lines spoken after the last message of the person, in order', () => {
    const lines = [
      said('user', 'first'),
      said('assistant', 'Old.', ada),
      said('user', 'second'),
      said('assistant', 'One.', ada),
      said('assistant', 'Two.', lex),
    ];
    expect(answersSoFar(room(lines)).map(m => m.content)).toEqual(['One.', 'Two.']);
  });

  it('are none right after the message, and none in an empty group', () => {
    expect(answersSoFar(room([said('user', 'hello')]))).toEqual([]);
    expect(answersSoFar(room([]))).toEqual([]);
  });
});
