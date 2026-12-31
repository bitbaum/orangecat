'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { useRequireAuth } from '@/hooks/useAuth';
import { selectDraftProjects, useProjectStore } from '@/stores/projectStore';
import { useTimelineEvents } from '@/hooks/useTimelineEvents';
import { logger } from '@/utils/logger';
import { toast } from 'sonner';
import { PLATFORM_DEFAULT_CURRENCY } from '@/config/currencies';
import { usePendingActions } from '@/components/ai-chat/PendingActionsCard';
import { useNeedsYou } from '@/hooks/useNeedsYou';
import { API_ROUTES } from '@/config/api-routes';
import { unwrapApiResponse } from '@/lib/api/client-response';
import type { Thing } from '@/domain/things/service';
import { useDashboardTimeline } from './useDashboardTimeline';

export function useDashboard() {
  const { user, profile, isLoading, hydrated } = useRequireAuth();
  const { projects, loadProjects } = useProjectStore();
  useTimelineEvents();
  const { getPendingActions, confirmAction, rejectAction } = usePendingActions();

  const [localLoading, setLocalLoading] = useState(true);
  const [pendingActions, setPendingActions] = useState<
    Awaited<ReturnType<typeof getPendingActions>>
  >([]);
  // Tells "no pending actions" apart from "not loaded yet", so the header
  // does not count zero before getPendingActions() resolves.
  const [pendingActionsLoaded, setPendingActionsLoaded] = useState(false);
  // Everything the person has, not only projects: null until it answered, so
  // a seller with products is not taken for a newcomer while it loads. When
  // it cannot be read, Home goes by the projects alone, as it did before.
  const [things, setThings] = useState<Thing[] | null>(null);
  const needs = useNeedsYou(Boolean(user?.id && hydrated));

  useEffect(() => {
    if (!user?.id || !hydrated) {
      return;
    }
    let cancelled = false;
    fetch(API_ROUTES.THINGS)
      .then(res => unwrapApiResponse<{ things: Thing[] }>(res, ''))
      .then(data => !cancelled && setThings(data.things))
      .catch(error => {
        logger.error('Failed to load things', { error }, 'Dashboard');
        if (!cancelled) {
          setThings([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, hydrated]);

  const { timelineFeed, timelineLoading, timelineError, reloadTimeline } = useDashboardTimeline({
    userId: user?.id,
    hydrated,
  });

  useEffect(() => {
    if (hydrated) {
      setLocalLoading(false);
    }
  }, [hydrated]);

  useEffect(() => {
    if (!user?.id || !hydrated) {
      return;
    }
    let cancelled = false;
    getPendingActions()
      .then(actions => {
        if (!cancelled) {
          setPendingActions(actions);
        }
      })
      .catch(error => {
        if (!cancelled) {
          logger.error('Failed to load pending actions', { error }, 'Dashboard');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPendingActionsLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, hydrated, getPendingActions]);

  useEffect(() => {
    if (user?.id && hydrated) {
      loadProjects(user.id)
        .then(() => {
          const currentProjects = useProjectStore.getState().projects;
          logger.debug(
            'Projects loaded',
            { userId: user.id, projectCount: currentProjects.length },
            'Dashboard'
          );
        })
        .catch(error => {
          logger.error('Failed to load projects', { error, userId: user.id }, 'Dashboard');
          toast.error('Failed to load your projects. Please refresh the page.');
        });
    }
  }, [user?.id, hydrated, loadProjects]);

  useEffect(() => {
    const handleFocus = () => {
      if (user?.id && hydrated) {
        loadProjects(user.id).catch(error =>
          logger.error('Failed to reload projects on focus', { error }, 'Dashboard')
        );
        reloadTimeline();
      }
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [user?.id, hydrated, loadProjects, reloadTimeline]);

  const handleConfirmAction = useCallback(
    async (actionId: string) => {
      const displayMessage = await confirmAction(actionId);
      setPendingActions(prev => prev.filter(a => a.id !== actionId));
      return displayMessage;
    },
    [confirmAction]
  );

  const handleRejectAction = useCallback(
    async (actionId: string) => {
      await rejectAction(actionId);
      setPendingActions(prev => prev.filter(a => a.id !== actionId));
    },
    [rejectAction]
  );

  const safeProjects = useMemo(() => (Array.isArray(projects) ? projects : []), [projects]);
  const safeDrafts = useMemo(() => selectDraftProjects({ projects: safeProjects }), [safeProjects]);
  const totalDrafts = safeDrafts.length;

  const fundingByCurrency = useMemo(
    () =>
      safeProjects.reduce(
        (acc, project) => {
          const currency = project.currency || PLATFORM_DEFAULT_CURRENCY;
          acc[currency] = (acc[currency] || 0) + (project.total_funding || 0);
          return acc;
        },
        {} as Record<string, number>
      ),
    [safeProjects]
  );

  const primaryCurrency = useMemo(
    () =>
      fundingByCurrency['CHF'] !== undefined
        ? 'CHF'
        : fundingByCurrency['BTC'] !== undefined
          ? 'BTC'
          : 'CHF',
    [fundingByCurrency]
  );

  const totalRaised = useMemo(
    () => fundingByCurrency[primaryCurrency] || 0,
    [fundingByCurrency, primaryCurrency]
  );
  const totalSupporters = useMemo(
    () => safeProjects.reduce((sum, c) => sum + (c.contributor_count || 0), 0),
    [safeProjects]
  );

  return {
    user,
    profile,
    isLoading,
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
    projectStats: {
      totalRaised,
      totalSupporters,
      primaryCurrency,
    },
    reloadTimeline,
    handleConfirmAction,
    handleRejectAction,
  };
}
