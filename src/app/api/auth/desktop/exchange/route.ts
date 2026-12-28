/**
 * POST /api/auth/desktop/exchange — Catbot's desktop app brings the code the
 * browser handed it, with the secret only it holds, and its window is signed
 * in (services/auth/desktop-handover.ts).
 *
 * Body: { code }; the secret comes in a header that the app itself adds to
 * this one request and that no page inside it can set (desktop/catbot,
 * rules.mjs). No session is needed: the two together are the credential.
 * So a link somebody posted in a chat cannot sign the app in as them: their
 * code would arrive without a secret, or with this app's own, which it does
 * not fit.
 *
 * Only the app may ask. A web page that posted somebody else's code here
 * would sign its visitor in to an account the page's owner chose, so the
 * request must be JSON, come from this site's own page, and carry the app's
 * mark. A browser lets a page fake none of the three.
 */
import { type NextRequest } from 'next/server';
import {
  apiBadRequest,
  apiError,
  apiForbidden,
  apiServiceUnavailable,
  apiSuccess,
  handleApiError,
} from '@/lib/api/standardResponse';
import { createRateLimitResponse, rateLimitEmailCodeByIp } from '@/lib/rate-limit';
import { getAdminClient } from '@/lib/supabase/admin';
import { createServerClient } from '@/lib/supabase/server';
import {
  CATBOT_DESKTOP_AGENT_MARK,
  CATBOT_DESKTOP_COPY,
  CATBOT_DESKTOP_SIGN_IN,
} from '@/config/catbot-desktop';
import { desktopKey, readDesktopCode } from '@/services/auth/desktop-handover';
import { logger } from '@/utils/logger';

export const dynamic = 'force-dynamic';

/** From this site's own page, inside the app, as JSON. */
function fromTheApp(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  let sameSite = false;
  try {
    sameSite = !!origin && !!host && new URL(origin).host === host;
  } catch {
    sameSite = false;
  }
  return (
    sameSite &&
    (request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json') &&
    (request.headers.get('user-agent') ?? '').includes(`${CATBOT_DESKTOP_AGENT_MARK}/`)
  );
}

export async function POST(request: NextRequest) {
  try {
    const byIp = await rateLimitEmailCodeByIp(request);
    if (!byIp.success) {
      return createRateLimitResponse(byIp);
    }
    if (!fromTheApp(request)) {
      return apiForbidden(CATBOT_DESKTOP_COPY.signIn.failed);
    }
    const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
    const verifier = request.headers.get(CATBOT_DESKTOP_SIGN_IN.header);
    const key = desktopKey();
    if (!key) {
      return apiServiceUnavailable(CATBOT_DESKTOP_COPY.signIn.failed);
    }
    const grant = readDesktopCode(body?.code, verifier, key);
    if (!grant) {
      return apiBadRequest(CATBOT_DESKTOP_COPY.signIn.staleLink);
    }

    // The same generate-then-exchange as a switch of identity: a one-time
    // code made for the account's address and used here, never sent anywhere.
    const admin = getAdminClient();
    const { data: found } = await admin.auth.admin.getUserById(grant.userId);
    const email = found?.user?.email;
    if (!email) {
      return apiError(CATBOT_DESKTOP_COPY.signIn.noAddress, 'NO_ADDRESS', 409);
    }
    const { data: link, error } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email,
    });
    const otp = link?.properties?.email_otp;
    if (error || !otp) {
      logger.error('no code for the desktop app', { code: error?.code }, 'DesktopSignIn');
      return apiServiceUnavailable(CATBOT_DESKTOP_COPY.signIn.failed);
    }
    const supabase = await createServerClient();
    const signedIn = await supabase.auth.verifyOtp({ email, token: otp, type: 'email' });
    // The address is only how the code is asked for; who came in is what counts.
    if (signedIn.error || signedIn.data?.user?.id !== grant.userId) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      logger.error(
        'the desktop app was not signed in',
        { code: signedIn.error?.code },
        'DesktopSignIn'
      );
      return apiServiceUnavailable(CATBOT_DESKTOP_COPY.signIn.failed);
    }
    return apiSuccess({ signedIn: true });
  } catch (error) {
    return handleApiError(error);
  }
}
