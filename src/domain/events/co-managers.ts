/**
 * An event's co-managers: add (a person by username, or a name with no account
 * yet), list, remove.
 *
 * Organizer-only. The callers check `isEventOrganizer` first; these functions
 * write with the admin client, because a bearer or Cat caller has no session
 * for RLS (event_managers writes are organizer-only there too).
 *
 * A name with no account makes a profile CLAIM (ADR-0005), not a linked
 * identity (ADR-0014): a placeholder actor that is the co-manager now and the
 * claimed user once the link is used. Nothing is sent: the organizer gets the
 * link and passes it on himself.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { getAdminClient } from '@/lib/supabase/admin';
import { looseClient } from '@/lib/supabase/untyped';
import { findActorByHandle, normalizeHandle } from '@/domain/actors';
import { createProfileClaim } from '@/domain/profileClaims/service';
import { EVENT_PUBLIC_STATUSES } from '@/config/events';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { logger } from '@/utils/logger';

export interface EventCoManager {
  id: string;
  actorId: string;
  name: string;
  /** The claimed person's username; null for a placeholder. */
  username: string | null;
  /** The address of their page: the username, or a placeholder's slug. */
  pageHandle: string | null;
  /** Placeholder with a claim still pending. */
  pending: boolean;
  /** Path to the claim link; only for a pending placeholder, only for the organizer. */
  claimPath: string | null;
}

export type AddCoManagerResult =
  | { ok: true; manager: EventCoManager }
  | { ok: false; code: 'not_found' | 'self' | 'already' | 'invalid' | 'failed'; message: string };

type Admin = ReturnType<typeof looseClient>;

/**
 * Typed without "@", a handle still reads as one when it is shaped like one:
 * no spaces, and a hyphen, dot, underscore or digit in it ("jd-test",
 * "maria.k", "andrew2"). A plain word stays a name for someone new, so adding
 * "Maria" never attaches a stranger whose username happens to be maria.
 */
export function looksLikeHandle(text: string): boolean {
  const handle = normalizeHandle(text);
  return !!handle && /[-._0-9]/.test(handle);
}
const db = (): Admin => looseClient(getAdminClient());

export async function listEventCoManagers(eventId: string): Promise<EventCoManager[]> {
  const admin = db();
  const { data: rows } = await admin
    .from(DATABASE_TABLES.EVENT_MANAGERS)
    .select('id, actor_id')
    .eq('event_id', eventId)
    .order('created_at', { ascending: true });
  const managers = (rows ?? []) as Array<{ id: string; actor_id: string }>;
  if (managers.length === 0) {
    return [];
  }
  const actorIds = managers.map(m => m.actor_id);
  const { data: actors } = await admin
    .from(DATABASE_TABLES.ACTORS)
    .select('id, actor_type, user_id, display_name, slug, claim_id')
    .in('id', actorIds);
  const byActor = new Map(
    ((actors ?? []) as Array<Record<string, unknown>>).map(a => [a.id as string, a])
  );

  const userIds = [...byActor.values()].map(a => a.user_id as string | null).filter(Boolean);
  const { data: profiles } = userIds.length
    ? await admin
        .from(DATABASE_TABLES.PROFILES)
        .select('id, username, name')
        .in('id', userIds as string[])
    : { data: [] };
  const profileById = new Map(
    ((profiles ?? []) as Array<Record<string, unknown>>).map(p => [p.id as string, p])
  );

  const claimIds = [...byActor.values()]
    .filter(a => a.actor_type === 'unclaimed' && a.claim_id)
    .map(a => a.claim_id as string);
  const { data: claims } = claimIds.length
    ? await admin
        .from(DATABASE_TABLES.PROFILE_CLAIMS)
        .select('id, token, status')
        .in('id', claimIds)
    : { data: [] };
  const claimById = new Map(
    ((claims ?? []) as Array<Record<string, unknown>>).map(c => [c.id as string, c])
  );

  return managers.map(m => {
    const actor = byActor.get(m.actor_id) ?? {};
    const profile = profileById.get(actor.user_id as string);
    const claim = claimById.get(actor.claim_id as string);
    const pending = actor.actor_type === 'unclaimed' && claim?.status === 'pending';
    return {
      id: m.id,
      actorId: m.actor_id,
      name:
        (profile?.name as string | undefined) ||
        (actor.display_name as string | undefined) ||
        (profile?.username as string | undefined) ||
        'Unnamed',
      username: (profile?.username as string | undefined) ?? null,
      pageHandle:
        (profile?.username as string | undefined) ?? (actor.slug as string | undefined) ?? null,
      pending,
      claimPath: pending && claim ? ROUTES.CLAIM(claim.token as string) : null,
    };
  });
}

/**
 * Add a co-manager by `username` (an existing account) or by `personName`
 * (someone with no account: a placeholder and a claim link).
 */
export async function addEventCoManager(input: {
  eventId: string;
  addedBy: string;
  organizerUserId?: string | null;
  username?: string;
  personName?: string;
}): Promise<AddCoManagerResult> {
  const admin = db();
  const username = input.username?.trim();
  const personName = input.personName?.trim();
  if (!username && !personName) {
    return { ok: false, code: 'invalid', message: 'Give a username, or a name for someone new.' };
  }

  // Someone who is already here, by handle, FIRST: an account's username or a
  // placeholder's page address, typed with or without "@". The editor sends
  // anything without "@" as a name, so "qa-andrew-jd-test" minted a second
  // profile and a second claim link instead of attaching the one that existed
  // (QA, 2026-12-04). A plain name ("Maria", "JD") is still someone new.
  const handle = username ?? (personName && looksLikeHandle(personName) ? personName : null);
  let actorId: string | null = null;
  if (handle) {
    const found = await findActorByHandle(admin, handle);
    if (found) {
      if (
        found.userId &&
        (found.userId === input.addedBy || found.userId === input.organizerUserId)
      ) {
        return { ok: false, code: 'self', message: 'The organizer already runs this event.' };
      }
      actorId = found.actorId;
    } else if (username) {
      const shown = normalizeHandle(username) ?? username.replace(/^@/, '');
      return { ok: false, code: 'not_found', message: `Nobody has the username @${shown}.` };
    }
  }
  if (!actorId) {
    const claim = await createProfileClaim({
      createdBy: input.addedBy,
      draft: { kind: 'person', profile: { name: personName as string } },
    });
    if (!claim.ok) {
      return {
        ok: false,
        code: 'failed',
        message: 'message' in claim ? claim.message : 'Could not set up a profile for this person.',
      };
    }
    actorId = claim.data.actorId;
  }

  const { error } = await admin.from(DATABASE_TABLES.EVENT_MANAGERS).insert({
    event_id: input.eventId,
    actor_id: actorId,
    role: 'co_manager',
    added_by: input.addedBy,
  });
  if (error) {
    if ((error as { code?: string }).code === '23505') {
      return { ok: false, code: 'already', message: 'Already a co-manager.' };
    }
    logger.error('Failed to add event co-manager', { error, eventId: input.eventId }, 'Events');
    return { ok: false, code: 'failed', message: 'Could not add the co-manager.' };
  }
  const added = (await listEventCoManagers(input.eventId)).find(m => m.actorId === actorId);
  if (!added) {
    return { ok: false, code: 'failed', message: 'Could not add the co-manager.' };
  }
  return { ok: true, manager: added };
}

/** Remove by manager row id, or by the name / username the organizer sees. */
export async function removeEventCoManager(input: {
  eventId: string;
  managerId?: string;
  who?: string;
}): Promise<{ ok: boolean; removed?: EventCoManager; message?: string }> {
  const list = await listEventCoManagers(input.eventId);
  const needle = input.who?.trim().replace(/^@/, '').toLowerCase();
  const target = input.managerId
    ? list.find(m => m.id === input.managerId)
    : list.find(m => m.username?.toLowerCase() === needle || m.name.toLowerCase() === needle);
  if (!target) {
    return { ok: false, message: 'That person is not a co-manager of this event.' };
  }
  const { error } = await db()
    .from(DATABASE_TABLES.EVENT_MANAGERS)
    .delete()
    .eq('id', target.id)
    .eq('event_id', input.eventId);
  if (error) {
    logger.error('Failed to remove event co-manager', { error }, 'Events');
    return { ok: false, message: 'Could not remove the co-manager.' };
  }
  return { ok: true, removed: target };
}

/** The public events a person (by actor) co-manages — for their profile page (F7). */
export async function listCoManagedEvents(
  actorId: string
): Promise<Array<{ id: string; title: string; startDate: string | null }>> {
  const admin = db();
  const { data: rows } = await admin
    .from(DATABASE_TABLES.EVENT_MANAGERS)
    .select('event_id')
    .eq('actor_id', actorId);
  const ids = ((rows ?? []) as Array<{ event_id: string }>).map(r => r.event_id);
  if (ids.length === 0) {
    return [];
  }
  const { data: events } = await admin
    .from(ENTITY_REGISTRY.event.tableName)
    .select('id, title, start_date')
    .in('id', ids)
    .in('status', [...EVENT_PUBLIC_STATUSES])
    .order('start_date', { ascending: true });
  return ((events ?? []) as Array<Record<string, unknown>>).map(e => ({
    id: e.id as string,
    title: e.title as string,
    startDate: (e.start_date as string | null) ?? null,
  }));
}
