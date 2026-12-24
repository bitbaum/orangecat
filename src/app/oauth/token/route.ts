/**
 * OAuth2 token endpoint.
 *
 * POST /oauth/token (application/x-www-form-urlencoded)
 *   - grant_type=authorization_code: code, redirect_uri, client_id, code_verifier,
 *     [client_secret for confidential clients] → access/id/refresh tokens.
 *   - Client auth (form, Basic header, or none; a public client's secret is
 *     ignored): src/services/auth/tokenClientAuth.ts.
 *   - grant_type=refresh_token: refresh_token, client_id, [client_secret] → fresh access token
 *     (refresh token rotated for public clients, kept + slid for confidential ones).
 *   - Either grant may name one `resource` (RFC 8707). It must be one the
 *     sign-in covers (asked for at /oauth/authorize); anything else is
 *     `invalid_target`. Omitting it means the only one covered; when the sign-in
 *     covers several, the call must say which, and the answer lists them.
 *
 * Errors follow RFC 6749 §5.2 ({ error, error_description }, 400). Tokens are
 * never cached.
 */
import { NextRequest, NextResponse } from 'next/server';
import { consumeAuthCode, issueTokens, rotateRefreshToken } from '@/services/auth/oauthProvider';
import { INVALID_TARGET, type ResourceNotNamed } from '@/services/auth/grantedResources';
import { authenticateTokenClient } from '@/services/auth/tokenClientAuth';
import { findOAuthResources } from '@/lib/oauth/config';
import { OPEN_CORS_HEADERS, corsPreflight } from '@/lib/oauth/metadata';
import { logger } from '@/utils/logger';

export const dynamic = 'force-dynamic';

// CORS: browser-based MCP clients redeem codes from their own origin. No
// cookie is read here — a code is worthless without its PKCE verifier.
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

  const grantType = get('grant_type');
  const auth = await authenticateTokenClient({
    authorization: req.headers.get('authorization'),
    formClientId: get('client_id'),
    formClientSecret: get('client_secret'),
  });
  if ('error' in auth) {
    return err(auth.error, auth.description, auth.status);
  }
  const { client } = auth;

  // RFC 8707: an unknown resource is refused before any grant is looked at.
  const resources = findOAuthResources(
    form.getAll('resource').filter((v): v is string => typeof v === 'string')
  );
  if (!resources) {
    return err(INVALID_TARGET, 'resource is not a resource this server issues tokens for');
  }
  if (resources.length > 1) {
    return err(INVALID_TARGET, 'an access token is for one resource: name one per call');
  }
  const resource = resources[0];
  const targetRefused = (reason: typeof INVALID_TARGET | ResourceNotNamed) =>
    err(
      INVALID_TARGET,
      reason === INVALID_TARGET
        ? 'resource does not match one this grant was issued for'
        : `this sign-in covers several resources: name one of them as resource: ${reason.nameOneOf.join(' ')}`
    );

  try {
    if (grantType === 'authorization_code') {
      const code = get('code');
      const redirectUri = get('redirect_uri');
      const codeVerifier = get('code_verifier');
      if (!code || !redirectUri || !codeVerifier) {
        return err('invalid_request', 'code, redirect_uri, and code_verifier are required');
      }
      const consumed = await consumeAuthCode(code, {
        clientId: client.client_id,
        redirectUri,
        codeVerifier,
        resource: resource?.uri,
      });
      if (!consumed) {
        return err('invalid_grant', 'authorization code invalid, expired, or already used');
      }
      if (consumed === INVALID_TARGET || 'nameOneOf' in consumed) {
        return targetRefused(consumed);
      }
      const tokens = await issueTokens({
        client,
        actorId: consumed.actorId,
        userId: consumed.userId,
        scopes: consumed.scopes,
        nonce: consumed.nonce,
        resource: consumed.resource,
        resources: consumed.resources,
        deviceName: consumed.deviceName ?? null,
      });
      return NextResponse.json(tokens, { headers: NO_STORE });
    }

    if (grantType === 'refresh_token') {
      const refreshToken = get('refresh_token');
      if (!refreshToken) {
        return err('invalid_request', 'refresh_token is required');
      }
      const tokens = await rotateRefreshToken(refreshToken, client, { resource: resource?.uri });
      if (!tokens) {
        return err('invalid_grant', 'refresh token invalid, expired, or revoked');
      }
      if (tokens === INVALID_TARGET || 'nameOneOf' in tokens) {
        return targetRefused(tokens);
      }
      return NextResponse.json(tokens, { headers: NO_STORE });
    }

    return err('unsupported_grant_type', `grant_type '${grantType}' is not supported`);
  } catch (error) {
    logger.error('Token endpoint failure', error, 'OAuth');
    return err('server_error', 'could not issue tokens', 500);
  }
}

export function OPTIONS() {
  return corsPreflight();
}
