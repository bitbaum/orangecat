'use client';
import { useEffect, useState } from 'react';
import { isOwnAppId, OWN_APP_LAUNCH_PARAM, OWN_APPS } from '@/config/own-apps';
import { inCatbotDesktop } from '@/lib/catbot-desktop';
import type { OwnAppId } from '@/config/routes';
import { STORAGE_KEYS } from '@/config/storage-keys';

/**
 * Which separate app this window was launched as (config/own-apps.ts), or null
 * for an ordinary OrangeCat window.
 *
 * The installed app opens at its start_url, which carries
 * `?app=<id>` (ownAppLaunchUrl). That mark is remembered in sessionStorage,
 * which belongs to one window: the installed app keeps being the app as you
 * move around it, and an OrangeCat tab — even one showing /messages — never
 * becomes it. Null on the server and on the first render, so the page
 * hydrates as OrangeCat and only the installed app's own window switches.
 */
export function useLaunchedOwnApp(): OwnAppId | null {
  const [launched, setLaunched] = useState<OwnAppId | null>(null);
  useEffect(() => {
    try {
      // Catbot's desktop app (desktop/catbot) is Catbot in every page of its
      // window, also after a sign-in that dropped the mark from the address.
      const marked = inCatbotDesktop()
        ? OWN_APPS.catbot.id
        : new URLSearchParams(window.location.search).get(OWN_APP_LAUNCH_PARAM);
      if (isOwnAppId(marked)) {
        window.sessionStorage.setItem(STORAGE_KEYS.LAUNCHED_OWN_APP, marked);
      }
      const remembered = window.sessionStorage.getItem(STORAGE_KEYS.LAUNCHED_OWN_APP);
      setLaunched(isOwnAppId(remembered) ? remembered : null);
    } catch {
      // sessionStorage unavailable: the page stays in OrangeCat's chrome.
    }
  }, []);
  return launched;
}
