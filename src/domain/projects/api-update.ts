/**
 * A change to a project asked for by another app (PATCH /api/v1/projects/[id]).
 * The rules are the web app's: fields go through updateEntityFields, which
 * checks and writes them as the form does, and a status moves only where the
 * status route lets it.
 *
 * All of the request is checked before anything is written, so a refusal means
 * nothing changed.
 */

import { getAllowedStatusTransitions } from '@/config/entity-status';
import { getTableName } from '@/config/entity-registry';
import { VALID_PROJECT_STATUSES, type ProjectStatus } from '@/config/project-statuses';
import { ownsEntityRow } from '@/domain/entities/status';
import { updateEntityFields } from '@/domain/entities/update';
import type { ResolvedRequestAuth } from '@/lib/api/resolveRequestAuth';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { updateRow } from '@/services/actors/actingRow';
import { logger } from '@/utils/logger';
import { notContentFields, PROJECT_CONTENT_FIELDS } from './content-fields';

type Row = Record<string, unknown>;

export type ApiUpdateResult =
  | { ok: true; row: Row; changed: string[] }
  | { ok: false; reason: 'invalid' | 'forbidden' | 'not_found'; message: string }
  | { ok: false; reason: 'database'; error: unknown };

const invalid = (message: string): ApiUpdateResult => ({ ok: false, reason: 'invalid', message });

/** A field that is not content is refused by name. The values are checked where they are written. */
function contentProblem(content: Row): string | null {
  const unknown = notContentFields(content);
  return unknown.length === 0
    ? null
    : `Nothing was changed. These fields cannot be changed here: ${unknown.join(', ')}. Fields that can: ${[...PROJECT_CONTENT_FIELDS, 'status'].join(', ')}.`;
}

/** The status asked for, or what is wrong with it. */
function readStatus(asked: unknown, current: ProjectStatus): { next: ProjectStatus } | string {
  const next = String(asked ?? '').toLowerCase() as ProjectStatus;
  if (!VALID_PROJECT_STATUSES.includes(next)) {
    return `Invalid status. Must be one of: ${VALID_PROJECT_STATUSES.join(', ')}`;
  }
  const allowed = getAllowedStatusTransitions(current) as ProjectStatus[];
  if (next !== current && !allowed.includes(next)) {
    return `Cannot transition from '${current}' to '${next}'. Allowed transitions: ${allowed.join(', ')}`;
  }
  return { next };
}

/**
 * Whose project it is, for this caller. A key or token acts as one actor and
 * changes only what that actor owns; a person signed in here, whatever is theirs.
 */
async function owns(
  auth: ResolvedRequestAuth,
  row: Row,
  supabase: AnySupabaseClient
): Promise<boolean> {
  if (auth.boundActorId && row.actor_id !== auth.boundActorId) {
    return false;
  }
  return ownsEntityRow('project', row, auth.userId, supabase);
}

export async function updateProjectFromApi(
  supabase: AnySupabaseClient,
  auth: ResolvedRequestAuth,
  id: string,
  body: Row
): Promise<ApiUpdateResult> {
  const { status, ...content } = body;
  const wantsStatus = 'status' in body;
  const wantsContent = Object.keys(content).length > 0;
  if (!wantsStatus && !wantsContent) {
    return invalid('Nothing was changed. Send at least one field to change.');
  }

  const table = getTableName('project');
  const { data } = await fromTable(supabase, table).select('*').eq('id', id).maybeSingle();
  const existing = data as Row | null;
  // A sandbox key lives among test rows, a live key among real ones.
  const otherWorld =
    auth.source === 'integration_key' && Boolean(existing?.is_test) !== Boolean(auth.isTest);
  if (!existing || otherWorld) {
    return { ok: false, reason: 'not_found', message: 'Project not found' };
  }

  const isOwner = await owns(auth, existing, supabase);
  // The account that made the page could always take it down again through v1,
  // and v1 does not take back what it promised.
  const mayPublish = isOwner || existing.user_id === auth.userId;
  if ((wantsContent && !isOwner) || !mayPublish) {
    return {
      ok: false,
      reason: 'forbidden',
      message: 'You can only update your own projects',
    };
  }

  const current = String(existing.status ?? '').toLowerCase() as ProjectStatus;
  const wanted = wantsStatus ? readStatus(status, current) : { next: current };
  if (typeof wanted === 'string') {
    return invalid(wanted);
  }
  const problem = wantsContent ? contentProblem(content) : null;
  if (problem) {
    return invalid(problem);
  }

  let row = existing;
  const changed: string[] = [];
  if (wantsContent) {
    const result = await updateEntityFields({
      supabase,
      userId: auth.userId,
      entityType: 'project',
      id,
      updates: content,
    });
    if (!result.ok) {
      return invalid(result.message);
    }
    row = result.row;
    changed.push(...result.changed);
  }
  if (wanted.next !== current) {
    const written = await updateRow(
      { client: supabase, table, id, userId: auth.userId },
      { status: wanted.next, updated_at: new Date().toISOString() }
    );
    if (written.error || !written.data) {
      return { ok: false, reason: 'database', error: written.error ?? { code: 'PGRST116' } };
    }
    row = written.data;
    changed.push('status');
  }

  logger.info(
    `Project ${id} changed via v1`,
    { userId: auth.userId, projectId: id, source: auth.source, changed },
    'api/v1/projects'
  );
  return { ok: true, row, changed };
}
