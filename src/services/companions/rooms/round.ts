/**
 * A round: what one message from the person sets off, one bot line per call.
 *
 * The API runs ONE member per request and hands the rest of the round back
 * to the client as `RoundState`, which brings it to the next call. That keeps
 * every request short enough for a phone on a bad connection, shows each
 * line the moment it lands, and lets the person stop a round by simply not
 * asking for the next turn. The state is re-checked against the room's
 * members on every call (plan.ts `sanitizeRound`), so nothing in it is trusted.
 */

import type { AnySupabaseClient } from '@/lib/supabase/types';
import { nextQueue, planResponders, type RoundState } from './plan';
import { speakInRoom } from './respond';
import { pickNext, pickResponders } from './router';
import { parseMentions } from './mentions';
import type { RoomMessage, RoomTurnError, RoomView } from './types';

export interface RoundStep {
  /** The line that was spoken, if one was. */
  message: RoomMessage | null;
  /** Who was asked and could not answer, with why; the round goes on without it. */
  failed: { memberId: string; speaker: string; error: RoomTurnError } | null;
  state: RoundState;
}

/** Open a round for the person's message: who speaks, in what order. */
export async function openRound(room: RoomView, text: string): Promise<RoundState> {
  const { members } = room;
  const addressed = parseMentions(text, members);
  const routed =
    !addressed.everyone && addressed.members.length === 0 && members.length > 1
      ? await pickResponders(text, members)
      : undefined;
  return planResponders({ text, members, routed });
}

/**
 * The round of the person's last message, opened again: whoever is asked by
 * it and has not answered it yet. For "Try again": after a member could not
 * answer, after the person stopped the round, or after the page was closed
 * in the middle of it. The message itself is not stored a second time, and a
 * member that has answered does not answer twice.
 */
export async function reopenRound(room: RoomView): Promise<RoundState> {
  let at = room.messages.length - 1;
  while (at >= 0 && room.messages[at].role !== 'user') {
    at--;
  }
  if (at < 0) {
    return { queue: [], turnsLeft: 0 };
  }
  const opened = await openRound(room, room.messages[at].content);
  const since = room.messages.slice(at + 1);
  const spoke = new Set(since.map(m => m.memberId));
  const queue = opened.queue.filter(id => !spoke.has(id));
  // The lines already spoken count against the round's bound, as they did.
  return { queue, turnsLeft: Math.max(queue.length, opened.turnsLeft - since.length) };
}

/** Let the next member in the queue speak, and say who is next after it. */
export async function stepRound(args: {
  supabase: AnySupabaseClient;
  userId: string;
  room: RoomView;
  state: RoundState;
}): Promise<RoundStep> {
  const { supabase, userId, room, state } = args;
  const memberId = state.queue[0];
  const speaker = room.members.find(m => m.id === memberId);
  if (!speaker || state.turnsLeft <= 0) {
    return { message: null, failed: null, state: { queue: [], turnsLeft: state.turnsLeft } };
  }
  const outcome = await speakInRoom({ supabase, userId, room, member: speaker });
  if ('error' in outcome) {
    // A member that cannot answer forfeits its turn; the others still get theirs.
    const rest = nextQueue({ state, speaker, reply: '', members: room.members });
    return {
      message: null,
      failed: { memberId: speaker.id, speaker: speaker.name, error: outcome.error },
      state: rest,
    };
  }
  const next = nextQueue({
    state,
    speaker,
    reply: outcome.message.content,
    members: room.members,
  });
  // A line cut where another member's voice began: that member answers next.
  if (outcome.handoff && next.turnsLeft > 0 && !next.queue.includes(outcome.handoff.id)) {
    next.queue.unshift(outcome.handoff.id);
  }
  // Nobody addressed and turns left: ask whether the exchange is really over
  // (the person asked for a discussion, a question is open, a disagreement
  // stands). One small call, and only where the round would otherwise end.
  if (next.queue.length === 0 && next.turnsLeft > 0 && room.members.length > 1) {
    let at = room.messages.length - 1;
    while (at >= 0 && room.messages[at].role !== 'user') {
      at--;
    }
    const request = at >= 0 ? room.messages[at].content : '';
    const lines = [...room.messages.slice(at + 1), outcome.message].map(m => ({
      speaker: m.speaker ?? 'companion',
      content: m.content,
    }));
    const who = await pickNext({ request, lines, speaker, members: room.members });
    if (who) {
      next.queue.push(who.id);
    }
  }
  return { message: outcome.message, failed: null, state: next };
}
