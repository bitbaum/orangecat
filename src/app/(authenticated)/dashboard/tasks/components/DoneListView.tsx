'use client';

/** What is done, the latest first. A tap opens it; the mark opens it again. */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CheckCircle2 } from 'lucide-react';
import { useMyBots } from '@/components/planner/HandOver';
import { LoadingRows } from '@/components/planner/LoadingRows';
import { TryAgain } from '@/components/planner/TryAgain';
import { planHref } from '@/components/planner/task-actions';
import { untick } from '@/components/planner/todo/todo-calls';
import { TodoSheet } from '@/components/planner/todo/TodoSheet';
import { useTodoList } from '@/components/planner/useTodoList';
import type { ListTask } from '@/services/planner/tasks';
import { COPY } from './my-list';

export default function DoneListView() {
  const { page, failed, load, more } = useTodoList('done');
  const [opened, setOpened] = useState<string | null>(null);
  const bots = useMyBots();
  const router = useRouter();

  async function reopen(task: ListTask) {
    const back = await untick(task.id);
    if (back.ok) {
      toast.success(COPY.reopened(task.title));
    } else {
      toast.error(back.error);
    }
    await load();
  }

  return (
    <>
      {failed && <TryAgain message={COPY.failed} onRetry={() => void load()} />}
      {!failed && !page && <LoadingRows label={COPY.loading} />}
      {page && page.tasks.length === 0 && (
        <p className="mb-0 py-10 text-center text-base text-fg-secondary">{COPY.nothingDone}</p>
      )}
      {page && page.tasks.length > 0 && (
        <ul
          aria-label={COPY.doneTitle}
          className="overflow-hidden rounded-2xl border border-default bg-surface-base"
        >
          {page.tasks.map(task => (
            <li
              key={task.id}
              className="flex items-center gap-1 border-b border-subtle pr-3 last:border-b-0"
            >
              <button
                type="button"
                aria-label={COPY.reopen(task.title)}
                onClick={() => void reopen(task)}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-status-positive hover:text-fg-tertiary"
              >
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={COPY.open(task.title)}
                onClick={() => setOpened(task.id)}
                className="min-h-12 min-w-0 flex-1 truncate text-left text-base text-fg-secondary"
              >
                {task.title}
              </button>
            </li>
          ))}
        </ul>
      )}
      {more && (
        <button
          type="button"
          onClick={more.show}
          className="min-h-11 self-start rounded-full border border-default px-4 text-sm text-fg-primary hover:bg-surface-raised"
        >
          {COPY.more(more.count)}
        </button>
      )}
      <TodoSheet
        id={opened}
        bots={bots}
        onClose={() => setOpened(null)}
        onChanged={load}
        onPlan={(title, day) => router.push(planHref(title, day))}
      />
    </>
  );
}
