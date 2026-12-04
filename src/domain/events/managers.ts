/**
 * Who may run an event.
 *
 * `canManageEvent` is the one answer to "may this person edit this event,
 * change its status, work its crew and its door?": the organizer, a
 * co-manager, or — while a profile claim is pending — the steward who set up
 * the placeholder that owns it (ADR-0005 D5).
 *
 * It is NOT the answer for delete, refunds, payouts or changing the
 * co-managers. Those stay with the organizer: use `isEventOrganizer`.
 *
 * A co-manager is stored as an actor (event_managers.actor_id). A placeholder
 * co-manager becomes the claimed user when the claim lands, because
 * claim_placeholder_actor() moves every row that points at the placeholder.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { getAdminClient } from '@/lib/supabase/admin';
import { looseClient } from '@/lib/supabase/untyped';
import { checkOwnership } from '@/services/actors';
import { getActorStewardUserId } from '@/domain/profileClaims/stewardship';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { getUserActorIds } from '@/domain/actors';

export type EventManagementRole = 'organizer' | 'co_manager' | 'steward';

export interface ManagedEvent {
  id: string;
  user_id?: string | null;
  actor_id?: string | null;
}

/** The organizer: the account the event belongs to, or a member of the owning group. */
export async function isEventOrganizer(
  userId: string,
  event: ManagedEvent,
  supabase?: AnySupabaseClient
): Promise<boolean> {
  if (event.user_id && event.user_id === userId) {
    return true;
  }
  return event.actor_id ? checkOwnership({ actor_id: event.actor_id }, userId, supabase) : false;
}

/** Is this user a co-manager, through an actor they own? */
export async function isEventCoManager(userId: string, eventId: string): Promise<boolean> {
  const admin = looseClient(getAdminClient());
  const { data: rows } = await admin
    .from(DATABASE_TABLES.EVENT_MANAGERS)
    .select('actor_id')
    .eq('event_id', eventId);
  const actorIds = ((rows ?? []) as Array<{ actor_id: string }>).map(r => r.actor_id);
  if (actorIds.length === 0) {
    return false;
  }
  const { data: actors } = await admin
    .from(DATABASE_TABLES.ACTORS)
    .select('id')
    .eq('user_id', userId)
    .in('id', actorIds);
  return ((actors ?? []) as unknown[]).length > 0;
}

/** The role under which `userId` may manage the event, or null. */
export async function eventManagementRole(
  userId: string | null | undefined,
  event: ManagedEvent,
  supabase?: AnySupabaseClient
): Promise<EventManagementRole | null> {
  if (!userId) {
    return null;
  }
  if (await isEventOrganizer(userId, event, supabase)) {
    return 'organizer';
  }
  if (await isEventCoManager(userId, event.id)) {
    return 'co_manager';
  }
  if (event.actor_id && (await getActorStewardUserId(event.actor_id)) === userId) {
    return 'steward';
  }
  return null;
}

export async function canManageEvent(
  user: { id: string } | null | undefined,
  event: ManagedEvent,
  supabase?: AnySupabaseClient
): Promise<boolean> {
  return (await eventManagementRole(user?.id, event, supabase)) !== null;
}

/**
 * Publish, unpublish, take offline: the organizer's (and the steward's, who set
 * the event up for a placeholder). A co-manager edits, works the crew and the
 * door, and never decides whether the event is public.
 */
export function mayChangeEventStatus(role: EventManagementRole | null): boolean {
  return role === 'organizer' || role === 'steward';
}

/**
 * The events this user co-manages, through any actor they hold: for their own
 * events list (/dashboard/events). Once a placeholder co-manager is claimed,
 * claim_placeholder_actor() has moved its event_managers rows onto the
 * claimer's actor, so this is where the claimed event shows up.
 */
export async function listManagedEventIds(userId: string): Promise<string[]> {
  const admin = looseClient(getAdminClient());
  const actorIds = await getUserActorIds(admin, userId);
  if (actorIds.length === 0) {
    return [];
  }
  const { data } = await admin
    .from(DATABASE_TABLES.EVENT_MANAGERS)
    .select('event_id')
    .in('actor_id', actorIds);
  return [...new Set(((data ?? []) as Array<{ event_id: string }>).map(r => r.event_id))];
}
