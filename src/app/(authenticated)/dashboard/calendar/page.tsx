'use client';

/**
 * Your calendar (components/planner/CalendarView): a month, a week or a
 * list, and a microphone to add to it.
 */

import { Suspense } from 'react';
import Loading from '@/components/Loading';
import { CalendarView } from '@/components/planner/CalendarView';
import { PlanTabs } from '@/components/planner/PlanTabs';
import { useRequireAuth } from '@/hooks/useAuth';

export default function CalendarPage() {
  const { user, isLoading } = useRequireAuth();
  if (isLoading || !user) {
    return <Loading fullScreen message="Loading your calendar..." />;
  }
  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <Suspense fallback={null}>
        <div className="mx-auto mb-5 max-w-6xl">
          <PlanTabs />
        </div>
      </Suspense>
      {/* The view reads ?plan= and ?day= (a task being given a time). */}
      <Suspense fallback={<Loading fullScreen message="Loading your calendar..." />}>
        <CalendarView />
      </Suspense>
    </div>
  );
}
