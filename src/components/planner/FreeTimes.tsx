'use client';

/**
 * The next free times in your calendar for a to-do, before its deadline
 * (services/planner/when-to-do.ts): one tap puts it there. Sits in the task's
 * panel above the day strip and the next steps (MyListView, TaskNextSteps).
 *
 * The owner, 2026-11-15: a to-do should not float; "it should be easy for me
 * to add the date and time so I can actually do it", and since OrangeCat sees
 * the calendar, it should suggest when.
 */
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ChipGroup } from '@bitbaum/whenkit/react';
import { API_ROUTES } from '@/config/api-routes';
import { ROUTES } from '@/config/routes';
import type { TimeSuggestion } from '@/services/planner/when-to-do';
import { browserTimeZone } from '@/utils/timezone';

export const FREE_TIMES_COPY = {
  times: 'Free in your calendar',
  none: 'Nothing free before its deadline. Pick a day instead.',
  loading: 'Finding a free time…',
  scheduled: (label: string) => `In your calendar: ${label}`,
  open: 'Open calendar',
  failed: 'That could not be put in your calendar. Try again.',
} as const;

export function FreeTimes({
  taskId,
  onScheduled,
}: {
  taskId: string;
  /** It is in the calendar now: the list reloads. */
  onScheduled: () => void;
}) {
  const [times, setTimes] = useState<TimeSuggestion[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`${API_ROUTES.PLANNER_TASKS.WHEN(taskId)}?zone=${encodeURIComponent(browserTimeZone())}`)
      .then(r => r.json())
      .then((j: { data?: { suggestions?: TimeSuggestion[] } }) => {
        if (live) {
          setTimes(j.data?.suggestions ?? []);
        }
      })
      .catch(() => live && setTimes([]));
    return () => {
      live = false;
    };
  }, [taskId]);

  async function schedule(start: string) {
    const picked = times?.find(t => t.start === start);
    setBusy(true);
    const res = await fetch(API_ROUTES.PLANNER_TASKS.WHEN(taskId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start, zone: browserTimeZone() }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      toast.error(FREE_TIMES_COPY.failed);
      return;
    }
    toast.success(FREE_TIMES_COPY.scheduled(picked?.label ?? start.replace('T', ' ')), {
      action: {
        label: FREE_TIMES_COPY.open,
        onClick: () => window.location.assign(ROUTES.DASHBOARD.CALENDAR),
      },
    });
    onScheduled();
  }

  if (times === null) {
    return (
      <p className="mb-0 text-sm text-fg-tertiary" role="status">
        {FREE_TIMES_COPY.loading}
      </p>
    );
  }
  if (times.length === 0) {
    return <p className="mb-0 text-sm text-fg-tertiary">{FREE_TIMES_COPY.none}</p>;
  }
  return (
    <div aria-busy={busy}>
      <ChipGroup
        label={FREE_TIMES_COPY.times}
        options={times.map(t => ({ value: t.start, label: t.label }))}
        value={null}
        onChange={start => void schedule(start)}
      />
    </div>
  );
}
