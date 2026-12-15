/**
 * POST /api/ai/writing/revise — in-editor AI writing help: transform the
 * author's own article text (improve/continue/tighten/expand/grammar/tone),
 * seed an outline, suggest titles, generate an excerpt, both at once (headline),
 * or plan a picture or chart (media). Thin wrapper over the
 * revise-engine; auth + write-tier rate limit. Never leaks engine internals.
 */

import type { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createRateLimitResponse, rateLimitWriteAsync } from '@/lib/rate-limit';
import { apiBadRequest, apiError, apiInternalError, apiSuccess } from '@/lib/api/standardResponse';
import {
  generateExcerpt,
  instructEdit,
  reviseText,
  suggestTitles,
} from '@/services/cat/writing-revise';
import { apiInvalidInput, promptText } from '@/lib/api/ai-input';
import { planArticleMedia } from '@/services/cat/writing-media';
import { logger } from '@/utils/logger';

const bodySchema = z.object({
  action: z.enum([
    'improve',
    'continue',
    'tighten',
    'expand',
    'grammar',
    'clarify',
    'tone',
    'outline',
    'title',
    'excerpt',
    'headline',
    'media',
    'instruct',
  ]),
  text: z.string().trim().max(100_000).optional(),
  tone: z.enum(['casual', 'formal', 'punchy', 'warm']).optional(),
  title: promptText(1000).optional(),
  topic: promptText().optional(),
  instruction: promptText().optional(),
  /** 'post' (short) vs 'article' (long-form, default) — changes framing + length. */
  kind: z.enum(['post', 'article']).optional(),
});

const AI_UNAVAILABLE =
  'The AI writer is busy right now. Try again in a moment, or add your own free Groq key in Settings → AI.';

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
      return apiInvalidInput(parsed.error, raw, {
        topic: 'Your topic',
        instruction: 'Your instruction',
      });
    }
    const { action, text, tone, title, topic, instruction, kind } = parsed.data;

    // Title suggestions return a list; everything else returns transformed text.
    if (action === 'title') {
      const suggestions = await suggestTitles(supabase, user.id, text ?? '');
      if (!suggestions.length) {
        return apiError(AI_UNAVAILABLE, 'AI_UNAVAILABLE', 503) as NextResponse;
      }
      return apiSuccess({ suggestions }) as NextResponse;
    }

    // Title options and a summary from one tap: the two lines a reader sees first.
    if (action === 'headline') {
      const [suggestions, excerpt] = await Promise.all([
        suggestTitles(supabase, user.id, text ?? ''),
        generateExcerpt(supabase, user.id, text ?? '', title),
      ]);
      if (!suggestions.length && !excerpt) {
        return apiError(AI_UNAVAILABLE, 'AI_UNAVAILABLE', 503) as NextResponse;
      }
      return apiSuccess({ suggestions, excerpt: excerpt ?? '' }) as NextResponse;
    }

    if (action === 'media') {
      const plan = await planArticleMedia(supabase, user.id, { title, body: text ?? '' });
      if (!plan) {
        return apiError(AI_UNAVAILABLE, 'AI_UNAVAILABLE', 503) as NextResponse;
      }
      return apiSuccess({ plan }) as NextResponse;
    }

    if (action === 'excerpt') {
      const result = await generateExcerpt(supabase, user.id, text ?? '', title);
      if (!result) {
        return apiError(AI_UNAVAILABLE, 'AI_UNAVAILABLE', 503) as NextResponse;
      }
      return apiSuccess({ result }) as NextResponse;
    }

    // "Change this" on the reading page: a passage and what the author said.
    if (action === 'instruct') {
      if (!text || !instruction) {
        return apiBadRequest('Say what to change first.');
      }
      const result = await instructEdit(supabase, user.id, { text, instruction, title });
      if (!result) {
        return apiError(AI_UNAVAILABLE, 'AI_UNAVAILABLE', 503) as NextResponse;
      }
      return apiSuccess({ result }) as NextResponse;
    }

    // outline may use `topic`; the rest need `text`.
    if (action !== 'outline' && !text) {
      return apiBadRequest('Nothing to revise — select some text first.');
    }

    const result = await reviseText(supabase, user.id, {
      action,
      text: text ?? '',
      tone,
      title,
      topic,
      instruction,
      kind,
    });
    if (!result) {
      return apiError(AI_UNAVAILABLE, 'AI_UNAVAILABLE', 503) as NextResponse;
    }
    return apiSuccess({ result }) as NextResponse;
  } catch (error) {
    logger.error('writing/revise failed', error, 'WritingAPI');
    return apiInternalError('Could not revise that right now. Please try again.');
  }
});
