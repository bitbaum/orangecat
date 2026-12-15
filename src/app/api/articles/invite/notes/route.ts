import type { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createRateLimitResponse, rateLimitWriteAsync } from '@/lib/rate-limit';
import { apiBadRequest, apiError, apiInternalError, apiSuccess } from '@/lib/api/standardResponse';
import { createAdminClient } from '@/lib/supabase/admin';
import { getInvitedArticle } from '@/services/articles/invite-server';
import { writeTimelineReply } from '@/services/timeline/write-timeline-reply';
import { logger } from '@/utils/logger';

const bodySchema = z.object({
  slug: z.string().trim().min(1).max(160),
  invite: z.string(),
  note: z.string().trim().min(1).max(2000),
  anchors: z.array(z.string().max(120)).max(12),
  quote: z.string().max(400),
});

// POST /api/articles/invite/notes { slug, invite, note, anchors, quote }
//
// An invited reader's note on a draft. They cannot write to a private post
// themselves (they cannot see it under row-level security), so the note is
// written here once the key in their link has matched the draft's. It is a
// reply that inherits the draft's "private": the existing rules then show it
// to exactly two accounts, the one that wrote it and the draft's author.
export const POST = withAuth(async (request: AuthenticatedRequest) => {
  const { user } = request;
  try {
    const rl = await rateLimitWriteAsync(user.id);
    if (!rl.success) {
      return createRateLimitResponse(rl) as NextResponse;
    }
    const parsed = bodySchema.safeParse(await (request as NextRequest).json().catch(() => ({})));
    if (!parsed.success) {
      return apiBadRequest('Say what you would change first.');
    }
    const { slug, invite, note, anchors, quote } = parsed.data;

    const article = await getInvitedArticle(slug, invite);
    if (!article) {
      return apiError(
        'This invite link no longer opens the draft. Ask the author for a new one.',
        'INVITE_INVALID',
        404
      ) as NextResponse;
    }

    const id = await writeTimelineReply(createAdminClient(), {
      parentEventId: article.id,
      actorId: user.id,
      description: note,
      metadata: {
        is_user_post: true,
        is_reply: true,
        ...(anchors.length > 0 ? { article_suggestion: { anchors, quote } } : {}),
      },
    });
    if (!id) {
      return apiInternalError('Your note could not be sent. Try again.');
    }
    return apiSuccess({ id }) as NextResponse;
  } catch (error) {
    logger.error('articles/invite/notes failed', error, 'Articles');
    return apiInternalError('Your note could not be sent. Try again.');
  }
});
