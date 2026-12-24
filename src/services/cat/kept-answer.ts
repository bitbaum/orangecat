/**
 * What the person answered to a question of the Cat's or a bot's, and what
 * came of it, kept on the question itself. A program outside that asks twice
 * is told what the first answer did; nothing runs again.
 */
import { STATUS } from '@/config/database-constants';
import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { UNDO_CALLS, type UndoCall } from '@/services/planner/result';
import { logger } from '@/utils/logger';

export interface KeptAnswer {
  answer: 'yes' | 'no';
  /** False when a yes ran and did not go through. */
  ok: boolean;
  sentence: string;
  /** The page of what came of it, as the action gave it. */
  url: string | null;
  undo: UndoCall | null;
}

/** What an action or a stored row says the way back is; anything else is none. Pure. */
export function undoIn(value: unknown): UndoCall | null {
  const call = value as Partial<UndoCall> | null | undefined;
  return typeof call === 'object' &&
    call !== null &&
    UNDO_CALLS.some(u => u === call.do) &&
    typeof call.arguments === 'object' &&
    call.arguments !== null
    ? (call as UndoCall)
    : null;
}

/** A stored answer, or null when none was kept. Pure. */
export function keptAnswerOf(stored: unknown): KeptAnswer | null {
  const kept = stored as Partial<KeptAnswer> | null | undefined;
  if (typeof kept !== 'object' || kept === null || typeof kept.sentence !== 'string') {
    return null;
  }
  if (kept.answer !== 'yes' && kept.answer !== 'no') {
    return null;
  }
  return {
    answer: kept.answer,
    ok: kept.ok === true,
    sentence: kept.sentence,
    url: typeof kept.url === 'string' ? kept.url : null,
    undo: undoIn(kept.undo),
  };
}

/** Never throws: the answer was already acted on. */
export async function keepAnswer(
  admin: AnySupabaseClient,
  userId: string,
  id: string,
  answer: KeptAnswer
): Promise<void> {
  try {
    const { error } = await fromTable(admin, DATABASE_TABLES.CAT_PENDING_ACTIONS)
      .update({ outcome: answer })
      .eq('id', id)
      .eq('user_id', userId)
      // The row says which answer counted. A no that came a moment after a yes
      // must not be written over what the yes did.
      .eq(
        'status',
        answer.answer === 'yes'
          ? STATUS.CAT_PENDING_ACTIONS.CONFIRMED
          : STATUS.CAT_PENDING_ACTIONS.REJECTED
      );
    if (error) {
      throw error;
    }
  } catch (error) {
    logger.warn('answer not kept', { id, error }, 'KeptAnswer');
  }
}
