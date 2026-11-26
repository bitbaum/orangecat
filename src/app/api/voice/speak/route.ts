/**
 * POST /api/voice/speak  { text } → audio/wav
 *
 * One short piece of an answer, read aloud for the Listen button. The browser
 * cuts an answer into pieces (services/voice/speech-pieces) and asks for them
 * one ahead of the one playing (services/voice/listen-speaker).
 *
 * When there is no audio to give, the JSON error carries the reason
 * (services/voice/listen-failure) as `details.reason`: 503 when this server
 * has no Groq key, 502 when Groq refused. The browser then reads with its own
 * voice, and the reason is in the server log for the owner.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { LISTEN_VOICE } from '@/config/listen-voice';
import { apiBadRequest, apiError } from '@/lib/api/standardResponse';
import { withAuth } from '@/lib/api/withAuth';
import { logger } from '@/utils/logger';
import { applyRateLimitHeaders, createRateLimitResponse, rateLimitListen } from '@/lib/rate-limit';
import { LISTEN_FAILURE_EXPLAIN, type ListenFailureReason } from '@/services/voice/listen-failure';
import {
  ListenVoiceError,
  listenVoiceConfigured,
  synthesizeListen,
} from '@/services/voice/listen-voice';

const Body = z.object({ text: z.string().trim().min(1).max(LISTEN_VOICE.maxRequestChars) });

function refused(reason: ListenFailureReason, status: number) {
  return apiError(LISTEN_FAILURE_EXPLAIN[reason], 'LISTEN_UNAVAILABLE', status, { reason });
}

export const POST = withAuth(async request => {
  const rl = await rateLimitListen(request.user.id);
  if (!rl.success) {
    return createRateLimitResponse(rl) as unknown as NextResponse;
  }
  if (!listenVoiceConfigured()) {
    return refused('no-key', 503);
  }

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiBadRequest('Expected { text } of at most a few sentences.');
  }

  try {
    const wav = await synthesizeListen(parsed.data.text, request.signal);
    return applyRateLimitHeaders(
      new NextResponse(wav, {
        headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' },
      }),
      rl
    );
  } catch (err) {
    if (err instanceof ListenVoiceError) {
      // The vendor's own words go to the log, never to the browser.
      logger.error(
        'Listen voice refused',
        { reason: err.reason, detail: err.detail },
        'voice/speak'
      );
      return apiError(LISTEN_FAILURE_EXPLAIN[err.reason], 'LISTEN_UNAVAILABLE', 502, {
        reason: err.reason,
        ...(err.reason === 'terms' ? { fix: LISTEN_VOICE.termsUrl } : {}),
      });
    }
    logger.error('Listen voice failed', err, 'voice/speak');
    return refused('unknown', 502);
  }
});
