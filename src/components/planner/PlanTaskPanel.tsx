'use client';

/**
 * Give a to-do its time. Opened from a to-do's day: the next free times in
 * your calendar before its deadline (services/planner/when-to-do.ts), one
 * tap to put it there; or just a day, as before.
 *
 * The owner, 2026-11-15: a to-do should not float; "it should be easy for me
 * to add the date and time so I can actually do it", and since OrangeCat sees
 * the calendar, it should suggest when.
 */
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ChipGroup, DayStrip } from '@bitbaum/whenkit/react';
import { API_ROUTES } from '@/config/api-routes';
import { ROUTES } from '@/config/routes';
import type { TimeSuggestion } from '@/services/planner/when-to-do';
import { APP_LOCALE } from '@/utils/locale';
import { browserTimeZone } from '@/utils/timezone';

export const PLAN_COPY = {
  times: 'Free in your calendar',
  none: 'Nothing free before its deadline. Pick a day instead.',
  loading: 'Finding a free time…',
  day: 'Or just a day',
  otherDate: 'Another date…',
  scheduled: (label: string) => `In your calendar: ${label}`,
  open: 'Open calendar',
  failed: 'That could not be put in your calendar. Try again.',
} as const;

export function PlanTaskPanel({
  taskId,
  today,
  dueDay,
  onDay,
  onScheduled,
}: {
  taskId: string;
  today: string;
  dueDay: string | null;
  /** Just a day (or none), as the list always allowed. */
  onDay: (day: string | null) => void;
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
      toast.error(PLAN_COPY.failed);
      return;
    }
    toast.success(PLAN_COPY.scheduled(picked?.label ?? start.replace('T', ' ')), {
      action: {
        label: PLAN_COPY.open,
        onClick: () => window.location.assign(ROUTES.DASHBOARD.CALENDAR),
      },
    });
    onScheduled();
  }

  return (
    <div className="flex flex-col gap-3">
      {times === null ? (
        <p className="mb-0 text-sm text-fg-tertiary" role="status">
          {PLAN_COPY.loading}
        </p>
      ) : times.length > 0 ? (
        <div aria-busy={busy}>
          <ChipGroup
            label={PLAN_COPY.times}
            options={times.map(t => ({ value: t.start, label: t.label }))}
            value={null}
            onChange={start => void schedule(start)}
          />
        </div>
      ) : (
        <p className="mb-0 text-sm text-fg-tertiary">{PLAN_COPY.none}</p>
      )}
      <DayStrip
        label={PLAN_COPY.day}
        today={today}
        days={7}
        locale={APP_LOCALE}
        value={dueDay}
        allowClear
        otherDateLabel={PLAN_COPY.otherDate}
        onChange={next => onDay(next.date)}
      />
    </div>
  );
}
