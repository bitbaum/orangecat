/**
 * Where somebody who is not signed in comes back to after signing in, when
 * they opened Catbot with something in the address: a bot, a group, a
 * conversation, an invitation to a bot.
 *
 * Only the keys Catbot itself reads are kept, each once and as plain text.
 * `join` was missing at first: an invited person who had to sign in landed in
 * Catbot with no invitation (seen live, 2026-12-28).
 */

import { OWN_APP_LAUNCH_PARAM } from '@/config/own-apps';
import { ROUTES } from '@/config/routes';

/** `app` too: the installed app stays the app after signing in. */
export const CATBOT_KEPT_PARAMS = ['with', 'room', 'c', 'join', OWN_APP_LAUNCH_PARAM] as const;

export function catbotReturnPath(
  searchParams: Record<string, string | string[] | undefined>
): string {
  const params = new URLSearchParams();
  for (const key of CATBOT_KEPT_PARAMS) {
    const value = searchParams[key];
    if (typeof value === 'string' && value) {
      params.set(key, value);
    }
  }
  return params.size ? `${ROUTES.AI_ASSISTANTS.TALK}?${params}` : ROUTES.AI_ASSISTANTS.TALK;
}
