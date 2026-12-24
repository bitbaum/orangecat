'use client';

/**
 * One line of the list: a tap on the circle ticks it off, a tap on its words
 * opens it, a tap on its day moves it. While several are being chosen for a
 * bot, the circle chooses instead.
 */
import { CheckCircle2, Circle } from 'lucide-react';
import { DayStrip } from '@bitbaum/whenkit/react';
import { FreeTimes } from '@/components/planner/FreeTimes';
import type { MyBots } from '@/components/planner/HandOver';
import { TaskAttachments } from '@/components/planner/TaskAttachments';
import { TaskBot } from '@/components/planner/TaskBot';
import { dayChip } from '@/components/planner/days';
import { AskedBy } from '@/components/planner/todo/AskedBy';
import type { ListTask } from '@/services/planner/tasks';
import { APP_LOCALE } from '@/utils/locale';
import { COPY, factsOf } from './my-list';

export function TodoListRow({
  task,
  today,
  late,
  bots,
  moving,
  chosen,
  onTick,
  onOpen,
  onMoving,
  onMove,
  onChanged,
}: {
  task: ListTask;
  today: string;
  late: boolean;
  bots: MyBots;
  /** Its day is being changed: the days are open under it. */
  moving: boolean;
  /** Set while several are being chosen: whether this one is. */
  chosen?: boolean;
  /** Tick it off, or choose it. */
  onTick: () => void;
  onOpen: () => void;
  onMoving: () => void;
  onMove: (day: string | null) => void;
  onChanged: () => unknown;
}) {
  const choosing = chosen !== undefined;
  const Mark = chosen ? CheckCircle2 : Circle;
  return (
    <li className="border-b border-subtle last:border-b-0">
      <div className="flex items-center gap-1 pr-3">
        <button
          type="button"
          role={choosing ? 'checkbox' : undefined}
          aria-checked={chosen}
          // Only your own can be handed to a bot.
          disabled={choosing && Boolean(task.askedBy)}
          aria-label={choosing ? COPY.choose(task.title) : COPY.done(task.title)}
          onClick={onTick}
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full disabled:opacity-40 ${
            choosing ? 'text-fg-primary' : 'text-fg-tertiary hover:text-status-positive'
          }`}
        >
          <Mark className="h-6 w-6" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1 py-2">
          <button
            type="button"
            onClick={onOpen}
            aria-label={COPY.open(task.title)}
            className="flex min-h-11 w-full flex-col justify-center rounded-lg text-left"
          >
            <span className="block w-full truncate text-base text-fg-primary">{task.title}</span>
            {factsOf(task) && (
              <span className="block text-sm text-fg-secondary">{factsOf(task)}</span>
            )}
          </button>
          {task.askedBy && <AskedBy taskId={task.id} ask={task.askedBy} onAnswered={onChanged} />}
          <TaskBot task={task} bots={bots} onChanged={onChanged} choosing={choosing} />
          <TaskAttachments title={task.title} attachments={task.attachments ?? []} />
        </div>
        <button
          type="button"
          // Only who made it moves it.
          disabled={Boolean(task.askedBy)}
          aria-label={COPY.move(task.title)}
          aria-expanded={moving}
          onClick={onMoving}
          className={`min-h-11 shrink-0 rounded-full border border-subtle px-3 text-sm hover:bg-surface-raised ${
            late ? 'text-status-negative' : 'text-fg-secondary'
          }`}
        >
          {task.dueDay ? dayChip(task.dueDay, today) : COPY.noDate}
        </button>
      </div>
      {moving && (
        <div className="flex flex-col gap-3 px-4 pb-3">
          <FreeTimes taskId={task.id} onScheduled={() => void onChanged()} />
          <DayStrip
            label={COPY.quick.when}
            today={today}
            days={7}
            locale={APP_LOCALE}
            value={task.dueDay}
            allowClear
            otherDateLabel={COPY.quick.otherDate}
            onChange={next => onMove(next.date)}
          />
        </div>
      )}
    </li>
  );
}
