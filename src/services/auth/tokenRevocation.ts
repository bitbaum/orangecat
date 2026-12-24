/**
 * An app gives back a renewal token (RFC 7009), usually because the person
 * pressed "sign out" in it.
 *
 * For a program on a computer that ends the sign-in, not one token: any token
 * of a sign-in stands for all of it, and a spent one handed in must not leave
 * the current one working. A token with no sign-in (a confidential client's, or
 * one from before sign-ins were recorded) is ended by itself.
 */
import { createHash } from 'node:crypto';
import { decodeJwt } from 'jose';
import { DATABASE_TABLES } from '@/config/database-tables';
import { OAUTH_ISSUER } from '@/lib/oauth/config';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { endSignIns } from '@/services/auth/signIns';
import type { OAuthClient } from '@/services/auth/oauthProvider';

/**
 * - `done`: the token no longer works, or never did (RFC 7009 §2.2 makes those
 *   the same answer: the app has nothing left to do).
 * - `other_client`: it was issued to another app, and nothing was changed.
 * - `access_token`: ours, but it cannot be taken back; it runs out by itself.
 */
export type RevocationResult = 'done' | 'other_client' | 'access_token';

/**
 * Whether this is one of our signed tokens. The signature is not checked: the
 * answer only chooses the error sent back to whoever holds it, and one that has
 * run out must get the same answer.
 */
function isOurSignedToken(token: string): boolean {
  try {
    return decodeJwt(token).iss === OAUTH_ISSUER;
  } catch {
    return false;
  }
}

/** Throws when the database fails: the app must not be told it worked. */
export async function revokeRefreshToken(
  token: string,
  client: OAuthClient
): Promise<RevocationResult> {
  if (isOurSignedToken(token)) {
    return 'access_token';
  }
  const db = createAdminClient() as unknown as AnySupabaseClient;
  const { data, error } = await db
    .from(DATABASE_TABLES.OAUTH_REFRESH_TOKENS)
    .select('id, client_id, sign_in_id')
    .eq('token_hash', createHash('sha256').update(token).digest('hex'))
    .maybeSingle();
  if (error) {
    throw new Error(`Failed to look up the token: ${error.message}`);
  }
  if (!data) {
    return 'done';
  }
  if (data.client_id !== client.client_id) {
    return 'other_client';
  }
  if (data.sign_in_id) {
    await endSignIns({ id: data.sign_in_id });
    return 'done';
  }
  const { error: revokeError } = await db
    .from(DATABASE_TABLES.OAUTH_REFRESH_TOKENS)
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', data.id)
    .is('revoked_at', null);
  if (revokeError) {
    throw new Error(`Failed to revoke the token: ${revokeError.message}`);
  }
  return 'done';
}
