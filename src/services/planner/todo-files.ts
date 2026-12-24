/**
 * What is attached to a to-do that is on the list already: put a photo, a
 * file or a link on it, take one off, put it back.
 *
 * Taking one off keeps the stored file, because Undo puts it back. The
 * person's private folder is where it stays.
 */
import type { Attachment } from '@bitbaum/chatkit';
import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { refuse, type PlannerRefusal } from './result';
import {
  isOwnTaskFilePath,
  TASK_ATTACHMENTS_MAX,
  taskAttachmentsOf,
  type TaskAttachment,
} from './task-attachment-shape';
import { storeTaskFiles } from './task-attachments';
import { findTodo } from './todo-read';
import { TODO_COLUMNS, todoOf, type Todo, type TodoRow } from './todo-shape';
import { NO_SUCH_TODO, TODO_FAILED } from './todo-write';

/** What tells one from another: its file, or its address. */
const keyOf = (a: TaskAttachment) => (a.kind === 'link' ? a.url : a.path);

type FilesResult = { ok: true; todo: Todo } | PlannerRefusal;

/** Read the to-do, change its list of attachments, write it. */
async function changeFiles(
  supabase: AnySupabaseClient,
  userId: string,
  id: string,
  zone: string,
  change: (now: TaskAttachment[]) => Promise<TaskAttachment[] | PlannerRefusal>
): Promise<FilesResult> {
  const found = await findTodo(supabase, userId, id);
  if (found === 'failed') {
    return refuse('failed', TODO_FAILED);
  }
  if (!found || found.row.is_archived === true) {
    return refuse('not_found', NO_SUCH_TODO);
  }
  if (!found.mine) {
    return refuse('not_yours', 'Only the person who made this to-do can change its files.');
  }
  const next = await change(taskAttachmentsOf(found.row.attachments));
  if ('ok' in next) {
    return next;
  }
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.TASKS)
    .update({ attachments: next })
    .eq('id', id)
    .eq('created_by', userId)
    .select(TODO_COLUMNS)
    .single();
  return error || !data
    ? refuse('failed', TODO_FAILED)
    : { ok: true, todo: todoOf(data as TodoRow, { viewer: userId, zone, now: new Date() }) };
}

/** Put files on it, or one it had before (`back`), which is only ever the person's own file. */
export const addTodoFiles = (
  supabase: AnySupabaseClient,
  userId: string,
  id: string,
  add: { files?: readonly Attachment[]; back?: TaskAttachment },
  zone: string,
  store: typeof storeTaskFiles = storeTaskFiles
): Promise<FilesResult> =>
  changeFiles(supabase, userId, id, zone, async now => {
    const { files = [], back } = add;
    if (back && back.kind !== 'link' && !isOwnTaskFilePath(back.path, userId)) {
      return refuse('not_yours', 'That is not one of your files.');
    }
    const returned = back && !now.some(a => keyOf(a) === keyOf(back)) ? [back] : [];
    if (now.length + files.length + returned.length > TASK_ATTACHMENTS_MAX) {
      return refuse(
        'invalid',
        `A to-do holds up to ${TASK_ATTACHMENTS_MAX} files and links. Take one off first.`
      );
    }
    const stored = files.length ? await store(userId, files) : [];
    return stored
      ? [...now, ...returned, ...stored]
      : refuse('failed', 'A photo or file could not be saved just now. Try again.');
  });

/** Take one off, by its file or its address. One that is gone already is not an error. */
export const removeTodoFile = (
  supabase: AnySupabaseClient,
  userId: string,
  id: string,
  key: string,
  zone: string
): Promise<FilesResult> =>
  changeFiles(supabase, userId, id, zone, async now => now.filter(a => keyOf(a) !== key));
