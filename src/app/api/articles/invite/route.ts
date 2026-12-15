import type { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createRateLimitResponse, rateLimitWriteAsync } from '@/lib/rate-limit';
import { apiBadRequest, apiError, apiInternalError, apiSuccess } from '@/lib/api/standardResponse';
import { DATABASE_TABLES } from '@/config/database-tables';
import { isInviteKey, newInviteKey } from '@/services/articles/invite-key';
import { logger } from '@/utils/logger';

const bodySchema = z.object({ articleId: z.string().uuid(), enabled: z.boolean() });

type Row = {
  actor_id: string;
  visibility: string | null;
  metadata: Record<string, unknown> | null;
};

// POST /api/articles/invite { articleId, enabled }
//
// The author turns the invite link of their own draft on or off. Runs as the
// author (their session, row-level security), so it can only ever change a
// row they own. Turning it on again keeps the key that is already there, so a
// link already sent keeps working; turning it off deletes the key, and every
// link ever sent stops opening the draft.
export const POST = withAuth(async (request: AuthenticatedRequest) => {
  const { user, supabase } = request;
  try {
    const rl = await rateLimitWriteAsync(user.id);
    if (!rl.success) {
      return createRateLimitResponse(rl) as NextResponse;
    }
    const parsed = bodySchema.safeParse(await (request as NextRequest).json().catch(() => ({})));
    if (!parsed.success) {
      return apiBadRequest('Which draft, and on or off?');
    }
    const { articleId, enabled } = parsed.data;

    const { data: row } = await supabase
      .from(DATABASE_TABLES.TIMELINE_EVENTS)
      .select('actor_id, visibility, metadata')
      .eq('id', articleId)
      .maybeSingle<Row>();
    if (!row || row.actor_id !== user.id) {
      return apiError('Article not found.', 'NOT_FOUND', 404) as NextResponse;
    }
    if (row.visibility !== 'private') {
      return apiBadRequest('Only a draft has an invite link. This article is already released.');
    }

    const metadata = row.metadata ?? {};
    const article = { ...((metadata.article as Record<string, unknown> | undefined) ?? {}) };
    const current = isInviteKey(article.invite_key) ? article.invite_key : null;
    const key = enabled ? (current ?? newInviteKey()) : null;
    if (key) {
      article.invite_key = key;
    } else {
      delete article.invite_key;
    }

    const { error } = await supabase
      .from(DATABASE_TABLES.TIMELINE_EVENTS)
      .update({ metadata: { ...metadata, article } } as never)
      .eq('id', articleId);
    if (error) {
      logger.error('Failed to set a draft invite', { error: error.message }, 'Articles');
      return apiInternalError('The invite link could not be changed. Try again.');
    }
    return apiSuccess({ key }) as NextResponse;
  } catch (error) {
    logger.error('articles/invite failed', error, 'Articles');
    return apiInternalError('The invite link could not be changed. Try again.');
  }
});
