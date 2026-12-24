/**
 * /api/planner/tasks/[id]/attachments — what is on one of your own to-dos.
 *   POST   { files } (chatkit's wire shape) puts them on it; { back } puts one back
 *   DELETE { key } takes one off: the path of a file, or the address of a link
 * Both answer { todo }. The rules are services/planner/todo-files.ts.
 */
import { createPlannerRoute, plannerRefused } from '@/lib/api/plannerRoute';
import { apiSuccess } from '@/lib/api/standardResponse';
import { todoFileKeySchema, todoFilesSchema } from '@/lib/schemas/task-files';
import { addTodoFiles, removeTodoFile } from '@/services/planner/todo-files';

export const POST = createPlannerRoute({
  schema: todoFilesSchema,
  failure: 'That could not be put on your to-do',
  handler: async ({ supabase, userId, id, zone, data: { files, back } }) => {
    const done = await addTodoFiles(supabase, userId, id, { files, back }, zone);
    return done.ok ? apiSuccess({ todo: done.todo }) : plannerRefused(done);
  },
});

export const DELETE = createPlannerRoute({
  schema: todoFileKeySchema,
  failure: 'That could not be taken off your to-do',
  handler: async ({ supabase, userId, id, zone, data }) => {
    const done = await removeTodoFile(supabase, userId, id, data.key, zone);
    return done.ok ? apiSuccess({ todo: done.todo }) : plannerRefused(done);
  },
});
