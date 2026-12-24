'use client';

/**
 * The calendar, above the to-do list. A calendar says what happens when; the
 * list says what to do. So this shows which calendars are read, what today
 * already holds (how much of the day is left), and what is coming up in the
 * next two weeks, each with "What should I prepare?": the to-dos that get
 * the person ready for it, a tap to put them on the list below.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from '@/components/ui/Link';
import { ChevronRight, ListPlus } from 'lucide-react';
import { addDays, formatTime, isWallTime } from '@bitbaum/whenkit';
import { API_ROUTES } from '@/config/api-routes';
import { ROUTES } from '@/config/routes';
import { LinkedCalendars } from '@/components/planner/calendar/LinkedCalendars';
import { dayChip } from '@/components/planner/days';
import { LoadingRows } from '@/components/planner/LoadingRows';
import { plannerCall } from '@/components/planner/planner-call';
import { PrepareFor } from '@/components/planner/PrepareFor';
import { ReadyFromCat } from '@/components/planner/ReadyFromCat';
import { TryAgain } from '@/components/planner/TryAgain';
import type { CalendarPage, CalendarPageRow } from '@/services/planner/calendar-page';
import { APP_LOCALE } from '@/utils/locale';

export const TODAY_COPY = {
  title: 'Your calendar',
  today: 'Today',
  open: 'Open calendar',
  loading: 'Loading your calendar',
  failed: 'Your calendar could not be loaded.',
  empty: 'Nothing in your calendar today.',
  more: (n: number) => `and ${n} more`,
  ahead: 'Coming up · get ready',
  prepare: (title: string) => `Get ready for ${title}`,
} as const;

const SHOWN_MAX = 3;
const AHEAD_DAYS = 14;
const AHEAD_MAX = 4;

type DayRow = CalendarPageRow & { day: string };

/** What holds the day: not the tasks, which are the list underneath. Pure. */
export function calendarRowsToday(page: CalendarPage): CalendarPageRow[] {
  return calendarRowsOn(page, page.today);
}

function calendarRowsOn(page: CalendarPage, day: string): CalendarPageRow[] {
  return (page.byDay.find(d => d.day === day)?.rows ?? [])
    .filter(r => r.source !== 'task' && r.source !== 'reminder')
    .sort((a, b) => (a.startMinute ?? -1) - (b.startMinute ?? -1));
}

/** The next entries after today, soonest first, a few at most. Pure. */
export function calendarRowsAhead(page: CalendarPage, max = AHEAD_MAX): DayRow[] {
  return page.byDay
    .filter(d => d.day > page.today)
    .sort((a, b) => a.day.localeCompare(b.day))
    .flatMap(d => calendarRowsOn(page, d.day).map(r => ({ ...r, day: d.day })))
    .slice(0, max);
}

const start = (r: CalendarPageRow) => {
  const first = r.time.split(' to ')[0];
  return isWallTime(first) ? formatTime(first, APP_LOCALE) : first;
};

export function TodayInCalendar({
  today,
  taskTitles = [],
  onTaskAdded,
}: {
  today: string;
  /** What is on the list already, so a suggestion already kept shows as kept. */
  taskTitles?: readonly string[];
  onTaskAdded?: () => void;
}) {
  const [page, setPage] = useState<CalendarPage | null>(null);
  const [preparing, setPreparing] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current;
    setFailed(false);
    const q = new URLSearchParams({ from: today, to: addDays(today, AHEAD_DAYS) });
    const read = await plannerCall<CalendarPage>(`${API_ROUTES.CALENDAR.BASE}?${q.toString()}`);
    if (mine !== asked.current) {
      return;
    }
    if (read.ok) {
      setPage(read.data);
    }
    setFailed(!read.ok);
  }, [today]);
  useEffect(() => {
    void load();
  }, [load]);
  if (!page) {
    return failed ? (
      <TryAgain message={TODAY_COPY.failed} onRetry={() => void load()} />
    ) : (
      <LoadingRows label={TODAY_COPY.loading} rows={1} />
    );
  }
  const rows = calendarRowsToday(page);
  const ahead = calendarRowsAhead(page);
  const list =
    'm-0 list-none overflow-hidden rounded-2xl border border-default bg-surface-base p-0';
  return (
    <section aria-label={TODAY_COPY.title} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 className="mb-0 text-sm font-semibold text-fg-secondary">{TODAY_COPY.title}</h2>
        <Link
          href={ROUTES.DASHBOARD.CALENDAR}
          className="inline-flex min-h-11 items-center gap-1 text-sm text-fg-secondary hover:text-fg-primary"
        >
          {TODAY_COPY.open}
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      <LinkedCalendars />
      <ReadyFromCat today={today} existing={taskTitles} onAdded={() => onTaskAdded?.()} />
      {rows.length === 0 ? (
        <p className="mb-0 px-1 text-sm text-fg-secondary">{TODAY_COPY.empty}</p>
      ) : (
        <ul className={list} aria-label={TODAY_COPY.today}>
          {rows.slice(0, SHOWN_MAX).map((r, i) => (
            <li key={`${r.title}-${i}`} className="border-b border-subtle last:border-b-0">
              <Link
                href={r.href ?? ROUTES.DASHBOARD.CALENDAR}
                className="flex min-h-11 items-center gap-3 px-4 py-2 hover:bg-surface-raised"
              >
                <span className="w-20 shrink-0 text-sm tabular-nums text-fg-secondary">
                  {start(r)}
                </span>
                <span className="min-w-0 flex-1 truncate text-base text-fg-primary">{r.title}</span>
                {r.calendarName && (
                  <span className="shrink-0 text-xs text-fg-tertiary">{r.calendarName}</span>
                )}
              </Link>
            </li>
          ))}
          {rows.length > SHOWN_MAX && (
            <li className="px-4 py-2 text-sm text-fg-secondary">
              {TODAY_COPY.more(rows.length - SHOWN_MAX)}
            </li>
          )}
        </ul>
      )}
      {ahead.length > 0 && (
        <>
          <h3 className="mb-0 px-1 text-sm font-semibold text-fg-secondary">{TODAY_COPY.ahead}</h3>
          <ul className={list}>
            {ahead.map((r, i) => {
              const key = `${r.day}-${r.title}-${i}`;
              const open = preparing === key;
              return (
                <li key={key} className="border-b border-subtle last:border-b-0">
                  <div className="flex min-h-11 items-center gap-3 py-1 pl-4 pr-1">
                    <span className="w-20 shrink-0 text-sm text-fg-secondary">
                      {dayChip(r.day, today)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base text-fg-primary">{r.title}</span>
                      {r.calendarName && (
                        <span className="block text-xs text-fg-tertiary">{r.calendarName}</span>
                      )}
                    </span>
                    <button
                      type="button"
                      aria-label={TODAY_COPY.prepare(r.title)}
                      aria-expanded={open}
                      onClick={() => setPreparing(open ? null : key)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg-secondary hover:bg-surface-raised hover:text-fg-primary"
                    >
                      <ListPlus className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                  {open && (
                    <div className="px-4 pb-3">
                      <PrepareFor
                        entry={{
                          title: r.title,
                          day: r.day,
                          time: r.time,
                          location: r.location,
                        }}
                        today={today}
                        existing={taskTitles}
                        onAdded={onTaskAdded}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
