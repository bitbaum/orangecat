/**
 * The Cat's answer, back to the Telegram chat the question came from.
 *
 * A person can talk to their Cat from the Telegram chat they linked in Loki:
 * Loki hands the message to OrangeCat (telegram-inbound.ts), which stores it
 * in their conversation with the Cat, marked with where it came from
 * (`metadata.telegram`). When the Cat answers a message carrying that mark,
 * this posts the answer to Loki, signed on the shared rail, and Loki sends it
 * to the person's linked chat with a button back to the conversation.
 *
 * The mark is on the MESSAGE, not the conversation: an answer goes where its
 * question was asked. A question typed in OrangeCat is answered in OrangeCat
 * only, even in a conversation that has also had Telegram messages.
 *
 * Best-effort, and never throws: the answer is already written in Messages,
 * and a Telegram delivery that fails must not undo or fail that.
 */
import { ECOSYSTEM, LOKI_ENDPOINTS } from '@/config/ecosystem';
import { ROUTES } from '@/config/routes';
import { TELEGRAM_KEY } from '@/features/messaging/server/extras';
import { logger } from '@/utils/logger';
import { postSignedToLoki, type SignedPostOptions } from './signed-post';

/** What the inbound route keeps on a message from Telegram. */
export interface TelegramMark {
  /** The OrangeCat actor Loki addressed it to: the reply goes to that actor's chat. */
  actor_id: string;
  message_id: number;
}

/** The mark on a message's metadata, or null for a message typed here. */
export function telegramMarkOf(
  metadata: Record<string, unknown> | null | undefined
): TelegramMark | null {
  const mark = metadata?.[TELEGRAM_KEY];
  if (!mark || typeof mark !== 'object') {
    return null;
  }
  const { actor_id, message_id } = mark as Record<string, unknown>;
  return typeof actor_id === 'string' && actor_id
    ? { actor_id, message_id: typeof message_id === 'number' ? message_id : 0 }
    : null;
}

export function lokiTelegramReplyUrl(): string {
  return (
    process.env.LOKI_TELEGRAM_REPLY_URL ||
    new URL(LOKI_ENDPOINTS.telegramReply, ECOSYSTEM.loki.siteUrl).toString()
  );
}

export function conversationUrl(conversationId: string): string {
  return new URL(
    ROUTES.MESSAGE_CONVERSATION(conversationId),
    ECOSYSTEM.orangeCat.siteUrl
  ).toString();
}

/** Post the Cat's answer to the person's Telegram, through Loki. @returns whether Loki took it. */
export async function sendCatReplyToTelegram(
  input: { mark: TelegramMark; conversationId: string; text: string },
  opts: SignedPostOptions = {}
): Promise<boolean> {
  try {
    const result = await postSignedToLoki(
      lokiTelegramReplyUrl(),
      {
        actorId: input.mark.actor_id,
        text: input.text,
        conversationUrl: conversationUrl(input.conversationId),
        issuedAt: new Date().toISOString(),
      },
      opts
    );
    if (!result.ok) {
      logger.warn(
        'The Cat answered in Messages, but Telegram delivery through Loki failed',
        { conversationId: input.conversationId, status: result.status, error: result.error },
        'TelegramBridge'
      );
    }
    return result.ok;
  } catch (error) {
    logger.warn(
      'The Cat answered in Messages, but Telegram delivery threw',
      {
        conversationId: input.conversationId,
        error: error instanceof Error ? error.message : String(error),
      },
      'TelegramBridge'
    );
    return false;
  }
}
