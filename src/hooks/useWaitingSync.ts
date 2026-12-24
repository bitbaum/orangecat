'use client';

import { useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { waitingActions } from '@/stores/waiting';

/** A bot asks minutes after it was handed something, so the page looks again now and then. */
const EVERY_MS = 60_000;

/** Feeds the "waiting for you" store. Mount once, in the app shell. */
export function useWaitingSync(): void {
  const { user } = useAuth();
  const userId = user?.id;
  useEffect(() => {
    if (!userId) {
      waitingActions.clear();
      return;
    }
    const look = () => {
      if (document.visibilityState === 'visible') {
        void waitingActions.refresh();
      }
    };
    look();
    const timer = setInterval(look, EVERY_MS);
    window.addEventListener('focus', look);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', look);
    };
  }, [userId]);
}
