'use client';

import { useCallback, useEffect, useState } from 'react';
import { API_ROUTES } from '@/config/api-routes';
import type { NeedsYouItem } from '@/domain/needs-you/types';
import { announceNotificationsChanged } from '@/hooks/useUnreadNotifications';
import { unwrapApiResponse } from '@/lib/api/client-response';
import { logger } from '@/utils/logger';

/** Once a day per browser: the server reads a project's source at most daily anyway. */
const SOURCES_ASKED_KEY = 'needs-you:sources-asked';

function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return '';
  }
}

/** Ask the server to read this person's project sources again; true when one changed. */
async function sourcesChanged(): Promise<boolean> {
  const today = new Date().toISOString().slice(0, 10);
  try {
    if (window.localStorage.getItem(SOURCES_ASKED_KEY) === today) {
      return false;
    }
    window.localStorage.setItem(SOURCES_ASKED_KEY, today);
  } catch {
    // No storage (private mode): the server's own once-a-day rule still holds.
  }
  try {
    const res = await fetch(API_ROUTES.NEEDS_YOU, { method: 'POST' });
    const data = await unwrapApiResponse<{ changed: number }>(res, '');
    return data.changed > 0;
  } catch {
    return false;
  }
}

/**
 * What waits for the signed-in person (GET /api/needs-you), for Home.
 * `items` is null until the first answer; `failed` says the list could not be
 * read, which is not the same as an empty one.
 */
export function useNeedsYou(enabled: boolean) {
  const [items, setItems] = useState<NeedsYouItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const zone = browserZone();
      const url = zone
        ? `${API_ROUTES.NEEDS_YOU}?zone=${encodeURIComponent(zone)}`
        : API_ROUTES.NEEDS_YOU;
      const data = await unwrapApiResponse<{ items: NeedsYouItem[] }>(await fetch(url), '');
      setItems(data.items);
      setFailed(false);
    } catch (error) {
      logger.error('needs-you list could not be loaded', { error }, 'NeedsYou');
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let live = true;
    void load().then(async () => {
      // Opening Home is when a changed source is looked for; it shows on the list right after.
      if (live && (await sourcesChanged()) && live) {
        void load();
      }
    });
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => {
      live = false;
      window.removeEventListener('focus', onFocus);
    };
  }, [enabled, load]);

  /** An item was settled here: it leaves the list now, and the bell counts again. */
  const settle = useCallback((key: string) => {
    setItems(current => current?.filter(item => item.key !== key) ?? null);
    announceNotificationsChanged();
  }, []);

  return { items, failed, reload: load, settle };
}
