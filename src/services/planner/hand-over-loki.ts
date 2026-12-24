/**
 * Work in Loki that a hand-over waits for: is it over yet?
 *
 * Loki also tells us itself (services/loki/run-update.ts). This is the other
 * way round, for a message that never arrived. Reaches no model.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { getUserActorId } from '@/domain/actors';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { followLokiRun, runMoves } from '@/services/loki/follow-run';
import { readLokiSessions } from '@/services/loki/sessions';
import { runEnded } from './hand-over-answers';
import { waitOf } from './hand-over-shape';

export interface BotOfPerson {
  userId: string;
  assistantId: string;
}

/** Rows of one person looked at in one go: a long list of theirs must not keep everybody else waiting. */
const EACH = 10;
/** Rows read for each one that is used, so the ones behind a long list are seen at all. */
const READ_AHEAD = 10;

interface WaitingRow {
  created_by: string;
  delegate_assistant_id: string | null;
  delegate_waits: unknown;
}

const stillOpen = (admin: AnySupabaseClient) =>
  fromTable(admin, DATABASE_TABLES.TASKS)
    .select('created_by, delegate_assistant_id, delegate_waits')
    .eq('delegate_state', 'working')
    .eq('is_completed', false)
    .eq('is_archived', false);

/** The oldest first, but only so many of one person. Pure. */
function fairShare(rows: readonly WaitingRow[], limit: number): WaitingRow[] {
  const seen = new Map<string, number>();
  return rows
    .filter(row => {
      const n = (seen.get(row.created_by) ?? 0) + 1;
      seen.set(row.created_by, n);
      return n <= EACH;
    })
    .slice(0, limit);
}

/** Read each run a hand-over waits for, and let the ones that ended go on. Returns how many ended. */
export async function readWaitedRuns(admin: AnySupabaseClient, limit: number): Promise<number> {
  const { data } = await stillOpen(admin)
    .not('delegate_waits', 'is', null)
    .order('delegated_at', { ascending: true })
    .limit(limit * READ_AHEAD);
  const waited = new Map<string, { userId: string; project: string; runId: string }>();
  for (const row of fairShare((data ?? []) as WaitingRow[], limit)) {
    const waits = waitOf(row.delegate_waits);
    for (const run of waits?.kind === 'run' ? waits.runs : []) {
      waited.set(`${row.created_by}:${run.runId}`, { userId: row.created_by, ...run });
    }
  }
  let ended = 0;
  for (const { userId, project, runId } of waited.values()) {
    const actorId = await getUserActorId(admin, userId);
    if (!actorId) {
      continue;
    }
    const status = await readLokiSessions({ actorId, runId, poll: true });
    const state = status.ok ? status.sessions[0]?.state : undefined;
    // Not readable is not over. One that needs the person is not either: they
    // answer it in Loki, and it goes on.
    if (!state || runMoves(state) || state === 'needs_you') {
      continue;
    }
    const { text } = await followLokiRun(actorId, { project, runId }, { waitMs: 0 });
    await runEnded(admin, userId, { runId, line: text });
    ended += 1;
  }
  return ended;
}

/** The bots that have a task ready and nobody working on it: after a restart, or when a wait is over. */
export async function botsWithWork(
  admin: AnySupabaseClient,
  limit: number
): Promise<BotOfPerson[]> {
  const { data } = await stillOpen(admin)
    .is('delegate_waits', null)
    .is('delegate_turn_at', null)
    .order('delegated_at', { ascending: true })
    .limit(limit * READ_AHEAD);
  const bots = new Map<string, BotOfPerson>();
  for (const row of fairShare((data ?? []) as WaitingRow[], limit)) {
    if (row.delegate_assistant_id) {
      bots.set(`${row.created_by}:${row.delegate_assistant_id}`, {
        userId: row.created_by,
        assistantId: row.delegate_assistant_id,
      });
    }
  }
  return [...bots.values()];
}
