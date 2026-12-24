'use client';

/** The photos, files and links on a to-do: open one, take one off, add more. */
import { useRef, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import type { Attachment } from '@bitbaum/chatkit';
import { readAttachmentFile } from '@bitbaum/chatkit/react';
import { TASK_FILES_MAX, type TaskAttachment } from '@/services/planner/task-attachment-shape';
import type { Todo } from '@/services/planner/todo-shape';
import type { PlannerAnswer } from '../planner-call';
import { TaskAttachments } from '../TaskAttachments';
import { TODO_COPY as C } from './copy';
import { attachToTodo, detachFromTodo } from './todo-calls';

const nameOf = (a: TaskAttachment) => (a.kind === 'link' ? a.label : a.name);

export function TodoFiles({
  todo,
  write,
}: {
  todo: Todo;
  write: (call: () => Promise<PlannerAnswer<{ todo: Todo }>>) => Promise<string | null>;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [off, setOff] = useState<TaskAttachment | null>(null);

  async function run(call: () => Promise<PlannerAnswer<{ todo: Todo }>>) {
    setBusy(true);
    const refused = await write(call);
    setBusy(false);
    setNote(refused);
    return !refused;
  }

  async function add(picked: File[]) {
    setNote(null);
    setBusy(true);
    const read = await Promise.all(picked.slice(0, TASK_FILES_MAX).map(f => readAttachmentFile(f)));
    setBusy(false);
    const files: Attachment[] = read.flatMap(r => (r.attachment ? [r.attachment] : []));
    if (files.length > 0 && !(await run(() => attachToTodo(todo.id, { files })))) {
      return;
    }
    // One that could not be read is named, whatever happened to the others.
    setNote(read.find(r => r.note)?.note ?? null);
  }

  async function takeOff(a: TaskAttachment) {
    const key = a.kind === 'link' ? a.url : a.path;
    if (await run(() => detachFromTodo(todo.id, key))) {
      setOff(a);
    }
  }

  return (
    <section aria-label={C.files} className="flex flex-col gap-2">
      {todo.attachments.map((a, i) => (
        <div key={`${nameOf(a)}-${i}`} className="flex items-center justify-between gap-2">
          <TaskAttachments title={todo.title} attachments={[a]} />
          <button
            type="button"
            disabled={busy}
            aria-label={C.takeOff(nameOf(a))}
            onClick={() => void takeOff(a)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg-tertiary hover:bg-surface-raised hover:text-fg-primary"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ))}
      {off && (
        <p role="status" className="mb-0 text-sm text-fg-secondary">
          {C.tookOff(nameOf(off))}{' '}
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(() => attachToTodo(todo.id, { back: off })).then(back => {
                if (back) {
                  setOff(null);
                }
              })
            }
            className="min-h-11 text-fg-primary underline underline-offset-2"
          >
            {C.undo}
          </button>
        </p>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => picker.current?.click()}
        className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-default px-4 text-sm text-fg-primary hover:bg-surface-raised disabled:opacity-60"
      >
        <Paperclip className="h-4 w-4" aria-hidden="true" />
        {busy ? C.addingFile : C.addFile}
      </button>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        aria-label={C.addFile}
        onChange={e => {
          const picked = Array.from(e.target.files ?? []);
          // The same file can be picked again after it was taken off.
          e.target.value = '';
          if (picked.length > 0) {
            void add(picked);
          }
        }}
      />
      {note && (
        <p role="alert" className="mb-0 text-sm text-status-negative">
          {note}
        </p>
      )}
    </section>
  );
}
