/**
 * Sign-ins of apps that keep no secret: one row per computer or app install
 * (oauth_sign_ins), and which renewal token of it is the current one.
 *
 * WHY A RECORD OF ITS OWN. A renewal token is replaced at every use, so no
 * token row stands for "the sign-in on my laptop". This row does: it carries
 * the person's name for the computer, and ending it refuses every token that
 * points at it, whatever state those are in.
 *
 * WHICH TOKEN IS CURRENT. The sign-in counts its renewals in `turn`; each token
 * carries the turn it was issued on. The current token is the one whose turn
 * equals the sign-in's, and nothing else decides it. `revoked_at` on such a
 * token is kept up to date for the lists, never relied on alone.
 *
 * The table is service-role-only, so every query here is a query across people
 * unless it names one. Callers acting for a person always pass `userId`.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { cleanDisplayText } from '@/lib/oauth/displayText';
import { logger } from '@/utils/logger';

function adminDb(): AnySupabaseClient {
  return createAdminClient() as unknown as AnySupabaseClient;
}

export const DEVICE_NAME = { maxLength: 60, fallback: 'A computer' } as const;

/** The person's words for their computer. They are only ever shown as text. */
export function cleanDeviceName(raw: unknown): string {
  return cleanDisplayText(raw, DEVICE_NAME.maxLength, DEVICE_NAME.fallback);
}

export async function createSignIn(params: {
  userId: string;
  actorId: string;
  clientId: string;
  deviceName: string | null;
  scopes: string[];
  resources: string[];
}): Promise<string> {
  const { data, error } = await adminDb()
    .from(DATABASE_TABLES.OAUTH_SIGN_INS)
    .insert({
      user_id: params.userId,
      actor_id: params.actorId,
      client_id: params.clientId,
      device_name: cleanDeviceName(params.deviceName),
      scopes: params.scopes,
      resources: params.resources,
      last_used_at: new Date().toISOString(),
    })
    .select('id')
    .single();
  if (error || !data) {
    // Never a token without its record: the person could not see or end it.
    throw new Error(`Failed to record the sign-in: ${error?.message ?? 'no row'}`);
  }
  return data.id as string;
}

// ── Renewal ─────────────────────────────────────────────────────────────────

/** The columns of a renewal token these rules read. */
export interface SignInToken {
  id: string;
  sign_in_id: string;
  turn: number | null;
  revoked_at: string | null;
}

/**
 * May this token be renewed? Answers the turn the sign-in stands at, or null
 * for no. The caller has already checked the token's client and expiry.
 *
 *  - The sign-in ended (or is gone): no, whichever token it is.
 *  - The current token: yes.
 *  - An older token that was used once, and nothing issued after it ever was:
 *    yes. The answer to its last use got lost on the way (the lid was closed,
 *    the network dropped), so the program still holds the old one and never saw
 *    the new. There is no time limit, because a laptop can sleep for days; the
 *    token's own expiry still holds.
 *  - An older token, and something issued after it WAS used: no, and the
 *    sign-in ends. Whoever used the later one had received it, so they are not
 *    the one still holding this one: two parties have this sign-in and nothing
 *    here can tell which is the person. Ending it stops the thief, and costs
 *    the person one sign-in.
 *  - An older token that was never used itself: no, and the sign-in ends. It was
 *    replaced because someone renewed again from the token before it, so that
 *    one never received it, and now someone who did is here: two parties again.
 *    Answering it as a lost answer would let a thief and the person take turns
 *    for ever, each call looking like the other's lost one.
 *
 * Any answer the database fails to give is a no.
 */
export async function renewalTurn(token: SignInToken): Promise<number | null> {
  const db = adminDb();
  const { data: signIn, error } = await db
    .from(DATABASE_TABLES.OAUTH_SIGN_INS)
    .select('turn, ended_at')
    .eq('id', token.sign_in_id)
    .maybeSingle();
  if (error || !signIn || signIn.ended_at || token.turn === null) {
    return null;
  }
  const current = signIn.turn as number;
  if (token.turn >= current) {
    // Current but revoked, or ahead of its own sign-in: no path writes either.
    return token.turn === current && !token.revoked_at ? current : null;
  }

  const { data: usedLater, error: laterError } = await db
    .from(DATABASE_TABLES.OAUTH_REFRESH_TOKENS)
    .select('id')
    .eq('sign_in_id', token.sign_in_id)
    .gt('turn', token.turn)
    .not('last_used_at', 'is', null)
    .limit(1);
  // Read now, not taken from the caller's row: that one was read before the
  // turn was, and the same program asking twice may have used the token between.
  const { data: own, error: ownError } = await db
    .from(DATABASE_TABLES.OAUTH_REFRESH_TOKENS)
    .select('last_used_at')
    .eq('id', token.id)
    .maybeSingle();
  if (laterError || !usedLater || ownError || !own) {
    return null;
  }
  if (usedLater.length > 0 || !own.last_used_at) {
    logger.warn('A copied renewal token ended a sign-in', { signInId: token.sign_in_id }, 'OAuth');
    await endSignIns({ id: token.sign_in_id });
    return null;
  }
  return current;
}

/**
 * Take the next turn for this token. Returns the new turn, or null when another
 * call took it first or the sign-in ended meanwhile; the caller then issues
 * nothing. Only the holder of a turn may issue the token that carries it.
 */
export async function takeTurn(token: SignInToken, current: number): Promise<number | null> {
  const db = adminDb();
  const now = new Date().toISOString();

  // Marked as used BEFORE the turn is taken. Presenting a token proves someone
  // received it, whether or not this call wins, and an older token presented at
  // the same moment must be able to see that.
  const { error: markError } = await db
    .from(DATABASE_TABLES.OAUTH_REFRESH_TOKENS)
    .update({ last_used_at: now })
    .eq('id', token.id);
  if (markError) {
    return null;
  }

  // The one step that decides between two calls at once: both read `current`,
  // and only the first update still finds it there.
  const { data: taken, error } = await db
    .from(DATABASE_TABLES.OAUTH_SIGN_INS)
    .update({ turn: current + 1, last_used_at: now })
    .eq('id', token.sign_in_id)
    .eq('turn', current)
    .is('ended_at', null)
    .select('id')
    .maybeSingle();
  if (error || !taken) {
    return null;
  }

  // Everything up to the old turn is spent already, by the count. This writes
  // it down for the lists; `lte` keeps it off a token a later call issued.
  const { error: sweepError } = await db
    .from(DATABASE_TABLES.OAUTH_REFRESH_TOKENS)
    .update({ revoked_at: now })
    .eq('sign_in_id', token.sign_in_id)
    .lte('turn', current)
    .is('revoked_at', null);
  if (sweepError) {
    logger.warn('Spent renewal tokens not marked', { error: sweepError.message }, 'OAuth');
  }
  return current + 1;
}

// ── Ending ──────────────────────────────────────────────────────────────────

/** Which sign-ins: one, one of this person's, one app's of theirs, or all theirs. */
export type SignInFilter =
  | { id: string }
  | { id: string; userId: string }
  | { userId: string; clientId: string }
  | { userId: string };

const FILTER_COLUMNS = { id: 'id', userId: 'user_id', clientId: 'client_id' } as const;

/**
 * End sign-ins that are still open. Returns how many ended.
 *
 * Whoever also revokes tokens must call this FIRST. A revoked token of an open
 * sign-in reads as "replaced, and the answer was lost", which is renewed.
 */
export async function endSignIns(filter: SignInFilter): Promise<number> {
  const entries = Object.entries(filter);
  if (entries.length === 0 || entries.some(([, value]) => !value)) {
    // A missing value would drop out of the query and end other people's.
    throw new Error('endSignIns needs every value of its filter');
  }
  const db = adminDb();
  const now = new Date().toISOString();
  let query = db.from(DATABASE_TABLES.OAUTH_SIGN_INS).update({ ended_at: now });
  for (const [key, value] of entries) {
    query = query.eq(FILTER_COLUMNS[key as keyof typeof FILTER_COLUMNS], value);
  }
  const { data, error } = await query.is('ended_at', null).select('id');
  if (error) {
    logger.error('endSignIns failed', { error }, 'OAuth');
    throw error;
  }
  const ids = ((data ?? []) as Array<{ id: string }>).map(row => row.id);
  if (ids.length > 0) {
    // For the lists only: the ended sign-in already refuses these.
    const { error: tokenError } = await db
      .from(DATABASE_TABLES.OAUTH_REFRESH_TOKENS)
      .update({ revoked_at: now })
      .in('sign_in_id', ids)
      .is('revoked_at', null);
    if (tokenError) {
      logger.warn('Tokens of an ended sign-in not marked', { error: tokenError.message }, 'OAuth');
    }
  }
  return ids.length;
}

/** Give a sign-in another name. False when this person has no such open sign-in. */
export async function renameSignIn(userId: string, id: string, name: string): Promise<boolean> {
  const { data, error } = await adminDb()
    .from(DATABASE_TABLES.OAUTH_SIGN_INS)
    .update({ device_name: cleanDeviceName(name) })
    .eq('id', id)
    .eq('user_id', userId)
    .is('ended_at', null)
    .select('id');
  if (error) {
    logger.error('renameSignIn failed', { error, userId }, 'OAuth');
    throw error;
  }
  return (data ?? []).length > 0;
}
