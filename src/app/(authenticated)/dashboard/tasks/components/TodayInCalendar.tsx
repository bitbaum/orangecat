'use client';

/**
 * Today's calendar, above the to-do list: what the day already holds, so a
 * person deciding what to do next sees how much of the day is left. Each
 * line and the heading lead to the calendar.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { formatTime, isWallTime } from '@bitbaum/whenkit';
import { API_ROUTES } from '@/config/api-routes';
import { ROUTES } from '@/config/routes';
import type { CalendarPage, CalendarPageRow } from '@/services/planner/calendar-page';
import { APP_LOCALE } from '@/utils/locale';
import { browserTimeZone } from '@/utils/timezone';

export const TODAY_COPY = {
  title: 'Today in your calendar',
  open: 'Open calendar',
  empty: 'Nothing in your calendar today.',
  more: (n: number) => `and ${n} more`,
} as const;

const SHOWN_MAX = 3;

/** What holds the day: not the tasks, which are the list underneath. Pure. */
export function calendarRowsToday(page: CalendarPage): CalendarPageRow[] {
  return (page.byDay.find(d => d.day === page.today)?.rows ?? [])
    .filter(r => r.source !== 'task' && r.source !== 'reminder')
    .sort((a, b) => (a.startMinute ?? -1) - (b.startMinute ?? -1));
}

export function TodayInCalendar({ today }: { today: string }) {
  const [rows, setRows] = useState<CalendarPageRow[] | null>(null);
  useEffect(() => {
    let live = true;
    const q = new URLSearchParams({ from: today, to: today, zone: browserTimeZone() });
    fetch(`${API_ROUTES.CALENDAR.BASE}?${q.toString()}`)
      .then(res => (res.ok ? res.json() : null))
      .then((json: { data?: CalendarPage } | null) => {
        if (live && json?.data) {
          setRows(calendarRowsToday(json.data));
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [today]);
  if (!rows) {
    return null;
  }
  const start = (r: CalendarPageRow) => {
    const first = r.time.split(' to ')[0];
    return isWallTime(first) ? formatTime(first, APP_LOCALE) : first;
  };
  return (
    <section aria-label={TODAY_COPY.title} className="flex flex-col gap-2">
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
      {rows.length === 0 ? (
        <p className="mb-0 px-1 text-sm text-fg-secondary">{TODAY_COPY.empty}</p>
      ) : (
        <ul className="m-0 list-none overflow-hidden rounded-2xl border border-default bg-surface-base p-0">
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
    </section>
  );
}
