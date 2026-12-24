/**
 * OIDC provider service — authorization-code (+PKCE) and refresh-token flows.
 *
 * Backs the /oauth/authorize and /oauth/token endpoints. All secrets (client
 * secrets, auth codes, refresh tokens) are stored sha256-hashed, mirroring
 * integration_keys. The oauth_* tables are service-role-only (RLS, no policies),
 * so every query here uses the admin client. They aren't in the hand-written
 * `Database` type, so we use the codebase's loose AnySupabaseClient — same as the
 * rest of the dynamic data layer.
 *
 * See src/lib/oauth/config.ts (SSOT) and docs/architecture/PLATFORM_AND_COLLABORATION.md.
 */
import { createHash, randomBytes } from 'node:crypto';
import { DATABASE_TABLES } from '@/config/database-tables';
import { SignJWT } from 'jose';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { getSigningKey } from '@/lib/oauth/keys';
import {
  OAUTH_CLIENT_ORIGINS,
  OAUTH_ISSUER,
  OAUTH_SIGNING_ALG,
  OAUTH_TTL,
  SUPPORTED_SCOPE_NAMES,
  parseAndValidateScopes,
  refreshTokenSeconds,
  scopesForResources,
  type OAuthClientOrigin,
  type OAuthResource,
} from '@/lib/oauth/config';
import { sameLoopbackAddress } from '@/lib/oauth/loopback';
import {
  INVALID_TARGET,
  accessScopes,
  boundResources,
  pickResource,
  resourceColumns,
  type ResourceNotNamed,
} from '@/services/auth/grantedResources';
import { profileClaims } from '@/services/auth/oidcProfileClaims';
import {
  cleanDeviceName,
  createSignIn,
  endSignIns,
  renewalTurn,
  takeTurn,
} from '@/services/auth/signIns';
import { logger } from '@/utils/logger';

function adminDb(): AnySupabaseClient {
  return createAdminClient() as unknown as AnySupabaseClient;
}

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');
const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');

export interface OAuthClient {
  id: string;
  client_id: string;
  client_secret_hash: string | null;
  name: string;
  redirect_uris: string[];
  allowed_scopes: string[];
  is_confidential: boolean;
  is_trusted: boolean;
  disabled_at: string | null;
  /** 'dcr' when the client registered itself via /oauth/register. */
  registered_via: OAuthClientOrigin;
  /** The app's own privacy policy / terms (RFC 7591), shown on consent. NULL = none. */
  policy_uri: string | null;
  tos_uri: string | null;
}

export async function getClient(clientId: string): Promise<OAuthClient | null> {
  const { data } = await adminDb()
    .from(DATABASE_TABLES.OAUTH_CLIENTS)
    .select('*')
    .eq('client_id', clientId)
    .is('disabled_at', null)
    .maybeSingle();
  return (data as OAuthClient | null) ?? null;
}

/**
 * Exact redirect-uri match — no wildcards, ever. The one difference allowed is
 * the port of an address on the person's own computer (src/lib/oauth/loopback.ts).
 */
export function clientAllowsRedirect(client: OAuthClient, uri: string): boolean {
  return client.redirect_uris.some(
    registered => registered === uri || sameLoopbackAddress(registered, uri)
  );
}

export function verifyClientSecret(client: OAuthClient, secret: string | null): boolean {
  if (!client.is_confidential) {
    return true; // public client — authenticated by PKCE instead
  }
  return !!client.client_secret_hash && !!secret && sha256(secret) === client.client_secret_hash;
}

/**
 * Narrow the requested scopes to what the client is allowed to ask for. A
 * client we registered has a fixed ceiling, kept in its row. One that
 * registered itself never had one: its row lists every scope of the day it
 * registered, and reading that list as a ceiling shut it out of every scope
 * added since. For it, the person's consent is the gate.
 */
export function effectiveScopes(client: OAuthClient, requested: string[]): string[] {
  const ceiling =
    client.registered_via === OAUTH_CLIENT_ORIGINS.dcr
      ? SUPPORTED_SCOPE_NAMES
      : client.allowed_scopes;
  return requested.filter(s => ceiling.includes(s));
}

/**
 * The scopes a consent may grant: known scopes only, narrowed to the target
 * resources (or their defaults when none were asked for — see
 * scopesForResources), then to the client's own ceiling. The authorize page and
 * the approve action both call this, so a replayed form can't widen it.
 */
export function grantableScopes(
  client: OAuthClient,
  rawScope: string | null | undefined,
  resources: readonly OAuthResource[]
): string[] {
  const { granted } = parseAndValidateScopes(rawScope);
  return effectiveScopes(client, scopesForResources(granted, resources));
}

// ── Authorization codes ────────────────────────────────────────────────────

export async function createAuthCode(params: {
  clientId: string;
  actorId: string;
  userId: string;
  redirectUri: string;
  scopes: string[];
  codeChallenge: string;
  codeChallengeMethod: string;
  nonce?: string | null;
  /** RFC 8707 resources asked for; each access token is for one of them (its `aud`). */
  resources?: string[];
  /** What the person calls the computer this sign-in is on. */
  deviceName?: string | null;
}): Promise<string> {
  const code = randomToken(32);
  const expiresAt = new Date(Date.now() + OAUTH_TTL.authCode * 1000).toISOString();
  const { error } = await adminDb()
    .from(DATABASE_TABLES.OAUTH_AUTH_CODES)
    .insert({
      code_hash: sha256(code),
      client_id: params.clientId,
      actor_id: params.actorId,
      user_id: params.userId,
      redirect_uri: params.redirectUri,
      scopes: params.scopes,
      code_challenge: params.codeChallenge,
      code_challenge_method: params.codeChallengeMethod,
      nonce: params.nonce ?? null,
      ...resourceColumns(params.resources ?? []),
      device_name: params.deviceName ? cleanDeviceName(params.deviceName) : null,
      expires_at: expiresAt,
    });
  if (error) {
    throw new Error(`Failed to create auth code: ${error.message}`);
  }
  return code;
}

export interface ConsumedCode {
  actorId: string;
  userId: string;
  scopes: string[];
  nonce: string | null;
  /** The one the access token is for, and all the sign-in covers. */
  resource: string | null;
  resources: string[];
  deviceName: string | null;
}

/**
 * Validate + single-use-consume an authorization code. Returns null on ANY
 * failure (unknown / replayed / expired / client or redirect mismatch / bad
 * PKCE) — callers must not branch on the reason (avoid an oracle). The only
 * distinguished answers are about `resource` (INVALID_TARGET, ResourceNotNamed),
 * returned only AFTER every check above has passed (so they reveal nothing to
 * someone without the code + verifier) and BEFORE the code is burned, so the
 * client can retry with another `resource`.
 */
export async function consumeAuthCode(
  code: string,
  opts: { clientId: string; redirectUri: string; codeVerifier: string; resource?: string | null }
): Promise<ConsumedCode | typeof INVALID_TARGET | ResourceNotNamed | null> {
  const db = adminDb();
  const { data } = await db
    .from(DATABASE_TABLES.OAUTH_AUTH_CODES)
    .select('*')
    .eq('code_hash', sha256(code))
    .maybeSingle();

  if (!data || data.consumed_at) {
    return null;
  }
  if (new Date(data.expires_at).getTime() < Date.now()) {
    return null;
  }
  if (data.client_id !== opts.clientId || data.redirect_uri !== opts.redirectUri) {
    return null;
  }

  // PKCE verification.
  if (data.code_challenge_method === 'S256') {
    const computed = createHash('sha256').update(opts.codeVerifier).digest('base64url');
    if (computed !== data.code_challenge) {
      return null;
    }
  } else if (opts.codeVerifier !== data.code_challenge) {
    return null;
  }

  const resources = boundResources(data);
  const picked = pickResource(resources, opts.resource);
  if (picked === INVALID_TARGET || 'nameOneOf' in picked) {
    return picked;
  }

  // Single-use: conditional update guards against a concurrent second redeem.
  const { data: claimed } = await db
    .from(DATABASE_TABLES.OAUTH_AUTH_CODES)
    .update({ consumed_at: new Date().toISOString() })
    .eq('id', data.id)
    .is('consumed_at', null)
    .select('id')
    .maybeSingle();
  if (!claimed) {
    return null; // lost the race — already consumed
  }

  return {
    actorId: data.actor_id,
    userId: data.user_id,
    scopes: (data.scopes ?? []) as string[],
    nonce: data.nonce ?? null,
    resource: picked.resource,
    resources,
    deviceName: data.device_name ?? null,
  };
}

// ── Token issuance ──────────────────────────────────────────────────────────

export interface TokenResponse {
  access_token: string;
  id_token: string;
  refresh_token?: string;
  token_type: 'Bearer';
  expires_in: number;
  scope: string;
}

export async function issueTokens(params: {
  client: OAuthClient;
  actorId: string;
  userId: string;
  scopes: string[];
  nonce?: string | null;
  withRefresh?: boolean;
  /**
   * RFC 8707 resource the access token is FOR. It becomes the token's `aud`,
   * so only that resource server accepts it; without one, `aud` stays the
   * client_id (the original "Login with OrangeCat" shape).
   */
  resource?: string | null;
  /** Everything the sign-in covers, when that is more than `resource`. */
  resources?: string[];
  /**
   * Set when a code is redeemed (null: the app sent no name). A public client
   * then gets a sign-in of its own, listed and ended in Settings.
   */
  deviceName?: string | null;
  /** Set at renewal: the sign-in and the turn this call holds (takeTurn). */
  renewal?: { signInId: string; turn: number };
}): Promise<TokenResponse> {
  const { privateKey, kid } = await getSigningKey();
  const resource = params.resource ?? null;
  const resources = params.resources?.length ? params.resources : resource ? [resource] : [];
  const scope = accessScopes(params.scopes, resources, resource).join(' ');
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: OAUTH_SIGNING_ALG, kid };

  // Access token: carries scope + uid so resolveRequestAuth needs no DB lookup.
  // `client_id` (RFC 9068) names the app even when `aud` names a resource.
  const accessToken = await new SignJWT({
    scope,
    uid: params.userId,
    client_id: params.client.client_id,
  })
    .setProtectedHeader(header)
    .setIssuer(OAUTH_ISSUER)
    .setSubject(params.actorId) // sub = actor_id
    .setAudience(resource ?? params.client.client_id)
    .setIssuedAt(now)
    .setJti(randomToken(16))
    .setExpirationTime(now + OAUTH_TTL.accessToken)
    .sign(privateKey);

  // ID token: OIDC identity claims (+ profile/email when scoped).
  const idClaims = await profileClaims(params.userId, params.scopes, params.client.client_id);
  const idToken = await new SignJWT({
    ...idClaims,
    uid: params.userId,
    ...(params.nonce ? { nonce: params.nonce } : {}),
  })
    .setProtectedHeader(header)
    .setIssuer(OAUTH_ISSUER)
    .setSubject(params.actorId)
    .setAudience(params.client.client_id)
    .setIssuedAt(now)
    .setJti(randomToken(16))
    .setExpirationTime(now + OAUTH_TTL.accessToken)
    .sign(privateKey);

  let refresh_token: string | undefined;
  if (params.withRefresh !== false) {
    let place = params.renewal;
    if (!place && params.deviceName !== undefined && !params.client.is_confidential) {
      const signInId = await createSignIn({
        userId: params.userId,
        actorId: params.actorId,
        clientId: params.client.client_id,
        deviceName: params.deviceName,
        scopes: params.scopes,
        resources,
      });
      place = { signInId, turn: 0 };
    }
    refresh_token = randomToken(32);
    const lifetime = refreshTokenSeconds(params.client) * 1000;
    const { error } = await adminDb()
      .from(DATABASE_TABLES.OAUTH_REFRESH_TOKENS)
      .insert({
        token_hash: sha256(refresh_token),
        client_id: params.client.client_id,
        actor_id: params.actorId,
        user_id: params.userId,
        scopes: params.scopes,
        ...resourceColumns(resources),
        ...(place ? { sign_in_id: place.signInId, turn: place.turn } : {}),
        expires_at: new Date(Date.now() + lifetime).toISOString(),
      });
    if (error) {
      logger.warn('Failed to persist refresh token', { error: error.message }, 'OAuth');
      refresh_token = undefined; // degrade to no refresh rather than hand out an unusable one
      if (place && !params.renewal) {
        // Nobody holds a token for the sign-in just recorded; do not list it.
        await endSignIns({ id: place.signInId });
      }
    }
  }

  return {
    access_token: accessToken,
    id_token: idToken,
    refresh_token,
    token_type: 'Bearer',
    expires_in: OAUTH_TTL.accessToken,
    scope,
  };
}

/**
 * Redeem a refresh token for a fresh access token, bound to the same resource.
 * A mismatched `resource` answers INVALID_TARGET before anything changes, so
 * the client keeps a working token.
 *
 * PUBLIC clients (self-registered AI apps, programs on a computer; no secret)
 * get the token ROTATED: the presented one is revoked and a new one issued. A
 * leaked public-client token is a bearer credential, and rotation is what
 * detects its reuse (RFC 9700 §4.14.2). Which token of a sign-in may still be
 * renewed, and which one ends it, is decided in src/services/auth/signIns.ts.
 * Tokens from before sign-ins were recorded have none and follow the older
 * rule at the end of this function: once replaced, refused.
 *
 * CONFIDENTIAL clients (Loki, Solon, Heidi, Skif, Substrata) keep the SAME
 * token, with its expiry slid forward. Their token is already bound to the
 * client secret authenticated on every refresh, which is the alternative RFC
 * 9700 names to rotation. Rotating them anyway broke sign-in: an Auth.js app
 * refreshes inside a page render, where it cannot write the session cookie,
 * so the rotated token was thrown away and the next refresh presented a
 * revoked one — `invalid_grant`, which every app correctly reads as "access
 * taken back", signing the person out about an hour after they signed in.
 * Measured on Heidi 2026-09-30: every refresh's successor was never used, and
 * each was followed by a fresh sign-in. Two tabs refreshing at once failed the
 * same way. Revocation is unaffected: Disconnect and "Sign out everywhere" set
 * `revoked_at`, and a revoked token is refused here either way.
 */
export async function rotateRefreshToken(
  refreshToken: string,
  client: OAuthClient,
  opts: { resource?: string | null } = {}
): Promise<TokenResponse | typeof INVALID_TARGET | ResourceNotNamed | null> {
  const db = adminDb();
  const { data } = await db
    .from(DATABASE_TABLES.OAUTH_REFRESH_TOKENS)
    .select('*')
    .eq('token_hash', sha256(refreshToken))
    .maybeSingle();

  if (!data || data.client_id !== client.client_id) {
    return null;
  }
  if (new Date(data.expires_at).getTime() < Date.now()) {
    return null;
  }
  // The sign-in's own rules come first: a copied token must end it whatever
  // else the request says.
  const signInTurn = data.sign_in_id ? await renewalTurn(data) : null;
  if (data.sign_in_id ? signInTurn === null : data.revoked_at) {
    return null;
  }
  const resources = boundResources(data);
  const picked = pickResource(resources, opts.resource);
  if (picked === INVALID_TARGET || 'nameOneOf' in picked) {
    return picked;
  }

  const now = new Date();
  const grant = {
    client,
    actorId: data.actor_id,
    userId: data.user_id,
    scopes: (data.scopes ?? []) as string[],
    resource: picked.resource,
    resources,
  };

  if (signInTurn !== null) {
    const turn = await takeTurn(data, signInTurn);
    return turn === null
      ? null
      : issueTokens({ ...grant, renewal: { signInId: data.sign_in_id, turn } });
  }

  if (client.is_confidential) {
    // Slide the expiry: a person who keeps using the app stays signed in; one
    // who stops for OAUTH_TTL.refreshToken signs in again. Conditional on
    // still being live, so a revocation racing this refresh wins.
    const { data: kept } = await db
      .from(DATABASE_TABLES.OAUTH_REFRESH_TOKENS)
      .update({
        last_used_at: now.toISOString(),
        expires_at: new Date(now.getTime() + refreshTokenSeconds(client) * 1000).toISOString(),
      })
      .eq('id', data.id)
      .is('revoked_at', null)
      .select('id')
      .maybeSingle();
    if (!kept) {
      return null;
    }
    const tokens = await issueTokens({ ...grant, withRefresh: false });
    // Echoed, not omitted: a client that finds no refresh_token in the
    // response may treat its link as broken (Loki does).
    return { ...tokens, refresh_token: refreshToken };
  }

  // Revoke (rotate) — conditional to avoid double-rotation races.
  const { data: revoked } = await db
    .from(DATABASE_TABLES.OAUTH_REFRESH_TOKENS)
    .update({ revoked_at: now.toISOString(), last_used_at: now.toISOString() })
    .eq('id', data.id)
    .is('revoked_at', null)
    .select('id')
    .maybeSingle();
  if (!revoked) {
    return null;
  }

  return issueTokens({ ...grant, withRefresh: true });
}
