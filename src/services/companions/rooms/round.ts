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
 * The round of the person's last message, opened again: whoever is asked in
 * it and has not answered yet. For "Try again": after a member could not
 * answer, after the person stopped the round, or after the page was closed
 * in the middle of it. The message itself is not stored a second time, and a
 * member that has answered does not answer twice.
 *
 * The round is walked through as it went: the members the message asked,
 * then each line that was spoken, which takes its speaker off the list and
 * puts on it whoever that line addressed with @. So a member that another
 * one handed the floor to, and that then could not answer, is asked again
 * (found on the live site, 28 Dec: Try again did nothing for it).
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
  let queue = [...opened.queue];
  for (const line of since) {
    const speaker = room.members.find(m => m.id === line.memberId);
    if (!speaker) {
      continue;
    }
    // It spoke, wherever the list had it: the order a round is opened in is
    // decided anew each time and need not be the order it went in.
    const was = queue.indexOf(speaker.id);
    queue = [speaker.id, ...queue.filter((_, i) => i !== was)];
    queue = nextQueue({
      state: { queue, turnsLeft: Number.MAX_SAFE_INTEGER },
      speaker,
      reply: line.content,
      members: room.members,
    }).queue;
  }
  // The lines already spoken count against the round's bound, as they did;
  // whoever is still owed an answer gets its one turn.
  return { queue, turnsLeft: Math.max(queue.length, opened.turnsLeft - since.length) };
}

/**
 * The answers the person's last message has so far, in the order spoken. A
 * round opened again hands them all back: the page may have missed one that
 * a member finished after the person pressed Stop.
 */
export function answersSoFar(room: RoomView): RoomMessage[] {
  let at = room.messages.length - 1;
  while (at >= 0 && room.messages[at].role !== 'user') {
    at--;
  }
  return room.messages.slice(at + 1).filter(m => m.role === 'assistant');
}

/**
 * Whether the group already holds the person's line with this id: the page
 * sent it before and never heard back (Stop, or the connection dropped).
 */
export function alreadySaid(room: RoomView, id: string | undefined): boolean {
  return Boolean(id) && room.messages.some(m => m.role === 'user' && m.id === id);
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
