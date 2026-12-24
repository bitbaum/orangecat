/**
 * Entity MANAGE handlers — update, publish, archive an existing entity.
 *
 * Split from entities.ts (500-line service limit); creation lives in
 * entities-create.ts. Both are re-exported by entities.ts as one map. The rules
 * are the form's and the status route's: src/domain/entities.
 */

import { ENTITY_STATUS } from '@/config/database-constants';
import {
  ENTITY_REGISTRY,
  getTableName,
  isValidEntityType,
  type EntityType,
} from '@/config/entity-registry';
import {
  CLIENT_STATUS_INTENTS,
  getAllowedStatusTransitions,
  resolvePublishStatus,
  type ClientStatusIntent,
} from '@/config/entity-status';
import {
  currentStatusOf,
  hasPublishState,
  isOpenToOthers,
  isUnpublishedDraft,
  reachOf,
} from '@/domain/entities/reach';
import { changeEntityStatus, type StatusChangeResult } from '@/domain/entities/status';
import { fieldWord, mayEditEntity, updateEntityFields } from '@/domain/entities/update';
import { fixableWriteError } from '@/lib/api/insertError';
import { fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { namedThing, savedEntity, storedNow } from '@/services/cat/entity-outcome';
import type { ActionHandler } from './types';

type Row = Record<string, unknown>;

const failure = (error: string) => ({ success: false, error });

const unknownType = (type: unknown) =>
  failure(`There is no kind of thing called "${String(type)}" here. Nothing was changed.`);

/** Why a status change did not happen, as a sentence for the person. */
export function statusRefusal(result: Extract<StatusChangeResult, { ok: false }>): string {
  if (result.reason === 'database') {
    return (
      fixableWriteError(result.error)?.message ??
      'It could not be changed just now. Try again in a moment.'
    );
  }
  if (result.reason === 'not_found') {
    return 'There is nothing of yours with that id.';
  }
  return result.message.endsWith('.') ? result.message : `${result.message}.`;
}

/** The types whose table takes 'archived'; any other type comes back to a draft. */
const ARCHIVABLE: ReadonlySet<EntityType> = new Set<EntityType>(['asset', 'circle', 'ai_assistant']);

const isStatusIntent = (word: string): word is ClientStatusIntent =>
  (CLIENT_STATUS_INTENTS as readonly string[]).includes(word);

/** The row when it is this person's. A public row of somebody else reads too. */
async function ownRow(
  supabase: AnySupabaseClient,
  userId: string,
  type: EntityType,
  id: string
): Promise<Row | null> {
  const { data } = await fromTable(supabase, getTableName(type))
    .select('*')
    .eq('id', id)
    .maybeSingle();
  const row = data as Row | null;
  return row && (await mayEditEntity(supabase, userId, type, row)) ? row : null;
}

/** An edit may carry the status too: "live", "published", or is_active on a list. */
function statusIntent(type: EntityType, updates: Row): { given?: string; intent?: string } {
  if (type === 'wishlist' && 'is_active' in updates) {
    const on = updates.is_active === true || updates.is_active === 'true';
    return { given: 'is active', intent: on ? ENTITY_STATUS.ACTIVE : ENTITY_STATUS.DRAFT };
  }
  if (!('status' in updates)) {
    return {};
  }
  const word = String(updates.status).toLowerCase();
  const live = ['live', 'published', 'open', resolvePublishStatus(type, ENTITY_STATUS.ACTIVE)];
  return { given: 'status', intent: live.includes(word) ? ENTITY_STATUS.ACTIVE : word };
}

function parseUpdates(raw: unknown): Row | null {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : null;
}

const updateEntity: ActionHandler = async (supabase, userId, _actorId, params) => {
  const type = params.entity_type as string;
  const id = params.entity_id as string;
  if (!isValidEntityType(type)) {
    return unknownType(params.entity_type);
  }
  const updates = parseUpdates(params.updates);
  if (!updates || Object.keys(updates).length === 0) {
    return failure('Nothing was changed. Say which field to change, and to what.');
  }

  const { given, intent } = statusIntent(type, updates);
  const fields = { ...updates };
  if (given) {
    delete fields.status;
    if (type === 'wishlist') {
      delete fields.is_active;
    }
  }

  let row: Row | null = null;
  const said: string[] = [];
  if (Object.keys(fields).length > 0) {
    const result = await updateEntityFields({
      supabase,
      userId,
      entityType: type,
      id,
      updates: fields,
    });
    if (!result.ok) {
      return failure(result.message);
    }
    row = result.row;
    said.push(`Changed: ${result.changed.map(fieldWord).join(', ')}.`);
    if (result.notTaken.length > 0) {
      said.push(`Not changed, because it cannot be set here: ${result.notTaken.join(', ')}.`);
    }
  }

  if (intent) {
    const current = row ?? (await ownRow(supabase, userId, type, id));
    if (current && currentStatusOf(type, current) === resolvePublishStatus(type, intent)) {
      row = current;
    } else {
      const change = isStatusIntent(intent)
        ? await changeEntityStatus({ supabase, userId, entityType: type, id, status: intent })
        : null;
      if (change?.ok) {
        row = change.row;
        said.push('The status was changed.');
      } else {
        const why = change
          ? statusRefusal(change)
          : `"${intent}" is not a status that can be set here.`;
        if (!row) {
          return failure(`Nothing was changed. ${why}`);
        }
        said.push(`The status was not changed. ${why}`);
      }
    }
  }

  if (!row) {
    return failure('Nothing was changed. There is nothing of yours with that id.');
  }
  return {
    success: true,
    data: savedEntity(type, row, [storedNow(type, row), ...said].join(' ')),
  };
};

/** The owner chose who may see it; publishing must not widen that. */
const isKeptPrivate = (type: EntityType, row: Row): boolean =>
  (type === 'wishlist' && row.visibility === 'private') ||
  (type === 'circle' && Boolean(row.visibility) && row.visibility !== 'public');

const publishEntity: ActionHandler = async (supabase, userId, _actorId, params) => {
  const type = params.entity_type as string;
  const id = params.entity_id as string;
  if (!isValidEntityType(type)) {
    return unknownType(params.entity_type);
  }
  const change = (status: ClientStatusIntent, open = false) =>
    changeEntityStatus({ supabase, userId, entityType: type, id, status, open });

  if (!hasPublishState(type)) {
    const name = ENTITY_REGISTRY[type].name.toLowerCase();
    return failure(
      `Nothing was published. A ${name} has nothing to publish. It is saved as it is.`
    );
  }
  let row = await ownRow(supabase, userId, type, id);
  if (row && isOpenToOthers(reachOf(type, row))) {
    return {
      success: true,
      data: savedEntity(type, row, `${storedNow(type, row)} Nothing had to change.`),
    };
  }

  // From the archive the only way out is a draft, so that step comes first.
  if (row && currentStatusOf(type, row) === ENTITY_STATUS.ARCHIVED) {
    const reopened = await change(ENTITY_STATUS.DRAFT);
    if (!reopened.ok) {
      return failure(`It was not published. ${statusRefusal(reopened)}`);
    }
    row = reopened.row;
  }
  // Publishing also lets people in, unless the owner chose who may see it.
  // Something paused needs its status first: opening alone would not show it.
  const keepsItsAudience =
    row !== null &&
    (currentStatusOf(type, row) === ENTITY_STATUS.PAUSED ||
      (isUnpublishedDraft(type, row) && isKeptPrivate(type, row)));
  const result = await change(ENTITY_STATUS.ACTIVE, !keepsItsAudience);
  if (!result.ok) {
    return failure(`It was not published. ${statusRefusal(result)}`);
  }
  row = result.row;
  const hint = isOpenToOthers(reachOf(type, row))
    ? ''
    : ' Change its visibility if other people should find it.';
  return { success: true, data: savedEntity(type, row, storedNow(type, row) + hint) };
};

const archiveEntity: ActionHandler = async (supabase, userId, _actorId, params) => {
  const type = params.entity_type as string;
  const id = params.entity_id as string;
  if (!isValidEntityType(type)) {
    return unknownType(params.entity_type);
  }
  const row = await ownRow(supabase, userId, type, id);
  if (!row) {
    return failure('Nothing was changed. There is nothing of yours with that id.');
  }
  if (!hasPublishState(type)) {
    const name = ENTITY_REGISTRY[type].name.toLowerCase();
    return failure(`Nothing was changed. A ${name} is not published, so it cannot be taken down.`);
  }

  const from = currentStatusOf(type, row);
  if (from === ENTITY_STATUS.DRAFT || from === ENTITY_STATUS.ARCHIVED) {
    return {
      success: true,
      data: savedEntity(type, row, `${storedNow(type, row)} Nothing had to change.`),
    };
  }
  const canArchive =
    ARCHIVABLE.has(type) && getAllowedStatusTransitions(from).includes(ENTITY_STATUS.ARCHIVED);
  const to = canArchive ? ENTITY_STATUS.ARCHIVED : ENTITY_STATUS.DRAFT;
  const result = await changeEntityStatus({
    supabase,
    userId,
    entityType: type,
    id,
    status: to,
  });
  if (!result.ok) {
    return failure(
      `${namedThing(type, row)} was not taken down. It is still ${from}. ${statusRefusal(result)}`
    );
  }
  return {
    success: true,
    data: savedEntity(
      type,
      result.row,
      `${storedNow(type, result.row)} You can publish it again at any time.`
    ),
  };
};

export const entityManageHandlers: Record<string, ActionHandler> = {
  update_entity: updateEntity,
  publish_entity: publishEntity,
  archive_entity: archiveEntity,
};
