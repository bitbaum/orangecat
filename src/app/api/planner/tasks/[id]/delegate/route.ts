/**
 * POST /api/planner/tasks/[id]/delegate — hand one of your own tasks to one
 * of your own bots: { assistantId }. Answers at once; the bot works after
 * the answer and reports on the task (services/planner/delegate.ts). A bot
 * that is busy takes it when its turn comes.
 */

import { after, type NextRequest } from 'next/server';
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiInternalError,
  apiNotFound,
  apiRateLimited,
  apiSuccess,
} from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { advanceBot } from '@/services/planner/delegate';
import { DELEGATE_REFUSALS, startDelegation } from '@/services/planner/hand-over';
import { logger } from '@/utils/logger';

interface RouteContext {
  params: Promise<{ id: string }>;
}

const schema = z.object({ assistantId: z.string().uuid() });

export const POST = withAuth(async (request: AuthenticatedRequest, context: RouteContext) => {
  const { id } = await context.params;
  const invalid = getValidationError(validateUUID(id, 'task ID'));
  if (invalid) {
    return invalid;
  }
  try {
    const rl = await rateLimitWriteAsync(request.user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }
    const parsed = schema.safeParse(await (request as NextRequest).json());
    if (!parsed.success) {
      return apiBadRequest('Choose one of your bots.');
    }
    const admin = getAdminClient() as unknown as AnySupabaseClient;
    const userId = request.user.id;
    const { assistantId } = parsed.data;
    const started = await startDelegation(admin, userId, id, assistantId);
    if (!started.ok) {
      const message = DELEGATE_REFUSALS[started.refusal];
      return started.refusal === 'task_not_found' || started.refusal === 'bot_not_found'
        ? apiNotFound(message)
        : apiBadRequest(message);
    }
    after(() => advanceBot(admin, userId, assistantId));
    return apiSuccess({ assistantId, botTitle: started.botTitle, state: 'working' as const });
  } catch (error) {
    logger.error('task handover failed', error, 'PlannerTasksAPI');
    return apiInternalError('That task could not be handed over');
  }
});
