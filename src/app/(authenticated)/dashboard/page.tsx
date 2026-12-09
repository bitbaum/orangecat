'use client';

import dynamic from 'next/dynamic';
import {
  DashboardHeader,
  DashboardInviteCTA,
  DashboardJourney,
  DashboardNameCard,
  DashboardProjects,
  DashboardSection,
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

  // Projects and drafts are what this page loads; with neither, the door (and
  // its examples) is the way in, and an empty "Your projects" box is not shown.
  const ownsNothing = safeProjects.length === 0 && totalDrafts === 0;

  // One column, in the order a person asks: does anything need me (the
  // header line and the Cat's pending questions), what do I want to do (the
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
              waiting={pendingActionsLoaded ? pendingActions.length : undefined}
              totalDrafts={totalDrafts}
              ownsNothing={ownsNothing}
            />
            {/* A name before anything else, while others still see `user_<hex>`. */}
            <DashboardNameCard profile={profile} />
            {/* The door: one sentence in, the right thing out. The Cat answers
                with a draft card, so this is the fastest route from wanting to
                having. */}
            <TheDoor
              // A person with nothing yet has nothing to recognise in an empty
              // box; the examples say what kind of sentence it takes.
              examples={safeProjects.length === 0 && totalDrafts === 0 ? DOOR_EXAMPLES : undefined}
            />
          </div>

          {pendingActions.length > 0 && (
            <DashboardSection id="dashboard-needs-you" title="Needs you">
              <div className="space-y-3">
                {pendingActions.map(action => (
                  <PendingActionsCard
                    key={action.id}
                    action={action}
                    onConfirm={handleConfirmAction}
                    onReject={handleRejectAction}
                  />
                ))}
              </div>
            </DashboardSection>
          )}

          <DashboardJourney />

          <CatNudges />

          <DashboardProjects projects={safeProjects} stats={projectStats} />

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
