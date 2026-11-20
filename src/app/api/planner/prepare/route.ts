/**
 * What to do before something in the calendar.
 *
 * POST /api/planner/prepare — { title, day, time?, location?, today } →
 *      { todos: [{ title, day }] }: a few to-dos that get the person ready,
 *      each due between today and the entry's day. Nothing is saved: the
 *      person keeps the ones they want through the ordinary task add.
 *
 * The body is services/planner/prepare.ts.
 */

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiInternalError,
  apiRateLimited,
  apiServiceUnavailable,
  apiSuccess,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { suggestPrep } from '@/services/planner/prepare';
import { logger } from '@/utils/logger';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const prepareSchema = z.object({
  title: z.string().trim().min(1).max(200),
  day: z.string().regex(DAY),
  time: z.string().trim().max(40).optional().nullable(),
  location: z.string().trim().max(200).optional().nullable(),
  today: z.string().regex(DAY),
});

export const POST = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const rl = await rateLimitWriteAsync(request.user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }
    const parsed = prepareSchema.safeParse(await (request as NextRequest).json());
    if (!parsed.success) {
      return apiBadRequest('Say which calendar entry to prepare for.');
    }
    const { today, ...entry } = parsed.data;
    const todos = await suggestPrep(entry, today);
    if (todos === null) {
      return apiServiceUnavailable(
        'No suggestions just now. Try again in a minute, or ask your Cat.'
      );
    }
    return apiSuccess({ todos }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    logger.error('prepare suggestions failed', error, 'PlannerPrepareAPI');
    return apiInternalError('Suggestions could not be made just now');
  }
});
