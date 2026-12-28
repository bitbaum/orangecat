/**
 * The room routes' shared pieces: the request shapes and the one mapping
 * from a room error to an HTTP answer, so four routes do not each carry a
 * copy of the switch.
 */

import { CHAT_IMAGE_MAX_COUNT, chatImageSchema } from '@/services/cat/chat-images';
import { z } from 'zod';
import type { NextResponse } from 'next/server';
import { pictureChoiceSchema } from '@/lib/companions/picture';
import { isFleetBotSlug } from '@/config/fleet-bots';
import { AI_MESSAGE_MAX_CHARS } from '@/lib/validation/ai';
import {
  MAX_BOT_TURNS,
  MAX_ROOM_MEMBERS,
  MIN_ROOM_MEMBERS,
} from '@/services/companions/rooms/plan';
import type { RoomTurnError } from '@/services/companions/rooms/types';
import {
  apiError,
  apiInternalError,
  apiNotFound,
  apiRateLimited,
  apiServiceUnavailable,
} from './standardResponse';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const ROOM_TITLE_MAX = 100;

export const roomMemberSchema = z.union([
  z.object({ assistantId: z.string().guid() }),
  z.object({ fleetSlug: z.string().refine(isFleetBotSlug, 'Unknown fleet bot') }),
]);

export const newRoomSchema = z.object({
  title: z.string().trim().max(ROOM_TITLE_MAX).optional().nullable(),
  members: z
    .array(roomMemberSchema)
    .min(MIN_ROOM_MEMBERS, `A group chat needs at least ${MIN_ROOM_MEMBERS} bots`)
    .max(MAX_ROOM_MEMBERS, `A group chat holds at most ${MAX_ROOM_MEMBERS} bots`),
});

/**
 * What a room's owner may change: its name, its face, or both. The face is
 * a disc, an upload or a made picture (lib/companions/picture.ts; the server
 * writes the URL), or null to wear the members' faces again.
 */
export const updateRoomSchema = z
  .object({
    title: z.string().trim().min(1).max(ROOM_TITLE_MAX).optional(),
    face: pictureChoiceSchema.nullable().optional(),
  })
  .refine(v => v.title !== undefined || v.face !== undefined, 'Nothing to change');

export const roundStateSchema = z.object({
  queue: z.array(z.string()).max(MAX_BOT_TURNS),
  turnsLeft: z.number().int().min(0).max(MAX_BOT_TURNS),
});

export const roomMessageSchema = z.object({
  /**
   * The line's id, made by the page. A message that comes a second time with
   * the same id (the page never heard that the first one arrived) is not
   * stored twice: the round it opened goes on where it stood.
   */
  id: z.string().regex(UUID).optional(),
  content: z.string().trim().min(1).max(AI_MESSAGE_MAX_CHARS),
  /** Photos on this line — the Cat's wire shape (services/cat/chat-images.ts). */
  images: z.array(chatImageSchema).max(CHAT_IMAGE_MAX_COUNT).optional(),
});

/**
 * The next turn: the round the last answer handed back, or `again` for the
 * round of the person's last message opened once more (Try again after a
 * member failed, a stopped round or a reload).
 */
export const roomTurnSchema = z.union([
  z.object({ round: roundStateSchema }),
  z.object({ again: z.literal(true) }),
]);

export const fleetAskSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(AI_MESSAGE_MAX_CHARS),
      })
    )
    .min(1)
    .max(20),
});

/** A room error as the HTTP answer the one-to-one messages route gives for the same case. */
export function roomErrorResponse(error: RoomTurnError): NextResponse {
  switch (error.code) {
    case 'NOT_FOUND':
      return apiNotFound(error.message);
    case 'RATE_LIMITED':
      return apiRateLimited(error.message);
    case 'SERVICE_UNAVAILABLE':
      return apiServiceUnavailable('AI service not configured');
    case 'INSUFFICIENT_CREDITS':
      return apiError('Insufficient credits', 'INSUFFICIENT_CREDITS', 402, {
        currentBalance: error.currentBalance,
        requiredAmount: error.requiredAmount,
        shortfall: error.shortfall,
      });
    case 'AI_ERROR':
      return apiError('Failed to generate AI response', 'AI_ERROR', 502, {
        message: error.message,
      });
    case 'DB_ERROR':
      return apiInternalError(error.message);
  }
}
