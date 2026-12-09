'use client';

/**
 * The Plan hub: Calendar, To-do and All tasks — one surface, three views.
 *
 * Mirrors MoneyTabs (SegmentedControl) so planning your days, ticking off
 * tasks and delegating them to Cat/bots feel like one connected workspace.
 */

import { usePathname, useSearchParams } from 'next/navigation';
import { CalendarDays, ClipboardList, ListChecks } from 'lucide-react';
import { SegmentedControl, type SegmentedItem } from '@/components/ui/SegmentedControl';
import { ROUTES } from '@/config/routes';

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
    value: 'all',
    href: `${ROUTES.DASHBOARD.TASKS}?view=all`,
    label: 'All tasks',
    icon: ClipboardList,
  },
];

export function PlanTabs({ className }: { className?: string }) {
  const pathname = usePathname() ?? '';
  const searchParams = useSearchParams();
  const active = pathname.startsWith(ROUTES.DASHBOARD.CALENDAR)
    ? 'calendar'
    : searchParams?.get('view') === 'all'
      ? 'all'
      : 'tasks';

  return <SegmentedControl className={className} label="Plan" items={TABS} value={active} />;
}
