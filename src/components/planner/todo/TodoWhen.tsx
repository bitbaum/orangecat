'use client';

/** When a to-do is due, whether it rings, and how often it comes back. */
import { useState } from 'react';
import { formatTime, isWallTime, type ISODate } from '@bitbaum/whenkit';
import { DayStrip } from '@bitbaum/whenkit/react';
import { SettingToggleRow } from '@/components/ui/SettingToggleRow';
import type { Todo } from '@/services/planner/todo-shape';
import { APP_LOCALE } from '@/utils/locale';
import { dayChip } from '../days';
import { RepeatChips, TimeChips } from '../WhenChips';
import { TODO_COPY as C } from './copy';
import { dueText, type TodoEdit } from './todo-calls';

export function TodoWhen({
  todo,
  today,
  save,
}: {
  todo: Todo;
  today: ISODate;
  save: (edit: TodoEdit) => Promise<string | null>;
}) {
  const [error, setError] = useState<string | null>(null);
  const day = todo.due_day;
  const time = todo.due_time && isWallTime(todo.due_time) ? todo.due_time : null;
  const change = (edit: TodoEdit) => void save(edit).then(setError);

  return (
    <div className="flex flex-col gap-3">
      {day && day < today && (
        <p className="mb-0 text-sm text-status-negative">{C.late(dayChip(day, today))}</p>
      )}
      <DayStrip
        label={C.day}
        today={today}
        days={7}
        locale={APP_LOCALE}
        value={day}
        allowClear
        otherDateLabel={C.otherDate}
        onChange={next => change({ due: dueText(next.date, time) })}
      />
      {day && (
        <TimeChips
          label={C.time}
          none={C.noTime}
          value={time}
          exact
          onChange={next => change({ due: dueText(day, next) })}
        />
      )}
      <SettingToggleRow
        label={C.remind}
        detail={
          !day
            ? C.remindNeedsDay
            : todo.reminder && time
              ? C.remindAt(formatTime(time, APP_LOCALE))
              : undefined
        }
        checked={todo.reminder}
        disabled={!day}
        onCheckedChange={reminder => change({ reminder })}
      />
      <RepeatChips value={todo.repeats} onChange={repeats => change({ repeats })} />
      {todo.repeats && day && (
        <p className="mb-0 text-sm text-fg-secondary">
          {C.repeats(todo.repeats.words, dayChip(day, today))}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-0 text-sm text-status-negative">
          {error}
        </p>
      )}
    </div>
  );
}
