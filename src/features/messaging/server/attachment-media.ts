/**
 * What a model can take in of a message's photos and voice notes.
 *
 * A bot or the Cat asked about a message used to read its words only: a photo
 * was nothing and a voice note was skipped. Here a voice note becomes its
 * transcript, made once and kept on its row (`message_attachments.transcript`),
 * and a photo becomes an image part, shrunk to what a vision model reads.
 *
 * Who pays for a transcript is whoever asked: their own Groq or OpenAI key
 * first (both have a speech endpoint; the other providers a person can save do
 * not), otherwise the shared speech key counted against their free allowance.
 * A transcript is made once, so the second person to ask is not charged.
 *
 * This file reaches a model (speech). Only the answering paths import it
 * (./bot-answer.ts, services/mentions/cat-reply.ts, the transcript route), never
 * a message loader: no GET may be able to reach a model.
 */

import {
  looksLikeSilence,
  speechChain,
  speechConfigured,
  transcribe,
  type Link,
} from '@bitbaum/ai-kit';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES, STORAGE_BUCKETS } from '@/config/database-tables';
import { fromTable } from '@/lib/supabase/untyped';
import { createApiKeyService } from '@/services/ai/api-key-service';
import { AI_APP } from '@/services/ai/usage-events';
import {
  CHAT_IMAGE_MAX_DATA_URL_CHARS,
  CHAT_IMAGE_MAX_EDGE_PX,
  type ChatImage,
} from '@/services/cat/chat-images';
import { logger } from '@/utils/logger';

const BUCKET = STORAGE_BUCKETS.MESSAGE_ATTACHMENTS;
const TABLE = DATABASE_TABLES.MESSAGE_ATTACHMENTS;

/** Photos one answer is shown. Every image is input a model is paid for. */
export const MAX_IMAGES_PER_ANSWER = 4;

/** A voice note longer than this is not sent to a speech model (ten minutes). */
const MAX_TRANSCRIBE_MS = 10 * 60 * 1000;

/** Groq's limit is 25 MB; a voice message is a fraction of that. */
const MAX_TRANSCRIBE_BYTES = 24 * 1024 * 1024;

/** Per link, so one stalled vendor costs one budget, not the whole answer. */
const SPEECH_TIMEOUT_MS = 30_000;

export interface MediaRow {
  id: string;
  message_id: string | null;
  uploader_id: string;
  kind: string;
  name: string;
  mime_type: string;
  bytes: number;
  duration_ms: number | null;
  storage_path: string;
  transcript: string | null;
  transcribed_at: string | null;
}

const MEDIA_COLUMNS =
  'id, message_id, uploader_id, kind, name, mime_type, bytes, duration_ms, storage_path, transcript, transcribed_at';

/** Speech endpoints a person's own key opens, by the provider names Settings → AI saves. */
const OWN_SPEECH: Record<string, { baseUrl: string; models: string[] }> = {
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    models: ['whisper-large-v3-turbo', 'whisper-large-v3'],
  },
  openai: { baseUrl: 'https://api.openai.com/v1', models: ['whisper-1'] },
};

const OWN_KEY_ENV = 'OC_OWN_SPEECH_KEY';

/**
 * The speech links for this person's own key, first of their saved keys that
 * has a speech endpoint. Pure, for the test.
 */
export function ownSpeechChain(
  keys: ReadonlyArray<{ provider: string; key: string }>
): { chain: Link[]; env: Record<string, string> } | null {
  const own = keys.find(k => k.key && OWN_SPEECH[k.provider]);
  if (!own) {
    return null;
  }
  const speech = OWN_SPEECH[own.provider];
  const provider = {
    id: own.provider,
    baseUrl: speech.baseUrl,
    keyEnv: OWN_KEY_ENV,
    models: [...speech.models],
    dailyTokens: 0,
    // A reader's key: no shared cooldown or health record is kept for it.
    byok: true,
  };
  return {
    chain: speech.models.map(model => ({ provider, model })),
    env: { [OWN_KEY_ENV]: own.key },
  };
}

/** "0:12", "3:05": a voice note's length as a person says it. */
function clock(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** What a voice note reads as to a model, or a photo without words. */
export function mediaNote(
  row: Pick<MediaRow, 'kind' | 'name' | 'duration_ms' | 'transcript'>
): string {
  if (row.kind === 'audio') {
    const length = row.duration_ms ? ` ${clock(row.duration_ms)}` : '';
    const words = row.transcript?.trim();
    return words
      ? `[Voice message${length}: "${words}"]`
      : `[Voice message${length}, not transcribed]`;
  }
  if (row.kind === 'image') {
    return '[Photo]';
  }
  if (row.kind === 'video') {
    return '[Video]';
  }
  return `[File: ${row.name}]`;
}

/** The media on these messages, in the order sent, grouped by message. */
export async function mediaOfMessages(
  admin: SupabaseClient,
  messageIds: readonly string[]
): Promise<Map<string, MediaRow[]>> {
  const grouped = new Map<string, MediaRow[]>();
  const ids = [...new Set(messageIds.filter(Boolean))];
  if (ids.length === 0) {
    return grouped;
  }
  const { data, error } = await fromTable(admin, TABLE)
    .select(MEDIA_COLUMNS)
    .in('message_id', ids)
    .is('removed_at', null)
    .order('created_at', { ascending: true });
  if (error) {
    logger.warn('Could not read message media', { error: error.message }, 'AttachmentMedia');
    return grouped;
  }
  for (const row of (data ?? []) as MediaRow[]) {
    if (!row.message_id) {
      continue;
    }
    const list = grouped.get(row.message_id) ?? [];
    list.push(row);
    grouped.set(row.message_id, list);
  }
  return grouped;
}

export type TranscribeOutcome =
  | { ok: true; text: string }
  | { ok: false; reason: 'not_audio' | 'too_long' | 'limit' | 'unavailable' | 'failed' };

/**
 * The words of a voice note, made once and kept.
 *
 * `payerId` is whoever asked for them: their own speech key, else their free
 * allowance on the shared key. An empty string is a real answer (nothing was
 * heard) and is kept too, so silence is not sent to a model twice.
 */
export async function transcribeAttachment(
  admin: SupabaseClient,
  row: MediaRow,
  payerId: string,
  options: {
    /**
     * Not counted against the free allowance: listening for a name a voice
     * message opens with, in a conversation that has a bot in it. Whisper
     * costs a fraction of a cent a minute; taking a person's daily allowance
     * for a message they sent a friend would be a charge nobody agreed to.
     */
    uncounted?: boolean;
  } = {}
): Promise<TranscribeOutcome> {
  if (row.kind !== 'audio') {
    return { ok: false, reason: 'not_audio' };
  }
  if (row.transcribed_at !== null && row.transcript !== null) {
    return { ok: true, text: row.transcript };
  }
  if ((row.duration_ms ?? 0) > MAX_TRANSCRIBE_MS || row.bytes > MAX_TRANSCRIBE_BYTES) {
    return { ok: false, reason: 'too_long' };
  }

  const keys = createApiKeyService(admin);
  const own = ownSpeechChain(
    await keys.listDecryptedKeysOrdered(payerId).catch(() => [] as never[])
  );
  if (!own) {
    if (!speechConfigured(process.env)) {
      return { ok: false, reason: 'unavailable' };
    }
    if (!options.uncounted) {
      const usage = await keys.checkPlatformUsage(payerId);
      if (!usage.can_use_platform) {
        return { ok: false, reason: 'limit' };
      }
    }
  }

  const { data: blob, error } = await admin.storage.from(BUCKET).download(row.storage_path);
  if (error || !blob) {
    logger.warn('Could not read a voice note', { id: row.id }, 'AttachmentMedia');
    return { ok: false, reason: 'failed' };
  }

  let text: string;
  try {
    const result = await transcribe({
      audio: blob,
      // Whisper reads the container from the name: ".m4a" or ".webm" as sent.
      filename: row.name || 'voice.m4a',
      chain: own ? own.chain : speechChain(),
      ...(own ? { env: { ...process.env, ...own.env } } : {}),
      app: process.env.AI_APP_ID?.trim() || AI_APP,
      feature: 'voice-message',
      timeoutMs: SPEECH_TIMEOUT_MS,
    });
    text = looksLikeSilence(result.text) ? '' : result.text.trim();
  } catch (failure) {
    logger.warn(
      'Could not transcribe a voice note',
      { id: row.id, error: failure instanceof Error ? failure.message.slice(0, 200) : 'unknown' },
      'AttachmentMedia'
    );
    return { ok: false, reason: 'failed' };
  }

  if (!own && !options.uncounted) {
    await keys.incrementPlatformUsage(payerId, 1, 0);
  }
  const { error: saveError } = await fromTable(admin, TABLE)
    .update({ transcript: text, transcribed_at: new Date().toISOString() })
    .eq('id', row.id);
  if (saveError) {
    logger.warn('Could not keep a transcript', { id: row.id }, 'AttachmentMedia');
  }
  row.transcript = text;
  row.transcribed_at = new Date().toISOString();
  return { ok: true, text };
}

/** What a bot or the Cat says for a voice message it could not hear. */
export function unheardWords(reason: Exclude<TranscribeOutcome, { ok: true }>['reason']): string {
  switch (reason) {
    case 'limit':
      return "You have used today's free AI allowance, so I could not listen to that voice message. Type it, or add your own Groq or OpenAI key in Settings → AI.";
    case 'too_long':
      return 'That voice message is longer than I can listen to. Send a shorter one, or type it.';
    default:
      return 'I could not hear that voice message just now. Send it again in a moment, or type it.';
  }
}

/** A photo from the bucket as a data URL a vision model reads, or null. */
async function imageOf(admin: SupabaseClient, row: MediaRow): Promise<ChatImage | null> {
  const { data: blob, error } = await admin.storage.from(BUCKET).download(row.storage_path);
  if (error || !blob) {
    return null;
  }
  let bytes: Buffer = Buffer.from(await blob.arrayBuffer());
  let type = row.mime_type || blob.type || 'image/jpeg';
  try {
    // A phone photo is several megabytes; a vision model reads about 1.5k
    // pixels on the long edge. Shrinking is cheaper for every model and keeps
    // the image under the size a request will carry.
    const sharp = (await import('sharp')).default;
    bytes = await sharp(bytes)
      .rotate()
      .resize(CHAT_IMAGE_MAX_EDGE_PX, CHAT_IMAGE_MAX_EDGE_PX, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 82 })
      .toBuffer();
    type = 'image/jpeg';
  } catch {
    // An image sharp cannot read (a GIF frame, an odd format) goes as it is,
    // if it is small enough.
  }
  const dataUrl = `data:${type};base64,${bytes.toString('base64')}`;
  return dataUrl.length <= CHAT_IMAGE_MAX_DATA_URL_CHARS ? { name: row.name, dataUrl } : null;
}

export interface MediaForAgent {
  /** Photos of the asked-about messages, newest message first, capped. */
  images: ChatImage[];
  /** messageId → what its files read as ("[Voice message 0:12: "…"]"). */
  notes: Map<string, string>;
  /** Voice notes of the focus that could not be heard, and why. */
  unheard: Array<{ messageId: string; reason: Exclude<TranscribeOutcome, { ok: true }>['reason'] }>;
  /** The words of the focus messages' voice notes, by message. */
  spoken: Map<string, string>;
}

/**
 * What a bot or the Cat is given of the messages it was asked about.
 *
 * `focus` are the messages the question is about (the one that asked, and
 * the one it replies to): their voice notes are transcribed if they are not
 * yet, and their photos are shown. Every other message in `window` reads
 * only what is already known: a kept transcript, or "[Photo]". Nothing in
 * the wider window is sent to a model just because it is there.
 */
export async function mediaForAgent(
  admin: SupabaseClient,
  params: { window: readonly string[]; focus: readonly string[]; payerId: string }
): Promise<MediaForAgent> {
  const focus = [...new Set(params.focus.filter(Boolean))];
  const grouped = await mediaOfMessages(admin, [...params.window, ...focus]);
  const notes = new Map<string, string>();
  const images: ChatImage[] = [];
  const unheard: MediaForAgent['unheard'] = [];
  const spoken = new Map<string, string>();

  for (const messageId of focus) {
    for (const row of grouped.get(messageId) ?? []) {
      if (row.kind === 'audio') {
        const heard = await transcribeAttachment(admin, row, params.payerId);
        if (heard.ok) {
          spoken.set(messageId, [spoken.get(messageId), heard.text].filter(Boolean).join(' '));
        } else {
          unheard.push({ messageId, reason: heard.reason });
        }
      } else if (row.kind === 'image' && images.length < MAX_IMAGES_PER_ANSWER) {
        const image = await imageOf(admin, row).catch(() => null);
        if (image) {
          images.push(image);
        }
      }
    }
  }
  for (const [messageId, rows] of grouped) {
    notes.set(messageId, rows.map(mediaNote).join(' '));
  }
  return { images, notes, unheard, spoken };
}

/** A message's words with what its files read as, for a transcript line. */
export function withMediaNote(content: string | null, note: string | undefined): string {
  const words = (content ?? '').trim();
  if (!note) {
    return words;
  }
  return words ? `${words}\n${note}` : note;
}
