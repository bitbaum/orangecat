/**
 * POST /api/integrations/loki/telegram-inbound
 *
 * Loki hands over a message a person sent from their linked Telegram chat
 * (Loki's notification bot). Signed by Loki on the shared rail
 * (`x-loki-signature`, services/loki/signed-inbound.ts) with an `issuedAt`
 * no older than five minutes. The message is stored as the person's message
 * to the Cat and a reply is owed (services/loki/telegram-inbound.ts); the
 * Cat's answer goes back to Telegram from cat-reply.ts.
 *
 * Answers 202 with the conversation id: the answer comes later. The mention
 * worker is run right after the response — the same atomic claim the
 * every-minute cron uses, so the two cannot answer one message twice — and
 * the cron is what still answers if this process dies first.
 */
import { after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { apiError, apiRateLimited, apiSuccess } from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { LOKI_SIGNATURE_HEADER, readSignedLokiBody } from '@/services/loki/signed-inbound';
import { receiveTelegramMessage, telegramInboundSchema } from '@/services/loki/telegram-inbound';
import { runCatMentions } from '@/services/mentions/worker';
import { logger } from '@/utils/logger';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const STATUS_OF = { unknown_actor: 404, no_cat: 503, photo_refused: 422, photo_not_stored: 502 };

export async function POST(request: Request) {
  const raw = await request.text();
  const signed = readSignedLokiBody(
    raw,
    request.headers.get(LOKI_SIGNATURE_HEADER),
    telegramInboundSchema
  );
  if (!signed.ok) {
    return apiError(signed.error, 'LOKI_RAIL_REFUSED', signed.status);
  }

  // The same write budget a person's own sends have, keyed on the actor.
  const limit = await rateLimitWriteAsync(`telegram:${signed.data.actorId}`);
  if (!limit.success) {
    return apiRateLimited(
      'Too many messages at once. Send the next one in a minute.',
      retryAfterSeconds(limit)
    );
  }

  const admin = createAdminClient();
  try {
    const result = await receiveTelegramMessage(admin, signed.data);
    if (!result.ok) {
      return apiError(result.message, result.code.toUpperCase(), STATUS_OF[result.code]);
    }
    if (!result.duplicate) {
      after(() =>
        runCatMentions(admin).catch(error =>
          logger.error(
            'Cat mention run after a Telegram message failed',
            { error },
            'TelegramBridge'
          )
        )
      );
    }
    return apiSuccess(
      { conversationId: result.conversationId, messageId: result.messageId },
      { status: 202 }
    );
  } catch (error) {
    logger.error('A Telegram message could not be stored', { error }, 'TelegramBridge');
    return apiError('OrangeCat could not store the message. Send it again in a moment.');
  }
}
