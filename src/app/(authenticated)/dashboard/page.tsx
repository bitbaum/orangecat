'use client';

import dynamic from 'next/dynamic';
import {
  DashboardHeader,
  DashboardInviteCTA,
  DashboardJourney,
  DashboardNameCard,
  DashboardNeedsYou,
  DashboardProjects,
  DashboardThings,
} from '@/components/dashboard/sections';
import { CatNudges } from '@/components/dashboard/CatNudges';
import { DashboardSkeleton } from '@/components/dashboard/DashboardSkeleton';
import { TheDoor } from '@/components/map/TheDoor';
import { DOOR_EXAMPLES } from '@/config/cat-door';
import { PendingActionsCard } from '@/components/ai-chat/PendingActionsCard';
import { useDashboard } from './useDashboard';

const DashboardTimeline = dynamic(
  () => import('@/components/dashboard/DashboardTimeline').then(mod => mod.DashboardTimeline),
  {
    ssr: false,
    loading: () => (
      <div className="oc-surface oc-surface-padding">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-surface-raised rounded w-1/4"></div>
          <div className="h-24 bg-surface-raised rounded"></div>
          <div className="h-24 bg-surface-raised rounded"></div>
        </div>
      </div>
    ),
  }
);

export default function DashboardPage() {
  const {
    user,
    profile,
    hydrated,
    localLoading,
    timelineFeed,
    timelineLoading,
    timelineError,
    pendingActions,
    pendingActionsLoaded,
    things,
    needs,
    safeProjects,
    totalDrafts,
    projectStats,
    reloadTimeline,
    handleConfirmAction,
    handleRejectAction,
  } = useDashboard();

  // /dashboard renders the dashboard. It used to router.replace() everyone to
  // the Cat hub ("Cat-first", 2026-07-13), which made the surface unreachable:
  // the sidebar, the mobile tab bar, the breadcrumb "Dashboard" crumb, the 404
  // page and every RouteError recovery link all point here, so all of them
  // silently landed on /dashboard/cat — the destination the "Cat" nav item
  // already owned. Since 2026-12-07 (journey review N1) this is the one home:
  // every sign-in lands here (lib/auth/landing.ts); the Cat is the conversation.

  // Until the account is known (and while a signed-out visitor is sent to
  // sign-in) the page keeps drawing the route's own skeleton. A full-screen
  // spinner here replaced loading.tsx with a different screen and then with
  // the page: three loading states and the column jumping on a phone.
  if (!hydrated || localLoading || !user) {
    return <DashboardSkeleton />;
  }

  // With nothing made yet, the door (and its examples) is the way in. "Nothing"
  // counts everything a person can have: Home used to look at projects alone,
  // so somebody with only products or services got the newcomer's page.
  // Not said before the answer is in: a seller is not shown the newcomer's page for a moment.
  const ownsNothing = safeProjects.length === 0 && totalDrafts === 0 && things?.length === 0;
  // Only projects: the list with what they raised. Anything else too: one list of all of it.
  const onlyProjects = (things ?? []).every(thing => thing.type === 'project');

  // The Cat's questions stay cards with their own yes and no; the list holds
  // the same questions as rows, so those are left out of the rows here.
  const asked = new Set(pendingActions.map(action => `question:${action.id}`));
  const needsRows = needs.items?.filter(item => !asked.has(item.key)) ?? null;
  const needsCount =
    needsRows && pendingActionsLoaded
      ? pendingActions.length + needsRows.filter(item => item.group !== 'offer').length
      : undefined;
  // The Cat's offers stand in the same list: the header line names them as suggestions.
  const suggestionCount = needsRows?.filter(item => item.group === 'offer').length ?? 0;

  // One column, in the order a person asks: does anything need me (the
  // header line and the "Needs you" list), what do I want to do (the
  // door), what could I do next (setup, while unfinished, and the Cat's
  // suggestions), what do I have (projects), what is everyone else doing (the
  // feed). Each section is a heading and one list — no card around a card.
  // It replaced a stack of a dozen cards where "18 projects" appeared three
  // times, three tiles said 0, a finished checklist kept its 100% bar, and
  // each project took a whole phone screen to show its first letter.
  return (
    <div className="oc-page oc-interface">
      <div className="oc-page-container pb-8">
        <div className="mx-auto max-w-2xl space-y-8">
          <div className="space-y-5">
            <DashboardHeader
              profile={profile}
              waiting={needsCount}
              ownsNothing={ownsNothing}
              suggestions={suggestionCount}
            />
            {/* A name before anything else, while others still see `user_<hex>`. */}
            <DashboardNameCard profile={profile} />
            {/* The door: one sentence in, the right thing out. The Cat answers
                with a draft card, so this is the fastest route from wanting to
                having. */}
            <TheDoor
              // A person with nothing yet has nothing to recognise in an empty
              // box; the examples say what kind of sentence it takes.
              examples={ownsNothing ? DOOR_EXAMPLES : undefined}
            />
          </div>

          <DashboardNeedsYou
            items={needsRows}
            failed={needs.failed}
            onRetry={() => void needs.reload()}
            onSettled={needs.settle}
            cards={pendingActions.length}
          >
            {pendingActions.map(action => (
              <PendingActionsCard
                key={action.id}
                action={action}
                onConfirm={handleConfirmAction}
                onReject={handleRejectAction}
              />
            ))}
          </DashboardNeedsYou>

          <DashboardJourney />

          <CatNudges />

          {onlyProjects ? (
            <DashboardProjects projects={safeProjects} stats={projectStats} />
          ) : (
            <DashboardThings things={things ?? []} />
          )}

          <DashboardTimeline
            timelineFeed={timelineFeed}
            isLoading={timelineLoading}
            error={timelineError}
            onRefresh={reloadTimeline}
          />

          <DashboardInviteCTA profile={profile} userId={user.id} />
        </div>
      </div>
    </div>
  );
}
