'use client';

/** A page of the person's list, open or done, read again on demand. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { API_ROUTES } from '@/config/api-routes';
import type { TaskListPage } from '@/services/planner/tasks';
import { plannerCall } from './planner-call';
import { TODO_ADDED_EVENT } from './task-actions';

/** How many are asked for at first, and with each "more". */
const PAGE = 50;
/** The most one read hands over (TODOS_PER_PAGE_MAX on the server). */
const PAGE_MAX = 200;

export function useTodoList(state: 'open' | 'done') {
  const [page, setPage] = useState<TaskListPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const asked = useRef(0);

  const load = useCallback(async () => {
    const mine = ++asked.current;
    const read = await plannerCall<TaskListPage>(
      `${API_ROUTES.PLANNER_TASKS.BASE}?state=${state}&limit=${shown}`
    );
    // A slower, older answer does not put back what was just ticked off.
    if (mine !== asked.current) {
      return;
    }
    if (read.ok) {
      setPage(read.data);
    }
    setFailed(!read.ok);
  }, [state, shown]);

  useEffect(() => {
    void load();
    // One added from the create sheet, which opens over this page.
    window.addEventListener(TODO_ADDED_EVENT, load);
    return () => window.removeEventListener(TODO_ADDED_EVENT, load);
  }, [load]);

  const left = page?.more ?? 0;
  return {
    page,
    setPage,
    failed,
    load,
    /** Undefined when there is nothing more to show. */
    more:
      left > 0 && shown < PAGE_MAX
        ? { count: left, show: () => setShown(n => Math.min(PAGE_MAX, n + PAGE)) }
        : undefined,
  };
}
