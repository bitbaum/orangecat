/**
 * POST /api/ai-assistants/rooms/[roomId]/messages — the person says something.
 *
 * Stores the line (once: a line that comes again with the same id is the same
 * line), decides who answers (the members addressed with @, or the
 * router's pick), lets the FIRST of them speak, and hands back the rest of
 * the round as `round` for /turn. One bot line per request, on purpose: see
 * services/companions/rooms/round.ts.
 */

import { storeChatImages } from '@/services/cat/chat-image-store';
import { withImageRefs } from '@/lib/chat/attachment-tags';
import type { NextRequest } from 'next/server';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiInternalError,
  apiNotFound,
  apiRateLimited,
  apiSuccess,
} from '@/lib/api/standardResponse';
import { applyRateLimitHeaders, rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { roomMessageSchema } from '@/lib/api/companion-rooms';
import {
  alreadySaid,
  answersSoFar,
  openRound,
  reopenRound,
  stepRound,
} from '@/services/companions/rooms/round';
import { inRoomOrder } from '@/services/companions/rooms/order';
import { sanitizeRound } from '@/services/companions/rooms/plan';
import { appendRoomMessage, getRoom } from '@/services/companions/rooms/store';
import { logger } from '@/utils/logger';

interface RouteContext {
  params: Promise<{ roomId: string }>;
}

export const POST = withAuth(async (request: AuthenticatedRequest, context: RouteContext) => {
  const { roomId } = await context.params;
  const invalid = getValidationError(validateUUID(roomId, 'room ID'));
  if (invalid) {
    return invalid;
  }
  const { user, supabase } = request;
  try {
    const rl = await rateLimitWriteAsync(user.id);
    if (!rl.success) {
      return applyRateLimitHeaders(
        apiRateLimited('Rate limit exceeded', retryAfterSeconds(rl)),
        rl
      );
    }
    const parsed = roomMessageSchema.safeParse(await (request as NextRequest).json());
    if (!parsed.success) {
      return apiBadRequest('Validation failed', parsed.error.flatten());
    }
    // In the group's order: a message sent again waits for the first one's
    // answer to be stored before it reads who has answered.
    return await inRoomOrder(roomId, async () => {
      const room = await getRoom(supabase, roomId);
      if (!room) {
        return apiNotFound('Group chat not found');
      }
      const { id, content, images } = parsed.data;
      if (alreadySaid(room, id)) {
        // The same line a second time: stored once, its round goes on.
        const state = sanitizeRound(await reopenRound(room), room.members);
        const before = answersSoFar(room);
        const step = await stepRound({ supabase, userId: user.id, room, state });
        const messages = step.message ? [step.message] : [];
        return applyRateLimitHeaders(
          apiSuccess({
            messages,
            // Every answer the line has: the page shows the ones it missed.
            since: [...before, ...messages],
            failed: step.failed,
            round: step.state,
          }),
          rl
        );
      }
      // A photo's pixels are stored once and read back by each member's turn.
      const refs = images?.length ? await storeChatImages(user.id, images) : [];
      const userMessage = await appendRoomMessage(supabase, room.id, {
        id,
        role: 'user',
        content: withImageRefs(
          content,
          refs.filter((r): r is string => Boolean(r))
        ),
      });
      room.messages.push(userMessage);
      const opened = await openRound(room, content);
      const step = await stepRound({ supabase, userId: user.id, room, state: opened });
      return applyRateLimitHeaders(
        apiSuccess({
          messages: [userMessage, ...(step.message ? [step.message] : [])],
          failed: step.failed,
          round: step.state,
        }),
        rl
      );
    });
  } catch (error) {
    logger.error('room message failed', error, 'CompanionRoomsAPI');
    return apiInternalError();
  }
});
