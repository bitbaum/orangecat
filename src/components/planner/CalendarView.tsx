'use client';

/**
 * Your calendar: a month, a week or a list, and a microphone. Say "dentist
 * Monday at nine at Chur" and it is in, with Undo; tap a day or an hour to
 * type instead. Your own entries, the tasks and reminders that fall due, and
 * a connected Google calendar, all in your own clock. Your Cat and your bots
 * read and write this same calendar.
 */

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { type ISODate } from '@bitbaum/whenkit';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { CalendarPageRow } from '@/services/planner/calendar-page';
import { parseQuickAdd, titleWithLinks } from '@/services/planner/quick-add';
import { AddSheet } from './calendar/AddSheet';
import { ConnectSheet } from './calendar/ConnectSheet';
import { CALENDAR_COPY } from './calendar/copy';
import { DayList } from './calendar/DayList';
import { CONNECT_PARAM, LinkedCalendars } from './calendar/LinkedCalendars';
import { EventSheet } from './calendar/EventSheet';
import {
  daysFrom,
  monthTitle,
  rangeFor,
  spanTitle,
  step,
  type CalendarMode,
} from './calendar/grid';
import { MonthView } from './calendar/MonthView';
import { PeriodNav } from './calendar/PeriodNav';
import { TodoLine } from './calendar/TodoLine';
import { useCalendarData } from './calendar/useCalendarData';
import { useCalendarWrites } from './calendar/useCalendarWrites';
import { VoiceButton } from './calendar/VoiceButton';
import { WeekView } from './calendar/WeekView';
import { browserToday } from './days';
import { useMyBots } from './HandOver';
import { LoadingRows } from './LoadingRows';
import { TodoSheet } from './todo/TodoSheet';
import { TryAgain } from './TryAgain';
import { DAY_PARAM, PLAN_PARAM } from './task-actions';

const MODES = (['month', 'week', 'list'] as const).map(value => ({
  value,
  label: CALENDAR_COPY.modes[value],
}));

export function CalendarView() {
  const isPhone = useMediaQuery('(max-width: 767px)');
  const weekWidth = isPhone ? 3 : 7;
  const [mode, setMode] = useState<CalendarMode>('month');
  const [anchor, setAnchor] = useState<ISODate>(browserToday);
  const [adding, setAdding] = useState<{
    day: ISODate;
    time: string | null;
    line?: string;
  } | null>(null);
  // Arriving from the to-do list with a task to give a time: the add sheet
  // opens on that day with the task's words already in the line.
  const params = useSearchParams();
  const planned = params?.get(PLAN_PARAM) ?? null;
  const plannedDay = params?.get(DAY_PARAM) ?? null;
  useEffect(() => {
    const asked = plannedDay && /^\d{4}-\d{2}-\d{2}$/.test(plannedDay) ? plannedDay : null;
    if (!planned) {
      // A link to a day (an entry's own address): the calendar opens on it.
      if (asked) {
        setAnchor(asked);
      }
      return;
    }
    const day = asked ?? browserToday();
    setAnchor(day);
    setAdding({ day, time: null, line: planned.slice(0, 200) });
  }, [planned, plannedDay]);
  // Bumped when a task was added, moved or done: the to-do line counts again.
  const [todoVersion, setTodoVersion] = useState(0);
  const [opened, setOpened] = useState<{ row: CalendarPageRow; day: ISODate } | null>(null);
  const [busy, setBusy] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [linkedVersion, setLinkedVersion] = useState(0);
  // Arriving from "Manage" on the to-do list: the Connect sheet opens.
  const connectAsked = params?.get(CONNECT_PARAM) === '1';
  useEffect(() => {
    if (connectAsked) {
      setConnecting(true);
    }
  }, [connectAsked]);

  const range = rangeFor(mode, anchor, weekWidth);
  const data = useCalendarData(range.from, range.to);
  const today = data.page?.today ?? browserToday();
  /** What is on the screen was read for these days. */
  const shown = data.read;

  const title =
    mode === 'month'
      ? monthTitle(anchor)
      : spanTitle(range.from, mode === 'list' ? range.to : range.to);

  const bots = useMyBots();
  const { add, addTask } = useCalendarWrites({
    anchor,
    today,
    setBusy,
    setAnchor,
    reload: data.reload,
    onTaskChanged: () => setTodoVersion(v => v + 1),
  });

  /** What was said: read it, and add it at once when it says what. */
  function spoken(words: string) {
    const entry = parseQuickAdd(words, today);
    if (!entry.title) {
      toast.error(CALENDAR_COPY.notHeard, {
        action: { label: CALENDAR_COPY.add, onClick: () => setAdding({ day: anchor, time: null }) },
      });
      return;
    }
    void add({ ...entry, title: titleWithLinks(entry), day: entry.day ?? anchor });
  }

  const todoChanged = () => {
    setTodoVersion(v => v + 1);
    void data.reload();
  };
  const open = (row: CalendarPageRow, day: ISODate) => setOpened({ row, day });

  return (
    <div className="oc-planner mx-auto flex w-full max-w-6xl flex-col gap-4 pb-8">
      <div className="flex items-center gap-2">
        <h1 className="mb-0 mr-auto min-w-0 truncate text-xl font-semibold tracking-display text-fg-primary sm:text-2xl">
          {title}
        </h1>
        <PeriodNav
          away={mode === 'month' ? anchor.slice(0, 7) !== today.slice(0, 7) : anchor !== today}
          onPrevious={() => setAnchor(a => step(mode, a, -1, weekWidth))}
          onToday={() => setAnchor(today)}
          onNext={() => setAnchor(a => step(mode, a, 1, weekWidth))}
        />
      </div>
      <div className="flex items-center gap-2">
        <SegmentedControl
          items={MODES}
          value={mode}
          onChange={setMode}
          label={CALENDAR_COPY.modesLabel}
          className="flex-1 sm:max-w-sm"
        />
        <VoiceButton onSpoken={spoken} />
        <button
          type="button"
          onClick={() => setAdding({ day: anchor, time: null })}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-fg-primary px-4 text-sm font-medium text-fg-inverted"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {CALENDAR_COPY.add}
        </button>
      </div>

      <LinkedCalendars version={linkedVersion} onConnect={() => setConnecting(true)} />
      <TodoLine version={todoVersion} />

      {data.failed && (
        <TryAgain
          message={shown ? CALENDAR_COPY.stale : CALENDAR_COPY.failed}
          onRetry={() => void data.reload()}
        />
      )}
      {!data.failed && !shown && <LoadingRows label={CALENDAR_COPY.loading} rows={1} />}

      {mode === 'month' && (
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <div className="lg:flex-1">
            <MonthView
              anchor={anchor}
              today={today}
              selected={anchor}
              byDay={data.byDay}
              onSelect={setAnchor}
              onOpen={open}
            />
          </div>
          <div className="lg:w-80">
            <DayList
              days={[anchor]}
              today={today}
              byDay={data.byDay}
              onOpen={open}
              onAdd={day => setAdding({ day, time: null })}
              // Until it is read nobody knows whether the day is empty.
              showEmpty={shown}
              showHeading
            />
          </div>
        </div>
      )}
      {mode === 'week' && (
        <WeekView
          days={daysFrom(range.from, weekWidth)}
          today={today}
          zone={data.page?.zone ?? null}
          byDay={data.byDay}
          onOpen={open}
          onAddAt={(day, time) => setAdding({ day, time })}
          onSelectDay={day => {
            setAnchor(day);
            setMode('month');
          }}
        />
      )}
      {mode === 'list' &&
        (shown && data.byDay.size === 0 ? (
          <p className="mb-0 py-10 text-center text-base text-fg-secondary">
            {CALENDAR_COPY.emptyList}
          </p>
        ) : (
          <DayList
            days={daysFrom(range.from, 31)}
            today={today}
            byDay={data.byDay}
            onOpen={open}
            showEmpty={false}
          />
        ))}

      {data.page?.googleNote && (
        <p className="mb-0 text-sm text-fg-secondary">{data.page.googleNote}</p>
      )}
      {data.page?.zone && (
        <p className="mb-0 text-xs text-fg-tertiary">Times in {data.page.zone}.</p>
      )}

      <AddSheet
        open={adding !== null}
        today={today}
        day={adding?.day ?? anchor}
        time={adding?.time ?? null}
        line={adding?.line}
        busy={busy}
        onClose={() => setAdding(null)}
        onAdd={add}
        onAddTask={addTask}
      />
      <ConnectSheet
        open={connecting}
        onClose={() => setConnecting(false)}
        onChanged={() => {
          setLinkedVersion(v => v + 1);
          void data.reload();
        }}
      />
      <EventSheet
        row={opened && !opened.row.taskId ? opened.row : null}
        day={opened?.day ?? null}
        today={today}
        onClose={() => setOpened(null)}
        onChanged={data.reload}
        onTaskAdded={todoChanged}
      />
      <TodoSheet
        id={opened?.row.taskId ?? null}
        bots={bots}
        onClose={() => setOpened(null)}
        onChanged={todoChanged}
        onPlan={(line, day) => {
          setOpened(null);
          setAdding({ day: day && day >= today ? day : today, time: null, line });
        }}
      />
    </div>
  );
}
