'use client';

/**
 * To-do. The page a person lands on is their own list: one line to add, one
 * tap to tick off. What is done is one tab away, at `?view=done`.
 */

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Loading from '@/components/Loading';
import EntityListShell from '@/components/entity/EntityListShell';
import { DONE_VIEW, PlanTabs } from '@/components/planner/PlanTabs';
import { useRequireAuth } from '@/hooks/useAuth';
import DoneListView from './components/DoneListView';
import MyListView from './components/MyListView';
import { COPY } from './components/my-list';

function TasksPageBody() {
  const { user, isLoading } = useRequireAuth();
  const done = useSearchParams()?.get('view') === DONE_VIEW;
  if (isLoading || !user) {
    return <Loading fullScreen message={COPY.loading} />;
  }
  return (
    <EntityListShell title={COPY.title} description={COPY.description}>
      <div className="oc-planner mx-auto flex max-w-2xl flex-col gap-8">
        <PlanTabs />
        {done ? <DoneListView /> : <MyListView />}
      </div>
    </EntityListShell>
  );
}

export default function TasksPage() {
  return (
    <Suspense fallback={<Loading fullScreen message={COPY.loading} />}>
      <TasksPageBody />
    </Suspense>
  );
}
