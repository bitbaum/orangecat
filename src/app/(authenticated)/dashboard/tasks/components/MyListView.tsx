'use client';

/**
 * Your to-do list: one line to add a task (said or typed), a tap to tick one
 * off, a tap on its words to open it, a tap on its day to move it. What is
 * late is on top. The same list your Cat and your bots read and add to. The
 * calendar comes after it: the list is what the page is for.
 */

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { ListChecks } from 'lucide-react';
import '@bitbaum/whenkit/styles.css';
import { ROUTES } from '@/config/routes';
import { GiveMyList } from '@/components/planner/GiveMyList';
import { useMyBots, useReportWatch } from '@/components/planner/HandOver';
import { LoadingRows } from '@/components/planner/LoadingRows';
import { QuickAdd } from '@/components/planner/QuickAdd';
import { TryAgain } from '@/components/planner/TryAgain';
import { browserToday } from '@/components/planner/days';
import { ADD_PARAM, OPEN_PARAM, planHref, taskAdd } from '@/components/planner/task-actions';
import { dueText, editTodo, tickOff } from '@/components/planner/todo/todo-calls';
import { TodoSheet } from '@/components/planner/todo/TodoSheet';
import { useTodoList } from '@/components/planner/useTodoList';
import { WaitingForYou } from '@/components/planner/WaitingForYou';
import type { Attachment } from '@bitbaum/chatkit';
import type { QuickAdd as Parsed } from '@/services/planner/quick-add';
import type { ListTask } from '@/services/planner/tasks';
import { HandSeveral } from './HandSeveral';
import { COPY, ORDER, sectionOf } from './my-list';
import { TodayInCalendar } from './TodayInCalendar';
import { TodoListRow } from './TodoListRow';

const LINK_BUTTON =
  'min-h-11 self-start rounded-full border border-default px-4 text-sm text-fg-primary hover:bg-surface-raised';

export default function MyListView() {
  const { page, setPage, failed, load, more } = useTodoList('open');
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  /** The ones chosen for a bot; null while nothing is being chosen. */
  const [chosen, setChosen] = useState<string[] | null>(null);
  const bots = useMyBots();
  const router = useRouter();
  const params = useSearchParams();

  // Arriving from the calendar, a notification or an older link to one to-do.
  const asked = params?.get(OPEN_PARAM) ?? null;
  useEffect(() => {
    if (asked) {
      setOpened(asked);
    }
  }, [asked]);

  function close() {
    setOpened(null);
    if (asked) {
      // The address stops naming it, so going back or reloading does not open it again.
      router.replace(ROUTES.DASHBOARD.TASKS, { scroll: false });
    }
  }

  const today = page?.today ?? browserToday();
  const titles = useMemo(() => (page?.tasks ?? []).map(t => t.title), [page]);
  const sections = useMemo(
    () =>
      ORDER.map(key => ({
        key,
        tasks: (page?.tasks ?? []).filter(t => sectionOf(t, today) === key),
      })).filter(s => s.tasks.length > 0),
    [page, today]
  );

  useReportWatch(
    (page?.tasks ?? []).some(t => t.delegate?.state === 'working'),
    load
  );

  async function add(entry: Parsed, files: Attachment[]): Promise<boolean> {
    setBusy(true);
    const added = await taskAdd(entry.title, entry.day, files, entry);
    setBusy(false);
    if (!added) {
      toast.error(COPY.notAdded);
      return false;
    }
    await load();
    return true;
  }

  async function done(task: ListTask) {
    // Gone at once: the tap is the whole gesture. It comes back if the server refused.
    setPage(p => (p ? { ...p, tasks: p.tasks.filter(t => t.id !== task.id) } : p));
    const refused = await tickOff(task, load);
    if (refused) {
      toast.error(refused);
      await load();
    }
  }

  async function move(task: ListTask, day: string | null) {
    setMoving(null);
    setPage(p =>
      p ? { ...p, tasks: p.tasks.map(t => (t.id === task.id ? { ...t, dueDay: day } : t)) } : p
    );
    const moved = await editTodo(task.id, { due: dueText(day, task.dueTime ?? null) });
    if (!moved.ok) {
      toast.error(moved.error);
    }
    await load();
  }

  const choose = (id: string) =>
    setChosen(c => (c?.includes(id) ? c.filter(x => x !== id) : [...(c ?? []), id]));
  /** The chosen ones as they stand in the list, which is the order they are worked in. */
  const inOrder = sections.flatMap(s => s.tasks.map(t => t.id)).filter(id => chosen?.includes(id));

  return (
    <>
      <WaitingForYou onAnswered={() => void load()} />
      <QuickAdd
        kind="task"
        today={today}
        copy={COPY.quick}
        busy={busy}
        onAdd={add}
        autoFocus={params?.get(ADD_PARAM) === '1'}
        compact
      />
      {failed && <TryAgain message={COPY.failed} onRetry={() => void load()} />}
      {!failed && !page && <LoadingRows label={COPY.loading} />}
      {page && page.tasks.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <ListChecks className="h-10 w-10 text-fg-tertiary" aria-hidden="true" />
          <p className="mb-0 text-lg font-semibold text-fg-primary">{COPY.emptyTitle}</p>
          <p className="mb-0 max-w-sm text-base text-fg-secondary">{COPY.empty}</p>
        </div>
      )}
      {chosen ? (
        <HandSeveral
          ids={inOrder}
          bots={bots}
          onCancel={() => setChosen(null)}
          onHanded={left => {
            setChosen(left.length > 0 ? left : null);
            void load();
          }}
        />
      ) : (
        Boolean(page?.tasks.length) && (
          <div className="flex items-center gap-2">
            <GiveMyList bots={bots} onChanged={load} />
            {(page?.tasks.length ?? 0) > 1 && (
              <button
                type="button"
                onClick={() => setChosen([])}
                aria-label={COPY.several}
                className={`${LINK_BUTTON} shrink-0`}
              >
                {COPY.severalShort}
              </button>
            )}
          </div>
        )
      )}
      {sections.map(section => (
        <section key={section.key} aria-label={COPY.sections[section.key]}>
          <h2
            className={`mb-2 px-1 text-sm font-semibold ${
              section.key === 'late' ? 'text-status-negative' : 'text-fg-secondary'
            }`}
          >
            {COPY.sections[section.key]} · {section.tasks.length}
          </h2>
          <ul className="overflow-hidden rounded-2xl border border-default bg-surface-base">
            {section.tasks.map(task => (
              <TodoListRow
                key={task.id}
                task={task}
                today={today}
                late={section.key === 'late'}
                bots={bots}
                moving={moving === task.id}
                chosen={chosen ? chosen.includes(task.id) : undefined}
                onTick={() => (chosen ? choose(task.id) : void done(task))}
                onOpen={() => setOpened(task.id)}
                onMoving={() => setMoving(m => (m === task.id ? null : task.id))}
                onMove={day => void move(task, day)}
                onChanged={() => {
                  setMoving(null);
                  void load();
                }}
              />
            ))}
          </ul>
        </section>
      ))}
      {more && (
        <button type="button" onClick={more.show} className={LINK_BUTTON}>
          {COPY.more(more.count)}
        </button>
      )}
      <TodayInCalendar today={today} taskTitles={titles} onTaskAdded={() => void load()} />
      <TodoSheet
        id={opened}
        bots={bots}
        onClose={close}
        onChanged={load}
        onPlan={(title, day) => router.push(planHref(title, day))}
      />
    </>
  );
}
