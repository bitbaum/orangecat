/**
 * Storing and serving the files on a to-do. A file arrives as chatkit's wire
 * shape (the same `Attachment` every composer and field in the fleet sends:
 * a photo as base64, a text file as its text), is stored in the private
 * documents bucket under the owner's folder, and is kept on the task as a
 * path. It is shown only to its owner, through a short-lived signed URL.
 * The shape and the pure readers are in task-attachment-shape.ts.
 */

import { randomUUID } from 'crypto';
import type { Attachment } from '@bitbaum/chatkit';
import { STORAGE_BUCKETS } from '@/config/database-tables';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/utils/logger';
import { TASK_FILES_MAX, type TaskAttachment } from './task-attachment-shape';

const BUCKET = STORAGE_BUCKETS.DOCUMENTS;
const IMAGE_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
};

/**
 * Store the files a person attached; each comes back as what the task keeps.
 * All or nothing: if one cannot be stored, the others are removed again and
 * null comes back, so the task is not added without a photo the person
 * believes is on it. The line keeps the words and files to try again.
 */
export async function storeTaskFiles(
  userId: string,
  files: readonly Attachment[]
): Promise<TaskAttachment[] | null> {
  const admin = getAdminClient();
  const stored = await Promise.all(
    files.slice(0, TASK_FILES_MAX).map(async (file): Promise<TaskAttachment | null> => {
      const image = file.kind === 'image';
      const ext = image ? IMAGE_EXT[file.mimeType] : 'txt';
      if (!ext) {
        return null;
      }
      const path = `${userId}/tasks/${randomUUID()}.${ext}`;
      const body = image ? Buffer.from(file.dataBase64, 'base64') : Buffer.from(file.content);
      const contentType = image ? file.mimeType : 'text/plain; charset=utf-8';
      const { error } = await admin.storage
        .from(BUCKET)
        .upload(path, body, { contentType, upsert: false });
      if (error) {
        logger.warn('task file not stored', { error: error.message }, 'PlannerTaskFiles');
        return null;
      }
      const name = file.name.slice(0, 120);
      return image
        ? { kind: 'image', path, name, mimeType: file.mimeType }
        : { kind: 'text', path, name };
    })
  );
  const kept = stored.filter((a): a is TaskAttachment => a !== null);
  if (kept.length === Math.min(files.length, TASK_FILES_MAX)) {
    return kept;
  }
  const paths = kept.flatMap(a => (a.kind === 'link' ? [] : [a.path]));
  if (paths.length > 0) {
    await admin.storage
      .from(BUCKET)
      .remove(paths)
      .then(
        () => undefined,
        () => undefined
      );
  }
  return null;
}

/** A ten-minute URL for the owner to open one of their task files. */
export async function signedTaskFileUrl(path: string): Promise<string | null> {
  const { data, error } = await getAdminClient()
    .storage.from(BUCKET)
    .createSignedUrl(path, 60 * 10);
  return error ? null : data.signedUrl;
}
