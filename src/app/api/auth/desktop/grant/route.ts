/**
 * POST /api/auth/desktop/grant — the signed-in person says yes to Catbot's
 * desktop app signing in as them (services/auth/desktop-handover.ts).
 *
 * Body: { challenge }. Answers the `catbot://` link the browser then opens.
 * The code in it is good for two minutes and only for the app that asked.
 */
import type { NextRequest } from 'next/server';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiError,
  apiRateLimited,
  apiServiceUnavailable,
  apiSuccess,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { CATBOT_DESKTOP_COPY, CATBOT_DESKTOP_PROTOCOL } from '@/config/catbot-desktop';
import { desktopKey, makeDesktopCode, validChallenge } from '@/services/auth/desktop-handover';

export const dynamic = 'force-dynamic';

export const POST = withAuth(async (request: AuthenticatedRequest) => {
  const { user } = request;
  const rl = await rateLimitWriteAsync(user.id);
  if (!rl.success) {
    return apiRateLimited('Rate limit exceeded', retryAfterSeconds(rl));
  }
  const body = (await (request as NextRequest).json().catch(() => null)) as {
    challenge?: unknown;
  } | null;
  if (!validChallenge(body?.challenge)) {
    return apiBadRequest(CATBOT_DESKTOP_COPY.signIn.staleLink);
  }
  // The app is signed in the way a switch of identity is: by a code made for
  // the account's address. An account without one cannot be handed over.
  if (!user.email) {
    return apiError(CATBOT_DESKTOP_COPY.signIn.noAddress, 'NO_ADDRESS', 409);
  }
  const key = desktopKey();
  if (!key) {
    return apiServiceUnavailable(CATBOT_DESKTOP_COPY.signIn.failed);
  }
  const code = makeDesktopCode({ userId: user.id, challenge: body.challenge }, key);
  return apiSuccess({ link: `${CATBOT_DESKTOP_PROTOCOL}://signin?code=${code}` });
});
