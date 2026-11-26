/**
 * A message from the person's Telegram, put in their conversation with the Cat.
 *
 * The owner talks to his bots through ONE Telegram chat: the Loki notification
 * bot chat he already linked. Loki receives the message there, finds the
 * person's OrangeCat actor, and hands it over signed
 * (POST /api/integrations/loki/telegram-inbound). From here on it is an
 * ordinary message the person wrote to the Cat, stored the way the send route
 * stores one — the same functions in the same ORDER
 * (features/messaging/api-helpers.server.ts, postConversationMessage):
 *
 *   uploads checked (claimableAttachments) → message written (writeMessage) →
 *   uploads put on it (attachToMessage) → a reply owed (noteCatMention).
 *
 * Only the writer differs: the send route speaks for a signed-in browser
 * session (sendMessage refuses anything else), and nobody is signed in here —
 * the signature on Loki's call is the authorization, so this writes with
 * writeMessage, as the Cat's own replies do. Photos become the same message
 * attachments a phone uploads (startUpload, then the bytes to the signed URL).
 *
 * The message carries `metadata.telegram` (extras.ts TELEGRAM_KEY, a key no
 * client may set): when the Cat answers it, cat-reply.ts sends the answer back
 * (telegram-reply.ts).
 */
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { attachmentSummary } from '@bitbaum/chatkit';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ATTACHMENT_PREVIEW_LABELS } from '@/features/messaging/api-helpers.server';
import { VALIDATION } from '@/features/messaging/lib/constants';
import {
  attachToMessage,
  claimableAttachments,
  startUpload,
} from '@/features/messaging/server/attachments';
import { TELEGRAM_KEY } from '@/features/messaging/server/extras';
import { writeMessage } from '@/features/messaging/server/write-message';
import { fromTable } from '@/lib/supabase/untyped';
import { catConversationWith } from '@/services/cat/cat-dm';
import { CHAT_IMAGE_MAX_COUNT, chatImageSchema } from '@/services/cat/chat-images';
import { ensureCatAccount } from '@/services/mentions/cat-account';
import { noteCatMention } from '@/services/mentions/note-mention';
import type { TelegramMark } from './telegram-reply';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
const EXTENSION: Record<(typeof IMAGE_TYPES)[number], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/** The data URL a photo would be in the Cat chat: the one size and type rule (chat-images.ts). */
function asChatImage(image: { mediaType: string; base64: string }) {
  return chatImageSchema.safeParse({
    name: 'telegram-photo',
    dataUrl: `data:${image.mediaType};base64,${image.base64}`,
  });
}

export const telegramInboundSchema = z
  .object({
    actorId: z.string().guid(),
    text: z.string().max(VALIDATION.MESSAGE_MAX_LENGTH).default(''),
    images: z
      .array(z.object({ mediaType: z.enum(IMAGE_TYPES), base64: z.string().min(1) }))
      .max(CHAT_IMAGE_MAX_COUNT)
      .default([]),
    telegramMessageId: z.number().int(),
    issuedAt: z.string(),
  })
  .refine(body => body.text.trim().length > 0 || body.images.length > 0, {
    message: 'a message needs words or a photo',
  })
  .refine(body => body.images.every(image => asChatImage(image).success), {
    message: 'a photo is not an image the Cat chat takes',
    path: ['images'],
  });

export type TelegramInbound = z.infer<typeof telegramInboundSchema>;

export type TelegramInboundResult =
  | { ok: true; conversationId: string; messageId: string; duplicate: boolean }
  | {
      ok: false;
      code: 'unknown_actor' | 'no_cat' | 'photo_refused' | 'photo_not_stored';
      /** One line for the person in Telegram: Loki shows it as the reason. */
      message: string;
    };

/** The person behind a user actor; null for a group's actor or none. */
async function userOfActor(admin: SupabaseClient, actorId: string): Promise<string | null> {
  const { data } = await fromTable(admin, DATABASE_TABLES.ACTORS)
    .select('user_id')
    .eq('id', actorId)
    .eq('actor_type', 'user')
    .maybeSingle();
  return ((data as { user_id: string | null } | null)?.user_id ?? null) || null;
}

/** The same Telegram message already stored (Loki retried): its id, or null. */
async function alreadyStored(
  admin: SupabaseClient,
  conversationId: string,
  userId: string,
  telegramMessageId: number
): Promise<string | null> {
  const { data } = await fromTable(admin, DATABASE_TABLES.MESSAGES)
    .select('id')
    .eq('conversation_id', conversationId)
    .eq('sender_id', userId)
    .eq(`metadata->${TELEGRAM_KEY}->>message_id`, String(telegramMessageId))
    .limit(1);
  return ((data ?? []) as Array<{ id: string }>)[0]?.id ?? null;
}

/** Store each photo as an upload of this person in this conversation; their ids, in order. */
async function uploadPhotos(
  admin: SupabaseClient,
  userId: string,
  conversationId: string,
  input: TelegramInbound,
  fetchImpl: typeof fetch
): Promise<
  { ok: true; ids: string[] } | { ok: false; code: 'photo_refused' | 'photo_not_stored' }
> {
  const ids: string[] = [];
  for (const [index, image] of input.images.entries()) {
    const bytes = Buffer.from(image.base64, 'base64');
    const name = `telegram-${input.telegramMessageId}-${index + 1}.${EXTENSION[image.mediaType]}`;
    const started = await startUpload(admin, userId, {
      conversationId,
      name,
      mimeType: image.mediaType,
      bytes: bytes.length,
    });
    if (!started.ok) {
      return { ok: false, code: 'photo_refused' };
    }
    // storage-api's signed-upload contract, as the Messenger sends it.
    const form = new FormData();
    form.append('cacheControl', '31536000');
    form.append('', new Blob([new Uint8Array(bytes)], { type: image.mediaType }), name);
    const put = await fetchImpl(started.upload.url, {
      method: 'PUT',
      headers: { 'x-upsert': 'false' },
      body: form,
    }).catch(() => null);
    if (!put?.ok) {
      return { ok: false, code: 'photo_not_stored' };
    }
    ids.push(started.attachment.id);
  }
  return { ok: true, ids };
}

/**
 * Store a Telegram message as the person's message to the Cat and owe it a reply.
 * Throws only when the message itself cannot be written (writeMessage).
 */
export async function receiveTelegramMessage(
  admin: SupabaseClient,
  input: TelegramInbound,
  opts: { fetchImpl?: typeof fetch } = {}
): Promise<TelegramInboundResult> {
  const userId = await userOfActor(admin, input.actorId);
  if (!userId) {
    return {
      ok: false,
      code: 'unknown_actor',
      message: 'OrangeCat does not know the account this Loki account is connected to.',
    };
  }
  const cat = await ensureCatAccount(admin);
  if (!cat || cat.id === userId) {
    return {
      ok: false,
      code: 'no_cat',
      message: 'The Cat is not available on OrangeCat right now.',
    };
  }
  const conversationId = await catConversationWith(admin, cat.id, userId);

  const earlier = await alreadyStored(admin, conversationId, userId, input.telegramMessageId);
  if (earlier) {
    return { ok: true, conversationId, messageId: earlier, duplicate: true };
  }

  const uploaded = await uploadPhotos(
    admin,
    userId,
    conversationId,
    input,
    opts.fetchImpl ?? fetch
  );
  if (!uploaded.ok) {
    return {
      ok: false,
      code: uploaded.code,
      message:
        uploaded.code === 'photo_refused'
          ? 'OrangeCat could not take this photo (too large, or over your storage).'
          : 'OrangeCat could not store this photo. Send it again in a moment.',
    };
  }
  const claim = await claimableAttachments(admin, userId, conversationId, uploaded.ids);
  if (!claim.ok) {
    return {
      ok: false,
      code: 'photo_not_stored',
      message: 'OrangeCat could not store this photo. Send it again in a moment.',
    };
  }

  const kinds = claim.rows.map(row => row.kind);
  const content = input.text.trim();
  const mark: TelegramMark = { actor_id: input.actorId, message_id: input.telegramMessageId };
  const messageId = await writeMessage(admin, {
    conversationId,
    senderId: userId,
    content,
    type: kinds.length > 0 ? 'image' : 'text',
    metadata: { [TELEGRAM_KEY]: mark },
    preview: content ? undefined : attachmentSummary(kinds, ATTACHMENT_PREVIEW_LABELS),
  });
  await attachToMessage(admin, userId, messageId, claim.rows);
  await noteCatMention(admin, {
    conversationId,
    messageId,
    senderId: userId,
    content,
    hasMedia: claim.rows.length > 0,
  });
  return { ok: true, conversationId, messageId, duplicate: false };
}
