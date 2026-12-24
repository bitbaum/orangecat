/**
 * A database client with one person's own rights, for work they said yes to
 * from a program outside. There is no browser session in such a call, only
 * their token for our server, and the service role is no stand-in: it is
 * refused nothing, and the Cat's actions count on the database refusing what
 * is not this person's.
 *
 * The sign-in is made the way switching identities makes one
 * (domain/identities/switching.ts): a one-time code that is never sent
 * anywhere. It lives in this one call and `end` closes it.
 *
 * The caller has proven who the person is AND that they allowed this. Nothing
 * here checks either.
 */
import { createPublicClient } from '@/lib/supabase/public';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { logger } from '@/utils/logger';

const LOG = 'ClientAsPerson';

export interface PersonClient {
  client: AnySupabaseClient;
  /** Ends this sign-in and no other. Never throws. */
  end: () => Promise<void>;
}

/** Null when it could not be made; the work must not be done another way then. */
export async function clientAsPerson(
  admin: AnySupabaseClient,
  userId: string
): Promise<PersonClient | null> {
  try {
    const { data: found, error: missing } = await admin.auth.admin.getUserById(userId);
    const email = found?.user?.email;
    if (missing || !email) {
      return null;
    }
    const { data: link, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
    const code = link?.properties?.email_otp;
    if (error || !code) {
      logger.error('no code for the person', { userId, code: error?.code }, LOG);
      return null;
    }
    const client = createPublicClient() as unknown as AnySupabaseClient;
    const { data: signedIn, error: refused } = await client.auth.verifyOtp({
      email,
      token: code,
      type: 'email',
    });
    // The address is only how the code is asked for; who came in is what counts.
    if (refused || signedIn?.user?.id !== userId) {
      logger.error('the person could not be stood in for', { userId, code: refused?.code }, LOG);
      await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
      return null;
    }
    return {
      client,
      end: async () => {
        await client.auth.signOut({ scope: 'local' }).catch(error => {
          logger.warn('a sign-in made for one call was not closed', { userId, error }, LOG);
        });
      },
    };
  } catch (error) {
    logger.error('no client for the person', { userId, error }, LOG);
    return null;
  }
}
