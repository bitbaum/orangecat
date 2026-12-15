/**
 * POST /api/ai/writing/discuss — the author talks with their own article.
 * Returns an editor's answer and, when the answer amounts to one edit, that
 * edit as an instruction. Changes nothing. Auth + write-tier rate limit.
 */

import type { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createRateLimitResponse, rateLimitWriteAsync } from '@/lib/rate-limit';
import { apiBadRequest, apiError, apiInternalError, apiSuccess } from '@/lib/api/standardResponse';
import { discussArticle } from '@/services/cat/writing-discuss';
import { logger } from '@/utils/logger';

const bodySchema = z.object({
  title: z.string().trim().max(1000).optional(),
  text: z.string().trim().min(1).max(200_000),
  focus: z.string().max(20_000).optional(),
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(8000) }))
    .min(1)
    .max(40),
});

const AI_UNAVAILABLE =
  'Cat is busy right now. Try again in a moment, or add your own free Groq key in Settings → AI.';

export const POST = withAuth(async (request: AuthenticatedRequest) => {
  const { user } = request;
  try {
    const rl = await rateLimitWriteAsync(user.id);
    if (!rl.success) {
      return createRateLimitResponse(rl) as NextResponse;
    }
    const parsed = bodySchema.safeParse(await (request as NextRequest).json().catch(() => ({})));
    if (!parsed.success) {
      return apiBadRequest('Ask something about the article first.');
    }
    const answer = await discussArticle(parsed.data);
    if (!answer) {
      return apiError(AI_UNAVAILABLE, 'AI_UNAVAILABLE', 503) as NextResponse;
    }
    return apiSuccess(answer) as NextResponse;
  } catch (error) {
    logger.error('ai/writing/discuss failed', error, 'WritingDiscuss');
    return apiInternalError('Cat could not answer. Try again.');
  }
});
