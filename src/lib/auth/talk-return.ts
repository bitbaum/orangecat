/**
 * The bot a sign-in leads back to a talk with.
 *
 * Somebody opens a shared bot link, taps Talk and is asked to sign in. The
 * sign-in screen then names that bot, so they know they are still on their way
 * to it. Only the id is read from the return path; the name and the face are
 * looked up by the server (a public bot only), so the screen never shows a
 * name someone typed into a link.
 */

import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The id in `/companions/<id>/talk` or `/catbot?with=<id>`, for a path on this site; else null. */
export function botIdOfReturnPath(from: string | null | undefined): string | null {
  if (!from || !from.startsWith('/') || from.startsWith('//')) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(from, 'https://site.invalid');
  } catch {
    return null;
  }
  const profile = `${ENTITY_REGISTRY.ai_assistant.publicBasePath}/`;
  const id = url.pathname.startsWith(profile)
    ? url.pathname.slice(profile.length).replace(/\/talk\/?$/, '')
    : url.pathname === ROUTES.AI_ASSISTANTS.TALK
      ? url.searchParams.get('with')
      : null;
  return id && UUID.test(id) ? id : null;
}
