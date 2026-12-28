/**
 * POST /api/ai-assistants/rooms/[roomId]/turn — the next member of the round speaks.
 *
 * Takes the `round` the last answer handed back, re-checks it against the
 * room (a forged queue cannot seat a stranger), lets one member speak and
 * returns the round that is left. With `again` instead, the round of the
 * person's last message is opened once more for whoever has not answered it. An empty queue is a finished round, 200 with
 * no message, so the client never has to guess whether to call again.
 */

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
import { roomTurnSchema } from '@/lib/api/companion-rooms';
import { sanitizeRound } from '@/services/companions/rooms/plan';
import { answersSoFar, reopenRound, stepRound } from '@/services/companions/rooms/round';
import { inRoomOrder } from '@/services/companions/rooms/order';
import { getRoom } from '@/services/companions/rooms/store';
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
    const parsed = roomTurnSchema.safeParse(await (request as NextRequest).json());
    if (!parsed.success) {
      return apiBadRequest('Validation failed', parsed.error.flatten());
    }
    // In the group's order: "Try again" waits for a line that is still being
    // written before it reads who has answered.
    return await inRoomOrder(roomId, async () => {
      const room = await getRoom(supabase, roomId);
      if (!room) {
        return apiNotFound('Group chat not found');
      }
      const asked = parsed.data;
      const state =
        'again' in asked
          ? sanitizeRound(await reopenRound(room), room.members)
          : sanitizeRound(asked.round, room.members);
      // A round opened again hands back every answer the message has: the
      // page shows the ones it missed (a line finished after Stop).
      const before = 'again' in asked ? answersSoFar(room) : null;
      if (state.queue.length === 0) {
        return apiSuccess({
          messages: [],
          ...(before ? { since: before } : {}),
          failed: null,
          round: { queue: [], turnsLeft: 0 },
        });
      }
      const step = await stepRound({ supabase, userId: user.id, room, state });
      const messages = step.message ? [step.message] : [];
      return applyRateLimitHeaders(
        apiSuccess({
          messages,
          ...(before ? { since: [...before, ...messages] } : {}),
          failed: step.failed,
          round: step.state,
        }),
        rl
      );
    });
  } catch (error) {
    logger.error('room turn failed', error, 'CompanionRoomsAPI');
    return apiInternalError();
  }
});
