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

import { reopenRound } from '@/services/companions/rooms/round';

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
