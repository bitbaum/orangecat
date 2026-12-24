/**
 * Changing single fields of a thing that exists: "make it 25 francs". The form
 * sends every field back and may rely on defaults; a caller that names two
 * fields must leave the other forty alone. The values are checked by the same
 * schema and written by the same builder as the form's.
 *
 * A field that cannot be taken is handed back by name, so the caller can say so
 * instead of reporting a change that did not happen.
 */

import type { z } from 'zod';
import { ENTITY_REGISTRY, getTableName, type EntityType } from '@/config/entity-registry';
import { researchUpdateSchema } from '@/config/entity-configs/research-config';
import { ownsEntityRow } from '@/domain/entities/status';
import { ENTITY_UPDATES, isFormEdited } from '@/domain/entities/update-definitions';
import { canManageEvent, type ManagedEvent } from '@/domain/events/managers';
import { refineEventUpdate } from '@/domain/events/update-payload';
import { refineLoanUpdate } from '@/domain/loans/update-payload';
import { updateResearch } from '@/domain/research/researchEntity.server';
import { fixableWriteError } from '@/lib/api/insertError';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { documentSchema } from '@/lib/validation/documents';
import { rowForActor, updateRow } from '@/services/actors/actingRow';
import { updateGroup } from '@/services/groups/mutations/groups';
import { updateGroupSchema } from '@/services/groups/validation';
import type { UpdateGroupInput } from '@/types/group';
import { logger } from '@/utils/logger';

type Row = Record<string, unknown>;

interface FieldUpdate {
  supabase: AnySupabaseClient;
  userId: string;
  entityType: EntityType;
  id: string;
  updates: Row;
}

type FieldUpdateResult =
  { ok: true; row: Row; changed: string[]; notTaken: string[] } | { ok: false; message: string };

const NOT_SAVED = 'Nothing was changed. Try again in a moment.';

/** What an organization's service writes; its legal status is claimed on its own page. */
const GROUP_LEGAL_FIELDS = new Set([
  'legal_status',
  'legal_form',
  'jurisdiction',
  'register_id',
  'recognised_on',
]);

/** Said to a person, so without the underscores of the column. */
export const fieldWord = (field: string): string => field.replace(/_/g, ' ');

function shapeOf(type: EntityType): Record<string, z.ZodType> {
  if (isFormEdited(type)) {
    const { schema, buildUpdatePayload } = ENTITY_UPDATES[type];
    const writable = new Set(buildUpdatePayload.fields);
    return Object.fromEntries(Object.entries(schema.shape).filter(([key]) => writable.has(key)));
  }
  if (type === 'research') {
    return researchUpdateSchema.shape;
  }
  if (type === 'document') {
    return documentSchema.shape;
  }
  if (type === 'group') {
    return Object.fromEntries(
      Object.entries(updateGroupSchema.shape).filter(([key]) => !GROUP_LEGAL_FIELDS.has(key))
    );
  }
  return {};
}

/** The value as the schema takes it, or its complaint. */
function checkValue(schema: z.ZodType, value: unknown): { value: unknown } | { problem: string } {
  // "25" for 25, and null for a text that is emptied with '' in the form.
  const attempts: unknown[] = [value];
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    attempts.push(Number(value));
  }
  if (value === null) {
    attempts.push('');
  }
  let problem = '';
  for (const attempt of attempts) {
    const result = schema.safeParse(attempt);
    if (result.success) {
      return { value: result.data };
    }
    problem ||= result.error.issues[0]?.message ?? '';
  }
  return { problem };
}

/** The rules between fields (a service needs one price), as "field: complaint". */
function crossFieldProblems(type: EntityType, row: Row): string[] {
  if (!isFormEdited(type)) {
    return [];
  }
  // Nulls are "not set": the optional fields want absence, not null.
  const present = Object.fromEntries(
    Object.entries(row).filter(([, value]) => value !== null && value !== undefined)
  );
  const result = ENTITY_UPDATES[type].schema.safeParse(present);
  return result.success
    ? []
    : result.error.issues.filter(issue => issue.code === 'custom').map(issue => issue.message);
}

/**
 * Fields that replace each other in the form's toggle. Setting one there clears
 * the other; naming only one here has to do the same.
 */
function withCompanions(type: EntityType, values: Row, existing: Row): Row {
  const next = { ...values };
  if (type === 'service') {
    const pairs = [
      ['hourly_rate', 'fixed_price'],
      ['fixed_price', 'hourly_rate'],
    ] as const;
    for (const [given, other] of pairs) {
      if (values[given] && !(other in values) && existing[other] && !existing[given]) {
        next[other] = null;
      }
    }
  }
  if (type === 'event') {
    if (values.ticket_price && !('is_free' in values)) {
      next.is_free = false;
    }
    if (values.is_free === true && !('ticket_price' in values)) {
      next.ticket_price = null;
    }
  }
  return next;
}

/** The columns for the given fields, and which of the fields led to none. */
function columnsForFields(type: EntityType, values: Row): { columns: Row; ignored: string[] } {
  if (!isFormEdited(type)) {
    return { columns: values, ignored: [] };
  }
  const { buildUpdatePayload } = ENTITY_UPDATES[type];
  const columns: Row = {};
  const ignored: string[] = [];
  for (const [field, value] of Object.entries(values)) {
    const build = (v: unknown) => buildUpdatePayload({ [field]: v }, { onlyGiven: true });
    let built = build(value);
    if (Object.keys(built).length === 0 && value === null) {
      built = build('');
    }
    if (Object.keys(built).length === 0) {
      ignored.push(field);
    }
    Object.assign(columns, built);
  }
  return { columns, ignored };
}

/** Whether this person may change the row. An event is also edited by its co-managers. */
function mayEditEntity(
  supabase: AnySupabaseClient,
  userId: string,
  entityType: EntityType,
  row: Row
): Promise<boolean> {
  return entityType === 'event'
    ? canManageEvent({ id: userId }, row as unknown as ManagedEvent, supabase)
    : ownsEntityRow(entityType, row, userId, supabase);
}

/** The write itself: research and organizations keep the rules of their own services. */
async function write(
  { supabase, userId, entityType, id }: FieldUpdate,
  columns: Row,
  existing: Row
): Promise<{ row: Row } | { message: string }> {
  const failed = (error: unknown) => {
    logger.error(`Entity update failed: ${entityType} ${id}`, { userId, error });
    const fixable = fixableWriteError(error);
    return { message: fixable ? `Nothing was changed. ${fixable.message}` : NOT_SAVED };
  };

  if (entityType === 'research') {
    const result = await updateResearch(supabase, id, userId, columns);
    if (result.ok) {
      return { row: result.data };
    }
    return 'dbError' in result ? failed(result.dbError) : { message: result.message };
  }

  if (entityType === 'group') {
    const parsed = updateGroupSchema.safeParse(columns);
    if (!parsed.success) {
      return {
        message: `Nothing was changed. ${parsed.error.issues[0]?.message ?? 'One of the values is not accepted.'}`,
      };
    }
    const result = await updateGroup(id, parsed.data as UpdateGroupInput, supabase);
    return result.success && result.group
      ? { row: result.group as unknown as Row }
      : failed(result.error);
  }

  let payload = columns;
  if (entityType === 'event') {
    payload = await refineEventUpdate(columns, existing);
  } else if (entityType === 'loan') {
    payload = refineLoanUpdate(columns, existing);
  }
  const { data, error } = await updateRow(
    { client: supabase, table: getTableName(entityType), id, userId },
    { ...payload, updated_at: new Date().toISOString() }
  );
  return error || !data ? failed(error) : { row: data };
}

/** The row when this person may change it. A public row of somebody else reads too. */
export async function readEditableRow(
  supabase: AnySupabaseClient,
  userId: string,
  entityType: EntityType,
  id: string
): Promise<Row | null> {
  const table = getTableName(entityType);
  const { data } = await fromTable(supabase, table).select('*').eq('id', id).maybeSingle();
  const row = (data as Row | null) ?? (await rowForActor(table, id, userId))?.row;
  return row && (await mayEditEntity(supabase, userId, entityType, row)) ? row : null;
}

export async function updateEntityFields(change: FieldUpdate): Promise<FieldUpdateResult> {
  const { supabase, userId, entityType, id, updates } = change;
  const { name, basePath } = ENTITY_REGISTRY[entityType];
  const label = name.toLowerCase();

  if (entityType === 'wallet') {
    return {
      ok: false,
      message: `Nothing was changed. Wallets are changed on their own page: ${basePath}`,
    };
  }

  const existing = await readEditableRow(supabase, userId, entityType, id);
  if (!existing) {
    return {
      ok: false,
      message: `Nothing was changed. There is no ${label} of yours with that id.`,
    };
  }

  const shape = shapeOf(entityType);
  const notTaken: string[] = [];
  const values: Row = {};
  for (const [field, given] of Object.entries(updates)) {
    const schema = Object.hasOwn(shape, field) ? shape[field] : undefined;
    if (!schema) {
      notTaken.push(field);
      continue;
    }
    const checked = checkValue(schema, given);
    if ('problem' in checked) {
      return {
        ok: false,
        message: `Nothing was changed. The ${fieldWord(field)} is not accepted: ${checked.problem}`,
      };
    }
    values[field] = checked.value;
  }

  const { columns, ignored } = columnsForFields(
    entityType,
    withCompanions(entityType, values, existing)
  );
  notTaken.push(...ignored);
  const changed = Object.keys(values).filter(field => !ignored.includes(field));
  if (changed.length === 0) {
    const asked = notTaken.map(fieldWord).join(', ') || 'no field';
    const possible = Object.keys(shape).map(fieldWord).join(', ');
    return {
      ok: false,
      message: `Nothing was changed. You named ${asked}. On a ${label} these can be changed: ${possible}.`,
    };
  }

  // Only what this edit breaks: an old row may already miss a newer rule, and
  // that must not stop someone from fixing its title.
  const before = crossFieldProblems(entityType, existing);
  const broken = crossFieldProblems(entityType, { ...existing, ...columns }).find(
    problem => !before.includes(problem)
  );
  if (broken) {
    return { ok: false, message: `Nothing was changed. ${broken}.` };
  }

  const written = await write(change, columns, existing);
  return 'row' in written
    ? { ok: true, row: written.row, changed, notTaken }
    : { ok: false, message: written.message };
}
