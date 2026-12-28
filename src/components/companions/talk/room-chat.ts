/**
 * A group of bots on the shared chat frame (chatkit's ChatApp), the frame the
 * Cat, a person's own bots and the fleet's bots already sit on.
 *
 * A group could not, until chatkit 0.68: one message is answered by several
 * members in turn, each in its own name, and the frame took one answer for
 * one message. It kept a frame of its own, built by hand, and whatever the
 * shared one learned passed it by. Now a transport hands over each member's
 * answer as it lands (`turn.answer`), and a group is one conversation with no
 * others (`single`).
 *
 * The server keeps every line itself (it runs the round and writes what each
 * member said), so `append` writes nothing here: the contract of the Cat's
 * and the bots' stores.
 */

import type { ConversationStore, StoredMessage } from '@bitbaum/chatkit';
import {
  ChatTurnError,
  type ChatSpeaker,
  type ChatTransport,
  type ChatTurn,
} from '@bitbaum/chatkit/react';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import type { RoundState } from '@/services/companions/rooms/plan';
import type { RoomMember, RoomMessage, RoomView } from '@/services/companions/rooms/types';
import { outgoing, shownTurn } from './attachments';
import { nameWithJob } from './format';

interface Envelope<T> {
  success?: boolean;
  data?: T;
  error?: { code?: string; message?: string; details?: { message?: string } };
}

/** What the server answers to a message and to every next turn of its round. */
export interface RoomTurnReply {
  messages: RoomMessage[];
  /**
   * In the answer to a round opened again: every answer the person's message
   * has, in the order spoken. The page shows the ones it does not have yet.
   */
  since?: RoomMessage[];
  failed: { memberId: string; speaker: string; error: { code: string; message?: string } } | null;
  round: RoundState;
}

/** A job longer than this is a sentence: over every line it reads as noise. */
const SPEAKER_JOB_MAX = 24;

/**
 * A member as the thread names it over its lines: "Ada · reads letters". A
 * job that is a whole sentence (a product's own line about itself) is left
 * out there: the name tells the voices apart, the member list has the rest.
 */
export function roomSpeaker(
  members: readonly RoomMember[],
  memberId: string | null,
  name: string
): ChatSpeaker {
  const job = (members.find(m => m.id === memberId)?.job ?? '').trim();
  return {
    name: nameWithJob(name, job.length <= SPEAKER_JOB_MAX ? job : null),
    ...(memberId ? { id: memberId } : {}),
  };
}

/** The stored transcript as the thread shows it. */
export function shownRoomLines(view: RoomView): StoredMessage[] {
  return view.messages.map(line => ({
    id: line.id,
    role: line.role,
    ...shownTurn(line.role, line.content),
    ...(line.role === 'assistant' && line.speaker
      ? { speaker: roomSpeaker(view.members, line.memberId, line.speaker) }
      : {}),
  })) as StoredMessage[];
}

/** Why a member could not answer, in the person's words. */
export function memberFailure(error: { code: string; message?: string }): string {
  switch (error.code) {
    case 'INSUFFICIENT_CREDITS':
      return COMPANION_COPY.room.notEnoughCredits;
    case 'SERVICE_UNAVAILABLE':
      return 'the AI service is not set up here';
    default:
      return error.message || 'something went wrong';
  }
}

/** Read a group with its transcript; null when it is gone or cannot be read. */
export async function fetchRoom(
  roomId: string,
  fetcher: typeof fetch = fetch
): Promise<RoomView | null> {
  const res = await fetcher(API_ROUTES.AI_ASSISTANTS.ROOM(roomId));
  const json = (await res.json().catch(() => ({}))) as Envelope<RoomView>;
  return res.ok && json.data ? json.data : null;
}

/**
 * The group as the one conversation of its chat. `first` is the group as it
 * was loaded for the header: the list and the first opening read that, so
 * opening a group asks the server once. Every later opening reads `again`.
 */
export function roomConversationStore(
  roomId: string,
  first: Promise<RoomView | null>,
  again: () => Promise<RoomView | null> = () => fetchRoom(roomId).catch(() => null)
): ConversationStore {
  let opened = false;
  const summary = (view: RoomView | null) => ({
    id: roomId,
    title: view?.title ?? '',
    updatedAt: view?.messages.at(-1)?.createdAt ?? new Date().toISOString(),
  });
  return {
    list: async () => {
      const view = await first;
      return view ? [summary(view)] : [];
    },
    get: async id => {
      if (id !== roomId) {
        return null;
      }
      const view = await (opened ? again() : first);
      opened = true;
      return view ? { ...summary(view), messages: shownRoomLines(view) } : null;
    },
    create: async () => summary(await first),
    // The server writes every line of a round as it is spoken.
    append: async () => undefined,
    // Renaming and deleting a group are done on its details sheet.
    rename: async () => undefined,
    remove: async () => undefined,
  };
}

async function post(
  url: string,
  body: unknown,
  signal: AbortSignal,
  fetcher: typeof fetch
): Promise<RoomTurnReply> {
  const res = await fetcher(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const json = (await res.json().catch(() => ({}))) as Envelope<RoomTurnReply>;
  if (!res.ok || !json.data) {
    throw new ChatTurnError(
      json.error?.details?.message || json.error?.message || COMPANION_COPY.room.sendFailed
    );
  }
  return json.data;
}

/**
 * One message to a group, and the round it sets off: the server lets one
 * member speak per request and says who is next, so each answer is handed to
 * the thread the moment it lands.
 *
 * "Try again" does not send the message a second time: the server opens the
 * round of the last message again for whoever has not answered it. Only a
 * message that never reached the server is sent anew.
 */
export function roomTransport(
  roomId: string,
  options: {
    /** The members as the page knows them now, for the names over the lines. */
    members: () => readonly RoomMember[];
    /** Who is writing (null: nobody), for the face in the header. */
    onWriting?: (member: RoomMember | null) => void;
    /** A round ended: the list's row has a new last line. */
    onRound?: () => void;
  },
  fetcher: typeof fetch = fetch
): ChatTransport {
  const copy = COMPANION_COPY.talk.room;
  // The person's last message while the page does not know it is stored: it
  // goes again under the same id, and the server keeps it once.
  let unsent: string | null = null;

  const hand = (turn: ChatTurn, reply: RoomTurnReply, shown = -1) => {
    const members = options.members();
    // A round opened again: past the answers the page has, show the rest. One
    // of them may have been finished on the server after the person pressed
    // Stop, and the page never saw it.
    const lines = shown >= 0 && reply.since ? reply.since.slice(shown) : reply.messages;
    for (const line of lines) {
      if (line.role === 'assistant') {
        turn.answer({
          content: line.content,
          speaker: roomSpeaker(members, line.memberId, line.speaker ?? ''),
        });
      }
    }
    if (reply.failed) {
      const { memberId, speaker, error } = reply.failed;
      // A reason that names the member already is the whole sentence.
      const why = memberFailure(error);
      turn.answer({
        content: '',
        failed: true,
        failure: { message: why.startsWith(speaker) ? why : copy.failedTurn(speaker, why) },
        speaker: roomSpeaker(members, memberId, speaker),
      });
    }
  };

  return async turn => {
    try {
      let reply: RoomTurnReply;
      if (turn.retry && unsent === null) {
        reply = await post(
          API_ROUTES.AI_ASSISTANTS.ROOM_TURN(roomId),
          { again: true },
          turn.signal,
          fetcher
        );
      } else {
        unsent = turn.retry && unsent ? unsent : crypto.randomUUID();
        const { content, images } = outgoing(turn.text.trim(), turn.attachments);
        reply = await post(
          API_ROUTES.AI_ASSISTANTS.ROOM_MESSAGES(roomId),
          { id: unsent, content, images },
          turn.signal,
          fetcher
        );
        unsent = null;
      }
      let shown = turn.retry ? turn.answered.filter(a => !a.failed).length : -1;
      for (;;) {
        hand(turn, reply, shown);
        shown = -1;
        const nextId = reply.round.queue[0];
        if (!nextId || turn.signal.aborted) {
          break;
        }
        const members = options.members();
        const next = members.find(m => m.id === nextId) ?? null;
        options.onWriting?.(next);
        if (next) {
          turn.update({
            speaker: roomSpeaker(members, next.id, next.name),
            status: copy.working(next.name),
          });
        }
        reply = await post(
          API_ROUTES.AI_ASSISTANTS.ROOM_TURN(roomId),
          { round: reply.round },
          turn.signal,
          fetcher
        );
      }
    } finally {
      options.onWriting?.(null);
      options.onRound?.();
    }
  };
}
