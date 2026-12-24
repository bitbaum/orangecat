import supabase from '@/lib/supabase/browser';

/** Why writing did not reach the account, in the terms the writer is told. */
export type SaveProblem = 'offline' | 'signed-out' | 'failed';

const NO_CONNECTION = /failed to fetch|networkerror|network error|load failed|timed? ?out|abort/i;

export function problemFrom(message: string | undefined): SaveProblem {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'offline';
  }
  return message && NO_CONNECTION.test(message) ? 'offline' : 'failed';
}

/**
 * What already stands in the way of a save, asked before trying. Signed out,
 * the database would answer "no such row" and "not allowed", which say nothing
 * to the person whose session ran out while they were writing.
 */
export async function problemBeforeSaving(userId: string): Promise<SaveProblem | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'offline';
  }
  const { data, error } = await supabase.auth.getSession();
  if (data.session?.user.id === userId) {
    return null;
  }
  return error && problemFrom(error.message) === 'offline' ? 'offline' : 'signed-out';
}
