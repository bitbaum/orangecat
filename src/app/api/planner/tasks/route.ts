/**
 * The person's own to-do list, as the planner pages use it.
 *
 * GET  /api/planner/tasks?zone=Europe/Zurich — what is open, each with the
 *      day it is due in the person's own clock
 * POST /api/planner/tasks — add one: { title, day?, zone?, attachments? }, where
 *      attachments are chatkit's wire shape (a photo as base64, a text file as
 *      its text), stored privately before the task is written
 *
 * The bodies are services/planner/tasks.ts, the same ones the Cat's cards
 * and a bot's work loop run.
 */

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiInternalError,
  apiRateLimited,
  apiServiceUnavailable,
  apiSuccess,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { createTask, dueInstant, readOpenTasks, taskListPage } from '@/services/planner/tasks';
import {
  TASK_FILES_MAX,
  TASK_IMAGE_BYTES_MAX,
  TASK_TEXT_CHARS_MAX,
} from '@/services/planner/task-attachment-shape';
import { storeTaskFiles } from '@/services/planner/task-attachments';
import { plannerZone } from '@/services/planner/zone';
import { logger } from '@/utils/logger';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A base64 string of at most this many raw bytes. */
const base64Within = (bytes: number) => z.string().max(Math.ceil(bytes / 3) * 4 + 4);

const attachmentSchema = z.discriminatedUnion('kind', [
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

const newTaskSchema = z.object({
  // Room for a pasted link: it leaves the title and becomes a link on the task.
  title: z.string().trim().min(1).max(2000),
  day: z.string().regex(DAY).optional().nullable(),
  zone: z.string().optional().nullable(),
  attachments: z.array(attachmentSchema).max(TASK_FILES_MAX).optional(),
});

export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const zone = await plannerZone(
      request.supabase,
      request.user.id,
      new URL((request as NextRequest).url).searchParams.get('zone')
    );
    const tasks = await readOpenTasks(request.supabase, request.user.id);
    if (!tasks) {
      return apiInternalError('Your to-do list could not be loaded');
    }
    return apiSuccess(taskListPage(tasks, zone), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    logger.error('task list load failed', error, 'PlannerTasksAPI');
    return apiInternalError('Your to-do list could not be loaded');
  }
});

export const POST = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const rl = await rateLimitWriteAsync(request.user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }
    const parsed = newTaskSchema.safeParse(await (request as NextRequest).json());
    if (!parsed.success) {
      return apiBadRequest(parsed.error.issues[0]?.message || 'Invalid request data');
    }
    const { title, day, zone, attachments: files } = parsed.data;
    const own = await plannerZone(request.supabase, request.user.id, zone);
    const due = day ? dueInstant(day, own) : null;
    const attachments = files?.length ? await storeTaskFiles(request.user.id, files) : [];
    if (!attachments) {
      return apiServiceUnavailable('A photo or file could not be saved just now. Try again.');
    }
    const made = await createTask(
      request.supabase,
      request.user.id,
      { title, attachments, ...(due ? { due_date: due } : {}) },
      { zone: own }
    );
    return made.success
      ? apiSuccess(made.data, { status: 201 })
      : apiBadRequest(made.error ?? 'That could not be added');
  } catch (error) {
    logger.error('task add failed', error, 'PlannerTasksAPI');
    return apiInternalError('That could not be added to your list');
  }
});
