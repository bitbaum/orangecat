/**
 * GET /api/connections/sign-in/callback: an MCP server sends the person back
 * here after they signed in there.
 *
 *   the sealed cookie is this person's, in time, and its state is the one
 *   that came back      -> the code becomes tokens, the server is asked for
 *                          its tools, the connection is kept
 *   they said no there  -> nothing is kept
 *   anything else       -> refused
 *
 * Then back to Catbot, to the bot whose page they started from, with the
 * outcome in the address for one short notice.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { SITE_URL } from '@/config/brand';
import { ROUTES } from '@/config/routes';
import {
  SIGN_IN_COOKIE,
  SIGN_IN_COOKIE_PATH,
  finishSignIn,
} from '@/services/connections/sign-in-flow';
import { logger } from '@/utils/logger';

export const GET = withAuth(async (request: AuthenticatedRequest) => {
  const req = request as unknown as NextRequest;
  const params = req.nextUrl.searchParams;
  const finished = await finishSignIn(
    createAdminClient() as unknown as AnySupabaseClient,
    request.user.id,
    req.cookies.get(SIGN_IN_COOKIE)?.value,
    { state: params.get('state'), code: params.get('code'), error: params.get('error') }
  ).catch(error => {
    logger.error('a connection sign-in did not finish', error, 'connections');
    return { outcome: 'failed' as const, from: null };
  });
  const url = new URL(
    finished.from ? ROUTES.AI_ASSISTANTS.TALK_WITH(finished.from) : ROUTES.AI_ASSISTANTS.TALK,
    SITE_URL
  );
  url.searchParams.set('connection', finished.outcome);
  const res = NextResponse.redirect(url);
  res.cookies.delete({ name: SIGN_IN_COOKIE, path: SIGN_IN_COOKIE_PATH });
  return res;
});
