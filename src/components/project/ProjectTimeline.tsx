'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Activity } from 'lucide-react';
import TimelineComposer from '@/components/timeline/TimelineComposer';
import TimelineView from '@/components/timeline/TimelineView';
import { Card, CardContent } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Link from '@/components/ui/Link';
import { ROUTES } from '@/config/routes';
import { timelineService } from '@/services/timeline';

interface ProjectTimelineProps {
  projectId: string;
  projectTitle: string;
  isOwner: boolean;
}

export default function ProjectTimeline({
  projectId,
  projectTitle,
  isOwner,
}: ProjectTimelineProps) {
  const { user } = useAuth();
  const [showComposer, setShowComposer] = useState(false);
  const [timelineKey, setTimelineKey] = useState(0);
  // null while unknown. An empty wall was a heading, a sign-in card and "No
  // updates yet" — a screen of nothing on a phone. A visitor now sees the
  // section only when it holds something; the owner gets one line to start it.
  const [hasUpdates, setHasUpdates] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    timelineService
      .getProjectFeed(projectId, {}, { limit: 1 })
      .then(feed => !cancelled && setHasUpdates(feed.events.length > 0))
      .catch(() => !cancelled && setHasUpdates(false));
    return () => {
      cancelled = true;
    };
  }, [projectId, timelineKey]);

  const refreshTimeline = useCallback(() => {
    setTimelineKey(prev => prev + 1);
  }, []);

  const handlePostCreated = useCallback(() => {
    setShowComposer(false);
    refreshTimeline();
  }, [refreshTimeline]);

  if (hasUpdates === null || (!hasUpdates && !showComposer && !isOwner)) {
    return null;
  }

  if (!hasUpdates && !showComposer) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm text-fg-secondary">
        No updates on {projectTitle} yet.
        <Button size="sm" variant="secondary" onClick={() => setShowComposer(true)}>
          Post the first update
        </Button>
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Activity className="w-6 h-6 text-fg-primary" />
          <div>
            <h2 className="text-2xl font-semibold text-fg-primary">Project Updates</h2>
            <p className="text-sm text-fg-secondary">Insights and progress for {projectTitle}</p>
          </div>
        </div>
        {user && (
          <Button
            size="sm"
            variant={showComposer ? 'ghost' : 'secondary'}
            className="transition-all"
            onClick={() => setShowComposer(prev => !prev)}
          >
            {showComposer ? 'Cancel' : 'Post Update'}
          </Button>
        )}
      </div>

      {showComposer && user && (
        <TimelineComposer
          targetOwnerId={projectId}
          targetOwnerType="project"
          targetOwnerName={projectTitle}
          onPostCreated={handlePostCreated}
          onCancel={() => setShowComposer(false)}
          placeholder={`Share an update about ${projectTitle}...`}
          buttonText="Post Update"
          showBanner={false}
        />
      )}

      {!user && (
        <Card className="bg-surface-raised/40 border-subtle">
          <CardContent className="p-4">
            {/* "Sign in" with nothing to tap was a dead end; it now leads there and back. */}
            <p className="mb-0 text-sm text-fg-primary">
              <strong>Want to post updates?</strong>{' '}
              <Link
                href={`${ROUTES.AUTH_LOGIN}&from=${encodeURIComponent(ROUTES.PROJECTS.VIEW(projectId))}`}
                className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
              >
                Sign in
              </Link>{' '}
              to share progress about this project.
            </p>
          </CardContent>
        </Card>
      )}

      <TimelineView
        key={`project-timeline-${timelineKey}`}
        feedType="project"
        ownerId={projectId}
        ownerType="project"
        showComposer={false}
        compact={false}
        showFilters={false}
        emptyStateTitle="No updates yet"
        emptyStateDescription="Be the first to share a progress update."
        onPostCreated={handlePostCreated}
      />
    </div>
  );
}
