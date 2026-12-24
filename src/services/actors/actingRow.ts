/**
 * Rows a person may work on because they act for whoever owns them.
 *
 * The database's own policies on the listing tables know one person: the one
 * who made the row, or whose own actor holds it. A founder or admin of the
 * organization that owns it was therefore told "not found" for its draft, and
 * their save changed nothing. Who may act for an owner is decided in one place
 * (resolveCreationActor: founders and admins of a group, the steward of a page
 * nobody has claimed yet); when it says yes, the server reads or writes for them.
 *
 * Only asked after the person's own session found nothing, so the ordinary road
 * stays under the database's policies.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';
import { ActorNotPermittedError, resolveCreationActor } from './resolveCreationActor';

type Row = Record<string, unknown>;

const NO_ROW = 'PGRST116';

/**
 * Whether this person acts for an owner who is not a person: an organization,
 * or a page nobody has claimed. A person's own rows are never decided here, so
 * whatever the database refuses them stays refused.
 */
export async function actsForOwner(userId: string, actorId: unknown): Promise<boolean> {
  if (typeof actorId !== 'string') {
    return false;
  }
  try {
    const { data } = await createAdminClient()
      .from(DATABASE_TABLES.ACTORS)
      .select('actor_type')
      .eq('id', actorId)
      .maybeSingle();
    const type = (data as { actor_type?: string } | null)?.actor_type;
    if (!type || type === 'user') {
      return false;
    }
    await resolveCreationActor(userId, actorId);
    return true;
  } catch (error) {
    if (!(error instanceof ActorNotPermittedError)) {
      logger.error('Could not check who may act for an owner', { actorId, userId, error });
    }
    return false;
  }
}

/** The row and a client that may write it, or null when this person does not act for its owner. */
export async function rowForActor(
  table: string,
  id: string,
  userId: string
): Promise<{ row: Row; client: AnySupabaseClient } | null> {
  try {
    const client = createAdminClient() as unknown as AnySupabaseClient;
    const { data } = await fromTable(client, table).select('*').eq('id', id).maybeSingle();
    const row = data as Row | null;
    return row && (await actsForOwner(userId, row.actor_id)) ? { row, client } : null;
  } catch (error) {
    logger.error('Could not read a row for its owner', { table, id, userId, error });
    return null;
  }
}

/**
 * Update one row, by the caller's own client first. The caller has already
 * checked that this person may do it.
 */
export async function updateRow(
  {
    client,
    table,
    id,
    userId,
  }: { client: AnySupabaseClient; table: string; id: string; userId: string },
  values: Row
): Promise<{ data: Row | null; error: { code?: string; message?: string } | null }> {
  const write = (by: AnySupabaseClient) =>
    fromTable(by, table).update(values).eq('id', id).select('*').single();

  const result = await write(client);
  if (result.error?.code !== NO_ROW) {
    return result;
  }
  const acting = await rowForActor(table, id, userId);
  return acting ? write(acting.client) : result;
}
