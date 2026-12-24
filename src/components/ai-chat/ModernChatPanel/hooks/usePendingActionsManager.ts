/**
 * USE PENDING ACTIONS MANAGER HOOK
 * Manages pending action fetching and confirmation
 */

import { useCallback, useEffect, useState } from 'react';
import { usePendingActions } from '../../PendingActionsCard';
import { useWaiting, waitingActions } from '@/stores/waiting';
import { logger } from '@/utils/logger';
import type { PendingAction } from '../types';

interface UsePendingActionsManagerOptions {
  onActionConfirmed?: (action: PendingAction, outcome: { message?: string; url?: string }) => void;
  /** The user said no. Without this the chip kept claiming it was waiting. */
  onActionRejected?: (actionId: string) => void;
}

export function usePendingActionsManager({
  onActionConfirmed,
  onActionRejected,
}: UsePendingActionsManagerOptions = {}) {
  const [pendingActions, setPendingActions] = useState<PendingAction[]>([]);
  const { confirmAction, rejectAction, getPendingActions } = usePendingActions();
  // What a bot asks stands on top of this page (WaitingForYou); here is only what this chat asked.
  const askedByBots = new Set(useWaiting().flatMap(item => (item.bot ? [item.id] : [])));

  const fetchPendingActions = useCallback(async () => {
    try {
      const actions = await getPendingActions();
      setPendingActions(actions);
    } catch (e) {
      logger.error('Failed to fetch pending actions', { error: e }, 'usePendingActionsManager');
    }
  }, [getPendingActions]);

  // Fetch pending actions on mount and periodically
  useEffect(() => {
    void fetchPendingActions();
    // Poll for new pending actions every 30 seconds
    const interval = setInterval(fetchPendingActions, 30000);
    return () => clearInterval(interval);
  }, [fetchPendingActions]);

  const handleConfirmAction = useCallback(
    async (actionId: string): Promise<{ message?: string; url?: string }> => {
      try {
        const outcome = await confirmAction(actionId);
        const action = pendingActions.find(a => a.id === actionId);
        // Remove from local state
        setPendingActions(prev => prev.filter(a => a.id !== actionId));
        waitingActions.drop(actionId);
        // Notify parent
        if (action && onActionConfirmed) {
          onActionConfirmed(action, outcome);
        }
        return outcome;
      } catch (e) {
        logger.error(
          'Failed to confirm action',
          { error: e, actionId },
          'usePendingActionsManager'
        );
        // Rethrow: the card shows the reason and keeps Confirm. Returning {}
        // here made a 400 read "Action confirmed and executed" while nothing
        // was created (QA 2026-11-10, create_service).
        throw e;
      }
    },
    [confirmAction, pendingActions, onActionConfirmed]
  );

  const handleRejectAction = useCallback(
    async (actionId: string) => {
      try {
        await rejectAction(actionId);
        // Remove from local state
        setPendingActions(prev => prev.filter(a => a.id !== actionId));
        waitingActions.drop(actionId);
        onActionRejected?.(actionId);
      } catch (e) {
        logger.error('Failed to reject action', { error: e, actionId }, 'usePendingActionsManager');
        throw e;
      }
    },
    [rejectAction, onActionRejected]
  );

  return {
    pendingActions: pendingActions.filter(a => !askedByBots.has(a.id)),
    handleConfirmAction,
    handleRejectAction,
    refreshPendingActions: fetchPendingActions,
  };
}
