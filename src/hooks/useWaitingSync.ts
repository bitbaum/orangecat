'use client';

import { useEffect } from 'react';
import { API_ROUTES } from '@/config/api-routes';
import { useAuth } from '@/hooks/useAuth';
import { setWaitingCount, WAITING_CHANGED_EVENT } from '@/stores/waiting';
import { logger } from '@/utils/logger';

/**
 * Keeps the number of things waiting for the person's yes. Read when the app
 * opens, when the person comes back to it (a bot may have asked meanwhile) and
 * after each answer. Mount once, in the app shell.
 */
export function useWaitingSync(): void {
  const { user } = useAuth();
  // The id, not the user object: an auth refresh hands out a new object.
  const userId = user?.id;

  useEffect(() => {
    if (!userId) {
      setWaitingCount(0);
      return;
    }
    let active = true;
    const read = async () => {
      try {
        const response = await fetch(`${API_ROUTES.CAT.ACTIONS}?limit=1`);
        if (!response.ok) {
          return;
        }
        const body = (await response.json()) as { data?: { pendingActions?: unknown[] } };
        // `limit` is the history's; the waiting list always comes whole.
        if (active && Array.isArray(body.data?.pendingActions)) {
          setWaitingCount(body.data.pendingActions.length);
        }
      } catch (error) {
        logger.warn('Could not read what waits for a yes', { error }, 'useWaitingSync');
      }
    };
    void read();
    window.addEventListener(WAITING_CHANGED_EVENT, read);
    window.addEventListener('focus', read);
    return () => {
      active = false;
      window.removeEventListener(WAITING_CHANGED_EVENT, read);
      window.removeEventListener('focus', read);
    };
  }, [userId]);
}
