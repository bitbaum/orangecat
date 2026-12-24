/** Photos, text files and links on a to-do, as they arrive from a page. */
import { z } from 'zod';
import {
  TASK_FILES_MAX,
  TASK_IMAGE_BYTES_MAX,
  TASK_TEXT_CHARS_MAX,
} from '@/services/planner/task-attachment-shape';

/** A base64 string of at most this many raw bytes. */
const base64Within = (bytes: number) => z.string().max(Math.ceil(bytes / 3) * 4 + 4);

/** One new file, in chatkit's wire shape. */
export const taskFileSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('image'),
    name: z.string().max(200),
    mimeType: z.string().regex(/^image\/[\w.+-]+$/),
    dataBase64: base64Within(TASK_IMAGE_BYTES_MAX),
  }),
  z.object({
    kind: z.literal('text'),
    name: z.string().max(200),
    content: z.string().max(TASK_TEXT_CHARS_MAX),
  }),
]);

/** One that was on the to-do before, as it was handed out. */
const keptSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('image'),
    path: z.string().max(300),
    name: z.string().max(200),
    mimeType: z.string().max(100),
  }),
  z.object({ kind: z.literal('text'), path: z.string().max(300), name: z.string().max(200) }),
  z.object({
    kind: z.literal('link'),
    url: z
      .string()
      .max(2000)
      .regex(/^https?:\/\//),
    label: z.string().max(200),
  }),
]);

export const todoFilesSchema = z.object({
  files: z.array(taskFileSchema).max(TASK_FILES_MAX).optional(),
  back: keptSchema.optional(),
});

export const todoFileKeySchema = z.object({ key: z.string().min(1).max(2000) });
