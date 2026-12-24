/**
 * What a person agreed an app may do (oauth_user_grants, one row per person and
 * app). A trusted app whose request is covered by it skips the consent screen;
 * for every other app it is what Settings lists.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import type { ProfileClaim } from '@/lib/oauth/config';

function adminDb(): AnySupabaseClient {
  return createAdminClient() as unknown as AnySupabaseClient;
}

export async function hasRememberedGrant(
  userId: string,
  clientId: string,
  scopes: string[]
): Promise<boolean> {
  const { data } = await adminDb()
    .from(DATABASE_TABLES.OAUTH_USER_GRANTS)
    .select('scopes')
    .eq('user_id', userId)
    .eq('client_id', clientId)
    .maybeSingle();
  if (!data) {
    return false;
  }
  const granted = new Set((data.scopes ?? []) as string[]);
  return scopes.every(s => granted.has(s));
}

/**
 * Remember what the person agreed to, ADDED to what they agreed to before for
 * the same app. An app that signs in on two computers may ask for less on the
 * second; replacing the list there would make the first ask all over again.
 * Taking permissions back is removing the app, which deletes the row.
 *
 * `withheld` is what the person chose on the consent screen. Left undefined,
 * the stored choice is kept (a re-consent for more scopes must not quietly
 * re-show a picture someone had hidden).
 */
export async function recordGrant(
  userId: string,
  clientId: string,
  scopes: string[],
  withheld?: ProfileClaim[]
): Promise<void> {
  const db = adminDb();
  // A failed read leaves only the new ones: the person is asked again, which is
  // the safe way to be wrong.
  const { data: before } = await db
    .from(DATABASE_TABLES.OAUTH_USER_GRANTS)
    .select('scopes')
    .eq('user_id', userId)
    .eq('client_id', clientId)
    .maybeSingle();
  await db.from(DATABASE_TABLES.OAUTH_USER_GRANTS).upsert(
    {
      user_id: userId,
      client_id: clientId,
      scopes: [...new Set([...((before?.scopes ?? []) as string[]), ...scopes])],
      granted_at: new Date().toISOString(),
      ...(withheld ? { withheld_claims: withheld } : {}),
    },
    { onConflict: 'user_id,client_id' }
  );
}
