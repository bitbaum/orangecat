/**
 * What a page does to one to-do, wherever it is met: the list, the calendar
 * and the sheet make the same calls, and each says how it is taken back.
 */
import type { Attachment } from '@bitbaum/chatkit';
import { toast } from 'sonner';
import { API_ROUTES } from '@/config/api-routes';
import type { TaskAttachment } from '@/services/planner/task-attachment-shape';
import type { Todo } from '@/services/planner/todo-shape';
import { browserToday, dayChip } from '../days';
import { plannerCall, type PlannerAnswer } from '../planner-call';
import type { TakeBack } from '../useRecord';
import { TODO_COPY as C } from './copy';

const R = API_ROUTES.PLANNER_TASKS;

/** The fields a person can change; leave one out to leave it as it is. */
export type TodoEdit = {
  title?: string;
  notes?: string | null;
  due?: string | null;
  reminder?: boolean;
  repeats?: string | null;
};

/** A day and a time as the planner reads them. Pure. */
export const dueText = (day: string | null, time: string | null) =>
  day && time ? `${day}T${time}` : day;

export const fetchTodo = (id: string) => plannerCall<{ todo: Todo }>(R.BY_ID(id));

export const editTodo = (id: string, edit: TodoEdit & { removed?: boolean }) =>
  plannerCall<{ todo: Todo; undo: TakeBack | null }>(R.BY_ID(id), 'PATCH', { ...edit });

export const attachToTodo = (id: string, add: { files?: Attachment[]; back?: TaskAttachment }) =>
  plannerCall<{ todo: Todo }>(R.ATTACHMENTS(id), 'POST', add);

export const detachFromTodo = (id: string, key: string) =>
  plannerCall<{ todo: Todo }>(R.ATTACHMENTS(id), 'DELETE', { key });

interface Named {
  id: string;
  title: string;
}

/** Run what takes a change back, say how it went, and read the list again. */
async function undo<T>(back: Promise<PlannerAnswer<T>>, title: string, onChanged: () => unknown) {
  const done = await back;
  if (done.ok) {
    toast.success(C.isBack(title));
  } else {
    toast.error(done.error || C.notUndone);
  }
  onChanged();
}

/**
 * Tick it off, and offer to take the tick back. Resolves to null when it is
 * ticked off, else to why not.
 */
export async function tickOff(
  todo: Named & { dueDay: string | null },
  onChanged: () => unknown
): Promise<string | null> {
  const done = await plannerCall<{ todo: Todo; completion_id: string | null }>(
    R.DONE(todo.id),
    'POST',
    // The day it shows: a repeating one ticked twice by mistake is one tick.
    { due_day: todo.dueDay }
  );
  if (!done.ok) {
    return done.error;
  }
  const { todo: now, completion_id: tick } = done.data;
  const next = !now.done && now.due_day ? dayChip(now.due_day, browserToday()) : null;
  toast.success(next ? C.tickedRepeats(todo.title, next) : C.ticked(todo.title), {
    ...(tick
      ? {
          action: {
            label: C.undo,
            onClick: () => void undo(untick(todo.id, tick), todo.title, onChanged),
          },
        }
      : {}),
  });
  onChanged();
  return null;
}

/** Open it again; `completion` takes back exactly that tick. */
export const untick = (id: string, completion?: string) =>
  plannerCall<{ todo: Todo }>(
    `${R.DONE(id)}${completion ? `?completion=${completion}` : ''}`,
    'DELETE'
  );

/** Take it off the list, and offer to put it back. Null when it is off, else why not. */
export async function takeOff(todo: Named, onChanged: () => unknown): Promise<string | null> {
  const gone = await plannerCall<{ todo: Todo }>(R.BY_ID(todo.id), 'DELETE');
  if (!gone.ok) {
    return gone.error;
  }
  toast.success(C.removed(todo.title), {
    action: {
      label: C.undo,
      onClick: () => void undo(editTodo(todo.id, { removed: false }), todo.title, onChanged),
    },
  });
  onChanged();
  return null;
}
