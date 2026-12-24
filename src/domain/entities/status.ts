/**
 * Changing whether a thing is published: the one road, for every caller. It
 * checks who may do it and which moves are allowed, writes the columns
 * `reach.ts` names, and returns the row as it is stored now, so a caller says
 * what the row says instead of what it hoped for.
 */

import { ENTITY_STATUS } from '@/config/database-constants';
import {
  ENTITY_REGISTRY,
  getTableName,
  getUserIdField,
  type EntityType,
} from '@/config/entity-registry';
import {
  getAllowedStatusTransitions,
  resolvePublishStatus,
  type ClientStatusIntent,
} from '@/config/entity-status';
import {
  currentStatusOf,
  hasPublishState,
  isOpenToOthers,
  isUnpublishedDraft,
  openingPayload,
  publishPayload,
  reachOf,
} from '@/domain/entities/reach';
import { eventManagementRole, mayChangeEventStatus } from '@/domain/events/managers';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { checkOwnership } from '@/services/actors';
import { rowForActor, updateRow } from '@/services/actors/actingRow';
import { logger } from '@/utils/logger';

type Row = Record<string, unknown>;

interface StatusChange {
  supabase: AnySupabaseClient;
  userId: string;
  entityType: EntityType;
  id: string;
  status: ClientStatusIntent;
  /** Also let other people see it: a private bot, a list only its owner can open. */
  open?: boolean;
}

export type StatusChangeResult =
  | { ok: true; row: Row }
  | { ok: false; reason: 'not_found' | 'forbidden' | 'refused'; message: string }
  | { ok: false; reason: 'database'; error: unknown };

/** Whether the row is this person's, or belongs to an organization they are in. */
export async function ownsEntityRow(
  entityType: EntityType,
  row: Row,
  userId: string,
  supabase: AnySupabaseClient
): Promise<boolean> {
  const ownerField = getUserIdField(entityType);
  return ownerField === 'actor_id'
    ? checkOwnership(row as { actor_id: string | null }, userId, supabase)
    : row[ownerField] === userId;
}

/** Null when this person may change it; otherwise the refusal. */
async function refusalFor(
  { supabase, userId, entityType }: StatusChange,
  existing: Row
): Promise<'not_found' | 'forbidden' | null> {
  if (entityType === 'event') {
    // An event is also run by its co-managers and, while a claim is pending, by
    // the steward. Whether it is public is not a co-manager's call.
    const role = await eventManagementRole(
      userId,
      existing as { id: string; user_id?: string | null; actor_id?: string | null },
      supabase
    );
    if (role === 'co_manager') {
      return 'forbidden';
    }
    return mayChangeEventStatus(role) ? null : 'not_found';
  }
  return (await ownsEntityRow(entityType, existing, userId, supabase)) ? null : 'not_found';
}

/** Why a move is not open, and the way there when it takes two steps. */
function refusedMove(name: string, from: string, to: string, allowed: string[]): string {
  const stands = from === ENTITY_STATUS.DRAFT ? 'a draft' : from.replace(/_/g, ' ');
  if (from === to) {
    return `This ${name} is already ${stands}.`;
  }
  return allowed.includes(ENTITY_STATUS.DRAFT)
    ? `This ${name} is ${stands}. Make it a draft again first.`
    : `This ${name} is ${stands}, so that is not possible right now.`;
}

/** The columns to write (none when it already stands there), or why not. */
function columnsFor({ entityType, status, open }: StatusChange, existing: Row): Row | string {
  const name = ENTITY_REGISTRY[entityType].name.toLowerCase();

  // Opening a finished thing is not a status change: a private bot is already
  // active, and "active to active" is not a move.
  const columns: Row = {};
  if (!open || isUnpublishedDraft(entityType, existing)) {
    const from = currentStatusOf(entityType, existing);
    const to = resolvePublishStatus(entityType, status);
    const allowed = getAllowedStatusTransitions(from);
    if (!allowed.includes(to)) {
      return refusedMove(name, from, to, allowed);
    }
    Object.assign(columns, publishPayload(entityType, existing, status));
  }
  if (open) {
    const next = { ...existing, ...columns };
    Object.assign(columns, openingPayload(entityType, next));
    if (!isOpenToOthers(reachOf(entityType, { ...existing, ...columns }))) {
      return `This ${name} cannot be opened to other people right now.`;
    }
  }
  return columns;
}

export async function changeEntityStatus(change: StatusChange): Promise<StatusChangeResult> {
  const { supabase, userId, entityType, id, status } = change;
  const { name } = ENTITY_REGISTRY[entityType];
  const notFound = {
    ok: false as const,
    reason: 'not_found' as const,
    message: `${entityType} not found`,
  };

  if (!hasPublishState(entityType)) {
    return {
      ok: false,
      reason: 'refused',
      message: `A ${name.toLowerCase()} has nothing to publish. It is saved as it is.`,
    };
  }

  const table = getTableName(entityType);
  const { data, error } = await fromTable(supabase, table).select('*').eq('id', id).maybeSingle();
  const existing =
    (data as Row | null) ?? (error ? null : (await rowForActor(table, id, userId))?.row);
  if (!existing) {
    // An unreadable row and a missing one look the same to the caller; the log
    // has to tell them apart.
    logger.warn('Entity status: row not readable', {
      entityType,
      id,
      userId,
      errorCode: error?.code,
      errorMessage: error?.message,
      likelyCause: error ? undefined : 'RLS-blocked or row missing',
    });
    return notFound;
  }
  const refusal = await refusalFor(change, existing);
  if (refusal === 'forbidden') {
    return {
      ok: false,
      reason: 'forbidden',
      message: 'Only the organizer can publish or unpublish this event',
    };
  }
  if (refusal) {
    logger.warn('Entity status: ownership denied', { entityType, id, userId });
    return notFound;
  }

  const columns = columnsFor(change, existing);
  if (typeof columns === 'string') {
    return { ok: false, reason: 'refused', message: columns };
  }
  if (Object.keys(columns).length === 0) {
    return { ok: true, row: existing };
  }

  // RLS lets the organizer write an event; the steward of a pending claim is
  // authorized above but is not its user_id, so that write goes through the
  // admin client.
  const writer =
    entityType === 'event' && existing.user_id !== userId
      ? (getAdminClient() as unknown as AnySupabaseClient)
      : supabase;
  const { data: updated, error: updateError } = await updateRow(
    { client: writer, table, id, userId },
    { ...columns, updated_at: new Date().toISOString() }
  );
  if (updateError || !updated) {
    return { ok: false, reason: 'database', error: updateError ?? { code: 'PGRST116' } };
  }

  logger.info(`Entity status changed: ${entityType} ${id}`, {
    userId,
    from: currentStatusOf(entityType, existing),
    to: status,
    opened: change.open === true,
  });
  return { ok: true, row: updated };
}
