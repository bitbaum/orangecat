/**
 * POST /api/ai/writing/compose — AI-first writing: the writer's pile (thoughts,
 * speech, a pasted chat, links, documents, pictures) becomes one illustrated,
 * cited article. Thin wrapper over the writing-compose service; auth +
 * write-tier rate limit. Long text is fitted, never refused.
 */

import type { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { COMPOSE_LIMITS } from '@bitbaum/writingkit';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { webUrl } from '@/lib/validation/base';
import { apiInvalidInput, promptText } from '@/lib/api/ai-input';
import { createRateLimitResponse, rateLimitWriteAsync } from '@/lib/rate-limit';
import { apiError, apiInternalError, apiSuccess } from '@/lib/api/standardResponse';
import { composeFromPile, toPileItems } from '@/services/cat/writing-compose';
import { logger } from '@/utils/logger';

const itemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('text'),
    text: promptText(COMPOSE_LIMITS.pile),
    spoken: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('link'),
    url: webUrl({ message: 'A link must be a web address starting with http:// or https://.' }),
  }),
  z.object({
    kind: z.literal('document'),
    name: z.string().trim().min(1).max(200),
    text: promptText(COMPOSE_LIMITS.pile),
  }),
  z.object({
    kind: z.literal('image'),
    src: webUrl({ message: 'A picture must be a web address starting with https://.' }),
    description: z.string().trim().max(300).optional(),
  }),
]);

const bodySchema = z.object({ items: z.array(itemSchema).min(1).max(40) });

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
      return apiInvalidInput(parsed.error, raw, { items: 'Your material' });
    }

    const outcome = await composeFromPile(supabase, user.id, toPileItems(parsed.data.items));
    if (!outcome.ok) {
      return apiError(outcome.problem, 'COMPOSE_UNAVAILABLE', 503, {
        failed: outcome.failed,
      }) as NextResponse;
    }
    return apiSuccess(outcome.article) as NextResponse;
  } catch (error) {
    logger.error('writing/compose failed', error, 'WritingAPI');
    return apiInternalError(
      'Could not write the article right now. Your material is kept: try again.'
    );
  }
});
