/** Putting an article that already has a row on the walls it belongs on. */
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { TIMELINE_TABLES } from '@/config/database-tables';
import type { TimelineContext } from '@/services/timeline/utils/timeline-contexts';

export async function putOnWalls(
  client: AnySupabaseClient,
  articleId: string,
  walls: TimelineContext[]
): Promise<{ error?: string }> {
  const { error } = await fromTable(client, TIMELINE_TABLES.EVENT_VISIBILITY).upsert(
    walls.map(wall => ({ ...wall, event_id: articleId })),
    { onConflict: 'event_id,timeline_type,timeline_owner_id', ignoreDuplicates: true }
  );
  return error ? { error: error.message } : {};
}
