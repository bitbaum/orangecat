/**
 * POST /api/ai/writing/draft — AI draft of a post or a full article, in the
 * user's voice and grounded in their context. Thin wrapper over the
 * writing-engine; auth + write-tier rate limit.
 */

import type { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createRateLimitResponse, rateLimitWriteAsync } from '@/lib/rate-limit';
import { apiBadRequest, apiError, apiInternalError, apiSuccess } from '@/lib/api/standardResponse';
import { draftArticle, draftPost, draftReply } from '@/services/cat/writing-engine';
import { apiInvalidInput, promptText } from '@/lib/api/ai-input';
import { logger } from '@/utils/logger';

const bodySchema = z.object({
  mode: z.enum(['post', 'article', 'reply']),
  topic: promptText().optional(),
  focus: promptText().optional(),
  // Reply mode: the post being answered + how to engage it.
  parentText: promptText().optional(),
  parentAuthor: z.string().trim().max(120).optional(),
  intent: z.enum(['thoughtful', 'add', 'question', 'agree', 'pushback']).optional(),
});

export const POST = withAuth(async (request: AuthenticatedRequest) => {
  const { user, supabase } = request;
  try {
    const rl = await rateLimitWriteAsync(user.id);
    if (!rl.success) {
      return createRateLimitResponse(rl) as NextResponse;
    }

    const raw: unknown = await (request as NextRequest).json().catch(() => ({}));
    const parsed = bodySchema.safeParse(raw);
    if (!parsed.success) {
      return apiInvalidInput(parsed.error, raw, { topic: 'Your topic', focus: 'Your topic' });
    }

    const { mode, topic, focus, parentText, parentAuthor, intent } = parsed.data;

    if (mode === 'reply' && !parentText) {
      return apiBadRequest('Nothing to reply to — the post text is missing.');
    }

    let draft;
    if (mode === 'article') {
      draft = await draftArticle(supabase, user.id, { topic, focus });
    } else if (mode === 'reply') {
      draft = await draftReply(supabase, user.id, {
        parentText: parentText ?? '',
        parentAuthor,
        intent,
      });
    } else {
      draft = await draftPost(supabase, user.id, { topic, focus });
    }

    if (!draft) {
      return apiError(
        'The AI writer is busy right now. Try again in a moment, or add your own free Groq key in Settings → AI.',
        'AI_UNAVAILABLE',
        503
      ) as NextResponse;
    }
    return apiSuccess({ mode, draft }) as NextResponse;
  } catch (error) {
    logger.error('writing/draft failed', error, 'WritingAPI');
    return apiInternalError('Could not draft that right now. Please try again.');
  }
});
