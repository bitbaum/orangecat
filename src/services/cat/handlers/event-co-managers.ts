/**
 * Cat's verbs for an event's co-managers: add and remove. Organizer-only, like
 * the API (src/app/api/events/[id]/managers). A person with no account is a
 * profile claim: the handler returns the link and says the USER sends it.
 */

import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import { SITE_URL } from '@/config/brand';
import { isEventOrganizer } from '@/domain/events/managers';
import { addEventCoManager, removeEventCoManager } from '@/domain/events/co-managers';
import { containsPattern } from '@/lib/db/likePattern';
import { looseClient } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import type { ActionHandler } from './types';

type EventRow = {
  id: string;
  title: string | null;
  user_id: string | null;
  actor_id: string | null;
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** The caller's own event, by id or by title; an error string when not exactly one. */
async function ownEvent(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>
): Promise<{ event: EventRow } | { error: string }> {
  const id = text(params.event_id);
  const title = text(params.event_title);
  if (!id && !title) {
    return { error: 'event_id or event_title is required — which event?' };
  }
  let query = looseClient(supabase)
    .from(ENTITY_REGISTRY.event.tableName)
    .select('id, title, user_id, actor_id');
  query = id ? query.eq('id', id) : query.ilike('title', containsPattern(title));
  const { data } = await query.eq('user_id', userId).limit(2);
  const rows = (data ?? []) as EventRow[];
  if (rows.length === 0) {
    return { error: 'No event of yours matches that' };
  }
  if (rows.length > 1) {
    return { error: 'More than one event matches — give the exact title or id' };
  }
  if (!(await isEventOrganizer(userId, rows[0], supabase))) {
    return { error: 'Only the organizer can change the co-managers' };
  }
  return { event: rows[0] };
}

export const eventCoManagerHandlers: Record<string, ActionHandler> = {
  add_event_co_manager: async (supabase, userId, _actorId, params) => {
    const found = await ownEvent(supabase, userId, params);
    if ('error' in found) {
      return { success: false, error: found.error };
    }
    const username = text(params.username);
    const personName = text(params.person_name);
    if (!username && !personName) {
      return { success: false, error: 'username or person_name is required — who helps run it?' };
    }
    const result = await addEventCoManager({
      eventId: found.event.id,
      addedBy: userId,
      organizerUserId: found.event.user_id,
      username: username || undefined,
      personName: username ? undefined : personName,
    });
    if (!result.ok) {
      return { success: false, error: result.message };
    }
    const { manager } = result;
    const claimUrl = manager.claimPath ? `${SITE_URL}${manager.claimPath}` : null;
    return {
      success: true,
      data: {
        eventId: found.event.id,
        managerId: manager.id,
        name: manager.name,
        claimUrl,
        url: `${SITE_URL}${ROUTES.EVENTS.VIEW(found.event.id)}`,
        displayMessage: claimUrl
          ? `🤝 ${manager.name} now helps run "${found.event.title}". They have no account yet: send them the link yourself; nothing was sent`
          : `🤝 ${manager.name} now helps run "${found.event.title}"`,
      },
    };
  },

  remove_event_co_manager: async (supabase, userId, _actorId, params) => {
    const found = await ownEvent(supabase, userId, params);
    if ('error' in found) {
      return { success: false, error: found.error };
    }
    const who = text(params.who);
    if (!who) {
      return { success: false, error: 'who is required — whom to take off?' };
    }
    const result = await removeEventCoManager({ eventId: found.event.id, who });
    if (!result.ok) {
      return { success: false, error: result.message ?? 'Could not remove them' };
    }
    return {
      success: true,
      data: {
        eventId: found.event.id,
        displayMessage: `${result.removed?.name ?? who} no longer helps run "${found.event.title}"`,
      },
    };
  },
};
