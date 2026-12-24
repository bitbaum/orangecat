/**
 * POST /api/planner/tasks/[id]/answer { answer: 'accept' | 'decline', message? }
 * Your answer to somebody who asked you to do this. "decline" takes it off
 * your list; "accept" afterwards puts it back.
 */
import { createPlannerRoute, plannerRefused } from '@/lib/api/plannerRoute';
import { apiSuccess } from '@/lib/api/standardResponse';
import { todoAnswerSchema } from '@/lib/schemas/planner';
import { answerAsk } from '@/services/planner/todo-ask';

export const POST = createPlannerRoute({
  schema: todoAnswerSchema,
  failure: 'Your answer could not be saved',
  handler: async ({ supabase, userId, id, data }) => {
    const saved = await answerAsk(supabase, userId, id, data.answer, data.message ?? null);
    return saved.ok
      ? apiSuccess({ id, answer: saved.answer, already: saved.already })
      : plannerRefused(saved);
  },
});
