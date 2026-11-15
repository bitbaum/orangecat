/**
 * Forward a message: a copy, marked forwarded, in each chosen conversation.
 *
 * The caller must be in the conversation the message is in and in every
 * conversation it goes to. A copy is the caller's own message there: the
 * words, and the same files, without the reply it answered or its reactions.
 *
 * The files are not copied in storage. Each copy gets its own attachment row
 * pointing at the same object, so forwarding a video to five people stores it
 * once; the sweep removes an object only when no row points at it any more
 * (./attachments.ts, sweepAttachments).
 */
import { randomUUID } from 'crypto';
import { attachmentSummary } from '@bitbaum/chatkit';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';
import { sendMessage as svcSendMessage } from './mutations';
import { isActiveParticipant, type AttachmentRow } from './attachments';
import { FORWARDED_KEY } from './extras';

/** One forward reaches at most this many conversations (as the Messenger offers). */
export const FORWARD_MAX = 5;

export type ForwardResult =
  { ok: true; ids: string[] } | { ok: false; code: 'not_found' | 'forbidden' };

export async function forwardMessage(
  admin: SupabaseClient,
  userId: string,
  messageId: string,
  targetIds: readonly string[],
  previewLabels: Parameters<typeof attachmentSummary>[1]
): Promise<ForwardResult> {
  const { data } = await fromTable(admin, DATABASE_TABLES.MESSAGES)
    .select('id, conversation_id, content, message_type, is_deleted')
    .eq('id', messageId)
    .maybeSingle();
  const source = data as {
    id: string;
    conversation_id: string;
    content: string | null;
    message_type: string;
    is_deleted: boolean;
  } | null;
  if (
    !source ||
    source.is_deleted ||
    !(await isActiveParticipant(admin, source.conversation_id, userId))
  ) {
    return { ok: false, code: 'not_found' };
  }
  const targets = [...new Set(targetIds)]
    .filter(id => id !== source.conversation_id)
    .slice(0, FORWARD_MAX);
  for (const id of targets) {
    if (!(await isActiveParticipant(admin, id, userId))) {
      return { ok: false, code: 'forbidden' };
    }
  }

  const { data: fileRows } = await fromTable(admin, DATABASE_TABLES.MESSAGE_ATTACHMENTS)
    .select(
      'id, conversation_id, message_id, uploader_id, kind, name, mime_type, bytes, width, height, duration_ms, storage_path, poster_path, created_at, sent_at, removed_at'
    )
    .eq('message_id', messageId)
    .is('removed_at', null)
    .order('created_at', { ascending: true });
  const files = (fileRows ?? []) as AttachmentRow[];
  const kinds = files.map(f => f.kind);
  const content = source.content ?? '';

  const ids: string[] = [];
  for (const conversationId of targets) {
    const id = await svcSendMessage(
      conversationId,
      userId,
      content,
      source.message_type || 'text',
      { [FORWARDED_KEY]: true },
      null,
      content ? undefined : attachmentSummary(kinds, previewLabels)
    );
    ids.push(id);
    if (files.length > 0) {
      const now = new Date().toISOString();
      const { error } = await fromTable(admin, DATABASE_TABLES.MESSAGE_ATTACHMENTS).insert(
        files.map(f => ({
          id: randomUUID(),
          conversation_id: conversationId,
          message_id: id,
          uploader_id: userId,
          kind: f.kind,
          name: f.name,
          mime_type: f.mime_type,
          bytes: f.bytes,
          width: f.width,
          height: f.height,
          duration_ms: f.duration_ms,
          storage_path: f.storage_path,
          poster_path: f.poster_path,
          sent_at: now,
        }))
      );
      if (error) {
        logger.error('Could not attach forwarded files', { error: error.message }, 'Messages');
      }
    }
  }
  return { ok: true, ids };
}
