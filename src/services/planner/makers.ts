/**
 * The name of the program that wrote an entry or a to-do, for "Added by …".
 *
 * A row keeps the program's id, not its name: a name the program chose itself
 * must not sit in the person's data as if it were theirs. The names are in the
 * list of connected programs, which only the server can read, so this uses the
 * service role: it takes ids off rows the person was already given, and hands
 * back what the sign-in screen shows everybody.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { cleanDisplayText } from '@/lib/oauth/displayText';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAME_MAX = 60;

/** A program, and not the person, their Cat or a bot (whose id is a UUID). Pure. */
const isProgram = (madeBy: string | null | undefined): madeBy is string =>
  Boolean(madeBy) && madeBy !== 'me' && madeBy !== 'cat' && !UUID.test(madeBy as string);

/** The same rows, those a program wrote with its name on them. Never throws. */
export async function withMakerNames<T extends { madeBy?: string | null }>(
  rows: readonly T[]
): Promise<Array<T & { madeByName?: string }>> {
  const ids = [...new Set(rows.flatMap(r => (isProgram(r.madeBy) ? [r.madeBy] : [])))];
  if (ids.length === 0) {
    return [...rows];
  }
  try {
    const admin = getAdminClient() as unknown as AnySupabaseClient;
    const { data, error } = await fromTable(admin, DATABASE_TABLES.OAUTH_CLIENTS)
      .select('client_id, name')
      .in('client_id', ids);
    if (error) {
      throw error;
    }
    const names = new Map(
      ((data ?? []) as Array<{ client_id: string; name: unknown }>).map(c => [
        c.client_id,
        cleanDisplayText(c.name, NAME_MAX, ''),
      ])
    );
    return rows.map(r => {
      const madeByName = r.madeBy ? names.get(r.madeBy) : undefined;
      return madeByName ? { ...r, madeByName } : r;
    });
  } catch (error) {
    logger.warn('names of programs not read', { error }, 'PlannerMakers');
    return [...rows];
  }
}
