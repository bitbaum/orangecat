/**
 * POST /api/ai-assistants/fleet/[slug]/ask — one line from a fleet bot, one to one.
 *
 * The conversation lives in the person's browser (the product on the far
 * side keeps nothing either; see Diplodoctor's /api/ask) — this route only
 * carries it there over the shared contract and brings the answer back, so
 * the browser's connect-src stays 'self'.
 */

import type { NextRequest } from 'next/server';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiBadRequest, apiNotFound, apiRateLimited, apiSuccess } from '@/lib/api/standardResponse';
import { applyRateLimitHeaders, rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { fleetAskSchema, roomErrorResponse } from '@/lib/api/companion-rooms';
import { askFleetBot, fleetBot } from '@/services/companions/rooms/fleet';
import { createServerClient } from '@/lib/supabase/server';
import { afterModel, beforeModel } from '@/services/turn/in-code';

interface RouteContext {
  params: Promise<{ slug: string }>;
}

export const POST = withAuth(async (request: AuthenticatedRequest, context: RouteContext) => {
  const { slug } = await context.params;
  const rl = await rateLimitWriteAsync(request.user.id);
  if (!rl.success) {
    return applyRateLimitHeaders(apiRateLimited('Rate limit exceeded', retryAfterSeconds(rl)), rl);
  }
  const parsed = fleetAskSchema.safeParse(await (request as NextRequest).json());
  if (!parsed.success) {
    return apiBadRequest('Validation failed', parsed.error.flatten());
  }
  const bot = await fleetBot(slug);
  if (!bot) {
    return apiNotFound('Fleet bot not found');
  }
  // What the turn does in code, the same steps as every bot's
  // (services/turn/in-code.ts). A fleet bot lives in another product, so it
  // never reaches the person's calendar, list or mail: it gets a sum, the
  // bitcoin price and "email me this" (to the person's own address).
  const turns = parsed.data.messages;
  const last = turns.at(-1);
  const inCode =
    last?.role === 'user'
      ? await beforeModel(await createServerClient(), {
          userId: request.user.id,
          message: last.content,
          history: turns,
          allowed: () => false,
          writeCalendar: false,
          botName: bot.name,
        })
      : null;
  if (inCode?.done && inCode.fallback) {
    return applyRateLimitHeaders(apiSuccess({ text: inCode.fallback, replies: [] }), rl);
  }
  // A fleet bot is reached as turns, so the note rides on the last one.
  const asked = inCode
    ? [
        ...turns.slice(0, -1),
        { role: 'user' as const, content: `${last!.content}\n\n${inCode.block}` },
      ]
    : turns;
  const answer = await askFleetBot(bot, asked, { signal: request.signal });
  if ('error' in answer) {
    return roomErrorResponse(answer.error);
  }
  const text = await afterModel(request.user.id, inCode, {
    answer: answer.text,
    question: last?.content ?? '',
    botName: bot.name,
  });
  return applyRateLimitHeaders(apiSuccess({ ...answer, text }), rl);
});
