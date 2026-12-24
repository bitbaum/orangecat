'use client';

/**
 * The Plan hub: Calendar, To-do and Done — one surface, three views.
 *
 * Mirrors MoneyTabs (SegmentedControl) so planning your days, ticking off
 * tasks and delegating them to Cat/bots feel like one connected workspace.
 */

import { usePathname, useSearchParams } from 'next/navigation';
import { CalendarDays, CheckCheck, ListChecks } from 'lucide-react';
import { SegmentedControl, type SegmentedItem } from '@/components/ui/SegmentedControl';
import { ROUTES } from '@/config/routes';

/** The part of the list at `?view=done`. */
export const DONE_VIEW = 'done';

const TABS: readonly SegmentedItem<string>[] = [
  {
    value: 'calendar',
    href: ROUTES.DASHBOARD.CALENDAR,
    label: 'Calendar',
    icon: CalendarDays,
  },
  {
    value: 'tasks',
    href: ROUTES.DASHBOARD.TASKS,
    label: 'To-do',
    icon: ListChecks,
  },
  {
    value: DONE_VIEW,
    href: `${ROUTES.DASHBOARD.TASKS}?view=${DONE_VIEW}`,
    label: 'Done',
    icon: CheckCheck,
  },
];

export function PlanTabs({ className }: { className?: string }) {
  const pathname = usePathname() ?? '';
  const searchParams = useSearchParams();
  const active = pathname.startsWith(ROUTES.DASHBOARD.CALENDAR)
    ? 'calendar'
    : searchParams?.get('view') === DONE_VIEW
      ? DONE_VIEW
      : 'tasks';

  return <SegmentedControl className={className} label="Plan" items={TABS} value={active} />;
}
