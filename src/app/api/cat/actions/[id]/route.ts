/**
 * My Cat Pending Action API
 *
 * Endpoints for confirming or rejecting pending actions.
 *
 * POST /api/cat/actions/[id] - Confirm a pending action
 * DELETE /api/cat/actions/[id] - Reject a pending action
 *
 * Created: 2026-01-21
 * Last Modified: 2026-01-21
 * Last Modified Summary: Initial implementation
 */

import { after, NextRequest } from 'next/server';
import { answerNo, answerYes } from '@/services/cat/answer-waiting';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { advanceBot } from '@/services/planner/delegate';
import { logger } from '@/utils/logger';
import {
  apiSuccess,
  apiBadRequest,
  apiConflict,
  apiInternalError,
  apiRateLimited,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { validateUUID, getValidationError } from '@/lib/api/validation';
import { apiNotFound } from '@/lib/api/standardResponse';
import { getUserActorId } from '@/domain/actors';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/cat/actions/[id]
 * Confirm and execute a pending action
 */
export const POST = withAuth(async (request: AuthenticatedRequest, context: RouteParams) => {
  const { id: pendingActionId } = await context.params;
  const idValidation = getValidationError(validateUUID(pendingActionId, 'action ID'));
  if (idValidation) {
    return idValidation;
  }

  const { user, supabase } = request;
  try {
    const rl = await rateLimitWriteAsync(user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }

    // Get user's actor ID
    const actorId = await getUserActorId(supabase, user.id);
    if (!actorId) {
      return apiNotFound('Actor not found');
    }

    const admin = getAdminClient() as unknown as AnySupabaseClient;
    const { result, bots } = await answerYes(
      { supabase, admin, userId: user.id },
      actorId,
      pendingActionId
    );
    // A bot that waited for this goes on, after the person has their answer.
    after(() => Promise.all(bots.map(bot => advanceBot(admin, user.id, bot))));

    if (result.success) {
      return apiSuccess(result);
    } else {
      return apiBadRequest(result.error);
    }
  } catch (error) {
    logger.error('Confirm pending action error', error, 'CatActionsAPI');
    return apiInternalError('Failed to confirm action');
  }
});

/**
 * DELETE /api/cat/actions/[id]
 * Reject a pending action
 */
export const DELETE = withAuth(async (request: AuthenticatedRequest, context: RouteParams) => {
  const { id: pendingActionId } = await context.params;
  const idValidation = getValidationError(validateUUID(pendingActionId, 'action ID'));
  if (idValidation) {
    return idValidation;
  }

  const { user, supabase } = request;
  try {
    const rl = await rateLimitWriteAsync(user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }

    // Get optional rejection reason from body (max 500 chars)
    let reason: string | undefined;
    try {
      const body = await (request as NextRequest).json();
      if (typeof body.reason === 'string') {
        reason = body.reason.slice(0, 500) || undefined;
      }
    } catch {
      // Body is optional
    }

    const admin = getAdminClient() as unknown as AnySupabaseClient;
    const counted = await answerNo({ supabase, admin, userId: user.id }, pendingActionId, reason);
    if (!counted) {
      return apiConflict('This was answered already or is too old, so your no changed nothing.');
    }

    return apiSuccess({ rejected: true });
  } catch (error) {
    logger.error('Reject pending action error', error, 'CatActionsAPI');
    return apiInternalError('Failed to reject action');
  }
});
