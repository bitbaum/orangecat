/** What was said in a thread so far, as the model is shown it. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { proposalFromMetadata, withProposal } from '@/services/companions/hands';

type HistoryRow = { role: string; content: string; metadata?: unknown };

/** Lines of a thread the model is shown each turn. */
export const HISTORY_LINES = 20;

/** Rows read newest first, put back in the order they were said. */
export function latestFirstToChronological<T>(rows: readonly T[]): T[] {
  return [...rows].reverse();
}

export async function readHistory(
  supabase: SupabaseClient,
  convId: string
): Promise<Array<{ role: string; content: string }>> {
  // The LATEST lines, oldest first. Read
  //    ascending with a limit, a thread longer than the limit showed the
  //    model its first lines forever and never the newest ones (a bot's own
  //    steps and routines add lines fast).
  const { data: historyData } = await supabase
    .from(DATABASE_TABLES.AI_MESSAGES)
    .select('role, content, metadata')
    .eq('conversation_id', convId)
    // Legacy threads stored the prompt as a system row; the prompt is composed
    // per turn now (with memory), so a stored copy would only go stale.
    .neq('role', 'system')
    .order('created_at', { ascending: false })
    .limit(HISTORY_LINES);
  // A stored turn is the words the person saw; the model is shown the fence
  // it wrote too, or it learns from its own history to stop proposing.
  return latestFirstToChronological((historyData || []) as HistoryRow[]).map(row => {
    const proposal = row.role === 'assistant' ? proposalFromMetadata(row.metadata) : null;
    return {
      role: row.role,
      content: proposal ? withProposal(row.content, proposal) : row.content,
    };
  });
}
