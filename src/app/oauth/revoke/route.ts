/**
 * Token revocation (RFC 7009) — how an app signs the person out on our side too.
 *
 * POST /oauth/revoke (application/x-www-form-urlencoded)
 *   token, [token_type_hint], client_id, [client_secret for confidential clients]
 *
 * Client authentication is the token endpoint's (tokenClientAuth.ts). An
 * unknown token answers 200: the app's goal, that the token does not work, is
 * reached. `token_type_hint` is accepted and not needed: a hint may be wrong,
 * and the token itself says what it is.
 *
 * Not rate limited, because the token endpoint is not either: both only answer
 * to someone holding a 256-bit token, and this one can only take access away.
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticateTokenClient } from '@/services/auth/tokenClientAuth';
import { revokeRefreshToken } from '@/services/auth/tokenRevocation';
import { OPEN_CORS_HEADERS, corsPreflight } from '@/lib/oauth/metadata';
import { logger } from '@/utils/logger';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...OPEN_CORS_HEADERS };

function err(error: string, description: string, status = 400) {
  return NextResponse.json(
    { error, error_description: description },
    { status, headers: NO_STORE }
  );
}

export async function POST(req: NextRequest) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return err('invalid_request', 'expected application/x-www-form-urlencoded body');
  }
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === 'string' ? v : null;
  };

  const auth = await authenticateTokenClient({
    authorization: req.headers.get('authorization'),
    formClientId: get('client_id'),
    formClientSecret: get('client_secret'),
  });
  if ('error' in auth) {
    return err(auth.error, auth.description, auth.status);
  }
  const token = get('token');
  if (!token) {
    return err('invalid_request', 'token is required');
  }

  try {
    const result = await revokeRefreshToken(token, auth.client);
    if (result === 'access_token') {
      return err(
        'unsupported_token_type',
        'an access token cannot be revoked and runs out by itself; revoke the refresh token'
      );
    }
    if (result === 'other_client') {
      return err('invalid_grant', 'the token was issued to another client; nothing was changed');
    }
    return new Response(null, { status: 200, headers: NO_STORE });
  } catch (error) {
    logger.error('Token revocation failed', error, 'OAuth');
    return err('server_error', 'the token could not be revoked; try again', 503);
  }
}

export function OPTIONS() {
  return corsPreflight();
}
