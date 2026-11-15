/**
 * PUT /api/ai-assistants/[id]/picture — { picture: { disc } | { url } | null }
 *
 * A bot's picture, by itself: a disc, an upload or one made from words (our
 * own storage only; lib/companions/picture.ts), or null for the disc its name
 * draws. Not the bot's whole PUT: that one fills defaults for what it is not
 * sent, and a picture must change nothing else.
 *
 * Owner only: the update is scoped to the caller's own bot, and RLS answers too.
 */

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { DATABASE_TABLES } from '@/config/database-tables';
import { SITE_ORIGIN } from '@/config/site-origin';
import { pictureChoiceSchema, pictureUrlFor } from '@/lib/companions/picture';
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
import { logger } from '@/utils/logger';

interface RouteContext {
  params: Promise<{ id: string }>;
}

const bodySchema = z.object({ picture: pictureChoiceSchema.nullable() });

export const PUT = withAuth(async (request: AuthenticatedRequest, context: RouteContext) => {
  const { id } = await context.params;
  const invalid = getValidationError(validateUUID(id, 'assistant ID'));
  if (invalid) {
    return invalid;
  }
  const rl = await rateLimitWriteAsync(request.user.id);
  if (!rl.success) {
    return apiRateLimited('Too many changes. Please slow down.', retryAfterSeconds(rl));
  }
  const parsed = bodySchema.safeParse(await (request as NextRequest).json().catch(() => null));
  if (!parsed.success) {
    return apiBadRequest(parsed.error.issues[0]?.message || 'Invalid picture');
  }
  const avatarUrl = parsed.data.picture ? pictureUrlFor(parsed.data.picture, SITE_ORIGIN) : null;
  try {
    const { data, error } = await request.supabase
      .from(DATABASE_TABLES.AI_ASSISTANTS)
      .update({ avatar_url: avatarUrl })
      .eq('id', id)
      .eq('user_id', request.user.id)
      .select('id')
      .maybeSingle();
    if (error) {
      throw error;
    }
    return data ? apiSuccess({ id, avatarUrl }) : apiNotFound('Bot not found');
  } catch (error) {
    logger.error('bot picture save failed', error, 'CompanionPictureAPI');
    return apiInternalError('Failed to save the picture');
  }
});
