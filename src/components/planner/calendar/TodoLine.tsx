'use client';

/**
 * The way from the calendar to the to-do list, and what waits there: "To-do ·
 * 2 late · 1 due today". A task with no day never shows in a calendar, so
 * without this line a person planning their week does not see what is late.
 */

import { useEffect, useState } from 'react';
import Link from '@/components/ui/Link';
import { ListChecks } from 'lucide-react';
import { API_ROUTES } from '@/config/api-routes';
import { ROUTES } from '@/config/routes';
import type { TaskListPage } from '@/services/planner/tasks';
import { browserTimeZone } from '@/utils/timezone';
import { CALENDAR_COPY } from './copy';

/** How many are late and how many are due today. Pure. */
export function todoCounts(list: TaskListPage): { late: number; today: number } {
  return {
    late: list.tasks.filter(t => t.dueDay && t.dueDay < list.today).length,
    today: list.tasks.filter(t => t.dueDay === list.today).length,
  };
}

/** "2 late · 1 due today", or "nothing due". Pure. */
export function todoWords(counts: { late: number; today: number }): string {
  return (
    [
      counts.late > 0 ? CALENDAR_COPY.list.late(counts.late) : null,
      counts.today > 0 ? CALENDAR_COPY.list.today(counts.today) : null,
    ]
      .filter(Boolean)
      .join(' · ') || CALENDAR_COPY.list.clear
  );
}

export function TodoLine({
  version,
}: {
  /** Changes when a task was added, moved or done. */ version: number;
}) {
  const [counts, setCounts] = useState<{ late: number; today: number } | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`${API_ROUTES.PLANNER_TASKS.BASE}?zone=${encodeURIComponent(browserTimeZone())}`)
      .then(res => (res.ok ? res.json() : null))
      .then((json: { data?: TaskListPage } | null) => {
        if (live && json?.data) {
          setCounts(todoCounts(json.data));
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [version]);
  return (
    <Link
      href={ROUTES.DASHBOARD.TASKS}
      className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-default px-4 text-sm text-fg-primary hover:bg-surface-raised"
    >
      <ListChecks className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="font-medium">{CALENDAR_COPY.list.open}</span>
      {counts && (
        <span className={counts.late > 0 ? 'text-status-negative' : 'text-fg-secondary'}>
          {todoWords(counts)}
        </span>
      )}
    </Link>
  );
}
