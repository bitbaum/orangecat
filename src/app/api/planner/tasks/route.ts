/**
 * The person's own to-do list, as the planner pages use it.
 *
 * GET  /api/planner/tasks?zone=Europe/Zurich&state=open&limit=50&offset=0 — a page of the
 *      list, each with the day it is due in the person's own clock, and how many
 *      come after (`more`)
 * POST /api/planner/tasks — add one: { title, notes?, day? | due?, priority?, reminder?,
 *      repeats?, zone?, attachments? }, where attachments are chatkit's wire shape (a
 *      photo as base64, a text file as its text), stored privately before the to-do
 *      is written
 *
 * The rules are services/planner/todo-read.ts and todo-write.ts, the same ones the
 * Cat's cards and a bot's work loop run.
 */

import { z } from 'zod';
import { createPlannerRoute, plannerRefused } from '@/lib/api/plannerRoute';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiInternalError, apiServiceUnavailable, apiSuccess } from '@/lib/api/standardResponse';
import { todoFieldsSchema } from '@/lib/schemas/planner';
import {
  TASK_FILES_MAX,
  TASK_IMAGE_BYTES_MAX,
  TASK_TEXT_CHARS_MAX,
} from '@/services/planner/task-attachment-shape';
import { storeTaskFiles } from '@/services/planner/task-attachments';
import { withMakerNames } from '@/services/planner/makers';
import { openTaskOf, taskListPage } from '@/services/planner/tasks';
import { readTodos } from '@/services/planner/todo-read';
import { addTodo } from '@/services/planner/todo-write';
import { handZone, rememberZone } from '@/services/planner/zone';
import { logger } from '@/utils/logger';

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

const newTaskSchema = todoFieldsSchema.extend({
  // Room for a pasted link: it leaves the title and becomes a link on the task.
  title: z.string().trim().min(1, 'A to-do needs a title.').max(2000),
  attachments: z.array(attachmentSchema).max(TASK_FILES_MAX).optional(),
});

/** A number from the address, or undefined when it holds none. */
const asked = (value: string | null) =>
  value && /^\d{1,6}$/.test(value) ? Number(value) : undefined;

export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const { supabase, user } = request;
    const search = new URL(request.url).searchParams;
    const zone = await handZone(supabase, user.id, search.get('zone'));
    // The list is the page every hand-over starts from: a bot that works later
    // has no browser to ask, so the clock is kept here.
    await rememberZone(supabase, user.id, search.get('zone'));
    const page = await readTodos(supabase, user.id, {
      zone,
      state: search.get('state') === 'done' ? 'done' : 'open',
      limit: asked(search.get('limit')),
      offset: asked(search.get('offset')),
    });
    if (!page) {
      return apiInternalError('Your to-do list could not be loaded');
    }
    const list = taskListPage(page.todos.map(openTaskOf), zone, new Date(), page);
    return apiSuccess(
      { ...list, tasks: await withMakerNames(list.tasks) },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    logger.error('task list load failed', error, 'PlannerTasksAPI');
    return apiInternalError('Your to-do list could not be loaded');
  }
});

export const POST = createPlannerRoute({
  schema: newTaskSchema,
  failure: 'That could not be added to your list',
  handler: async ({ supabase, userId, zone, data }) => {
    const { day, due, attachments: files, ...fields } = data;
    const attachments = files?.length ? await storeTaskFiles(userId, files) : [];
    if (!attachments) {
      return apiServiceUnavailable('A photo or file could not be saved just now. Try again.');
    }
    const made = await addTodo(
      supabase,
      userId,
      { ...fields, attachments, due: due === undefined ? day : due },
      { zone }
    );
    return made.ok
      ? apiSuccess({ id: made.todo.id, todo: made.todo, undo: made.undo }, { status: 201 })
      : plannerRefused(made);
  },
});
