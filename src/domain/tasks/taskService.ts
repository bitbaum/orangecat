/**
 * The older task form's writes. What a to-do says, its priority and whether it
 * is on the list are the planner's to change (services/planner/todo-write.ts),
 * so its rules hold here too: only the person who made it changes it. What is
 * written here directly is what only that form knows: category, tags, project.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { plannerRefused } from '@/lib/api/plannerRoute';
import { apiInternalError, apiNotFound, apiSuccess } from '@/lib/api/standardResponse';
import { DATABASE_TABLES } from '@/config/database-tables';
import type { TaskUpdateInput } from '@/lib/schemas/tasks';
import { readTodo } from '@/services/planner/todo-read';
import {
  changeTodo,
  NO_SUCH_TODO,
  removeTodo,
  type TodoChange,
} from '@/services/planner/todo-write';
import { logger } from '@/utils/logger';
import type { NextResponse } from 'next/server';

type AnyResponse = NextResponse<unknown>;

/** Map validated update input to DB column update object. */
export function buildTaskUpdates(updateData: TaskUpdateInput): Record<string, unknown> {
  const updates: Record<string, unknown> = {};

  if (updateData.title !== undefined) {
    updates.title = updateData.title;
  }
  if (updateData.description !== undefined) {
    updates.description = updateData.description || null;
  }
  if (updateData.instructions !== undefined) {
    updates.instructions = updateData.instructions || null;
  }
  if (updateData.task_type !== undefined) {
    updates.task_type = updateData.task_type;
  }
  if (updateData.schedule_cron !== undefined) {
    updates.schedule_cron = updateData.schedule_cron || null;
  }
  if (updateData.schedule_human !== undefined) {
    updates.schedule_human = updateData.schedule_human || null;
  }
  if (updateData.category !== undefined) {
    updates.category = updateData.category;
  }
  if (updateData.tags !== undefined) {
    updates.tags = updateData.tags;
  }
  if (updateData.priority !== undefined) {
    updates.priority = updateData.priority;
  }
  if (updateData.estimated_minutes !== undefined) {
    updates.estimated_minutes = updateData.estimated_minutes || null;
  }
  if (updateData.project_id !== undefined) {
    updates.project_id = updateData.project_id || null;
  }
  if (updateData.current_status !== undefined) {
    updates.current_status = updateData.current_status;
  }
  if (updateData.is_archived !== undefined) {
    updates.is_archived = updateData.is_archived;
  }

  return updates;
}

/** The columns the planner looks after, taken out of the form's updates. */
function plannerChange(updates: Record<string, unknown>): {
  change: TodoChange;
  rest: Record<string, unknown>;
} {
  const { title, description, priority, is_archived: removed, ...rest } = updates;
  return {
    change: {
      ...(title === undefined ? {} : { title: String(title) }),
      ...(description === undefined ? {} : { notes: (description as string | null) ?? null }),
      ...(priority === undefined ? {} : { priority: String(priority) }),
      ...(removed === undefined ? {} : { removed: removed === true }),
    },
    rest,
  };
}

/** Apply updates to a task of the person's own and return the updated record. */
export async function updateTask(
  supabase: SupabaseClient,
  id: string,
  userId: string,
  updates: Record<string, unknown>
): Promise<AnyResponse> {
  const { change, rest } = plannerChange(updates);
  if (Object.keys(change).length > 0) {
    const changed = await changeTodo(supabase, userId, id, change);
    if (!changed.ok) {
      return plannerRefused(changed);
    }
  } else if (!(await readTodo(supabase, userId, id, { zone: null }))?.editable) {
    return apiNotFound(NO_SUCH_TODO);
  }
  const query = supabase.from(DATABASE_TABLES.TASKS);
  const columns = '*, project:task_projects(id, title, status)';
  const { data: task, error } = await (
    Object.keys(rest).length > 0
      ? query.update(rest).eq('id', id).eq('created_by', userId).select(columns)
      : query.select(columns).eq('id', id).eq('created_by', userId)
  ).single();

  if (error) {
    logger.error('Failed to update task', { error, id }, 'TasksAPI');
    return apiInternalError('Failed to update task');
  }
  return apiSuccess({ task });
}

/** Take a task off the list; only the person who made it can. */
export async function archiveTask(
  supabase: SupabaseClient,
  id: string,
  userId: string
): Promise<AnyResponse> {
  const removed = await removeTodo(supabase, userId, id);
  return removed.ok ? apiSuccess(null) : plannerRefused(removed);
}
