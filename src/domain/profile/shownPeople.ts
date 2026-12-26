/** Names for a set of accounts, as a list shows them next to each row. */

import { DATABASE_TABLES } from '@/config/database-tables';
import { fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';

export interface ShownPerson {
  userId: string;
  name: string;
  username: string | null;
}

interface Row {
  id: string;
  name: string | null;
  username: string | null;
}

export async function shownPeople(
  admin: AnySupabaseClient,
  userIds: Array<string | null | undefined>
): Promise<(userId: string) => ShownPerson> {
  const ids = [...new Set(userIds.filter((id): id is string => !!id))];
  const { data } = ids.length
    ? ((await fromTable(admin, DATABASE_TABLES.PROFILES)
        .select('id, name, username')
        .in('id', ids)) as { data: Row[] | null })
    : { data: [] };
  const found = new Map((data ?? []).map(p => [p.id, p]));
  return userId => {
    const p = found.get(userId);
    return { userId, name: p?.name || p?.username || 'Someone', username: p?.username ?? null };
  };
}
