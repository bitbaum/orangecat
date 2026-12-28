/**
 * Signing in at an MCP server instead of pasting an access token.
 *
 * Most hosted MCP servers hand out no token to paste: they ask the person to
 * sign in at the server and say yes there (OAuth 2.1 with PKCE, as the MCP
 * specification's authorization part describes). This file is that
 * conversation, step by step, and nothing else: it keeps no state and stores
 * nothing. Each step takes the `fetch` it should use, which outside tests is
 * the one that reaches public https servers only (pinned-fetch.ts).
 *
 *   1. discoverSignIn    the server says who signs people in for it
 *                        (RFC 9728), and that server says how (RFC 8414).
 *   2. registerClient    we introduce ourselves to it (RFC 7591). A server
 *                        that takes no such introduction cannot be signed in
 *                        at from here: there is no client it already knows.
 *   3. authorizeUrl      where the person is sent, with a PKCE challenge
 *                        (RFC 7636) and the server named as the audience
 *                        (RFC 8707).
 *   4. exchangeCode      the code they come back with becomes tokens.
 *   5. refreshAccess     a new access token when the old one has run out.
 *
 * Every address a server names is checked before it is used: a server cannot
 * point us at a private address or at plain http.
 */

import { createHash, randomBytes } from 'crypto';
import { API_ROUTES } from '@/config/api-routes';
import { SITE_URL, brand } from '@/config/brand';
import { addressProblem } from './pinned-fetch';

export interface SignInPlan {
  /** Where the person is sent to say yes. */
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint: string;
  /** What the server says a caller should ask for; empty when it names nothing. */
  scopes: string[];
  /** The MCP server itself: the audience of the tokens. */
  resource: string;
}

export interface SignInClient {
  clientId: string;
  clientSecret?: string;
}

export interface SignInTokens {
  accessToken: string;
  refreshToken?: string;
  /** Milliseconds since 1970; an hour from now when the server names no time. */
  expiresAt: number;
}

type Json = Record<string, unknown>;
const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const usable = (v: unknown): string | null => {
  const url = text(v);
  return url && addressProblem(url) === null ? url : null;
};

async function readJson(
  fetcher: typeof fetch,
  url: string,
  init?: RequestInit
): Promise<Json | null> {
  try {
    const res = await fetcher(url, {
      ...init,
      headers: { accept: 'application/json', ...(init?.headers as Record<string, string>) },
    });
    if (!res.ok) {
      return null;
    }
    const json = JSON.parse(await res.text()) as unknown;
    return json && typeof json === 'object' && !Array.isArray(json) ? (json as Json) : null;
  } catch {
    return null;
  }
}

/** `/.well-known/<name>` for an address, with the address's own path after it (RFC 8414 §3.1). */
function wellKnown(of: URL, name: string): string[] {
  const path = of.pathname.replace(/\/+$/, '');
  const root = `${of.origin}/.well-known/${name}`;
  return path ? [`${root}${path}`, root] : [root];
}

/** Where we send the person back to. */
export function signInCallbackUrl(): string {
  return new URL(API_ROUTES.CONNECTIONS.SIGN_IN_CALLBACK, SITE_URL).toString();
}

/**
 * How to sign in at this MCP server, or null when it does not say, or says
 * something we cannot follow.
 */
export async function discoverSignIn(
  mcpUrl: string,
  fetcher: typeof fetch
): Promise<SignInPlan | null> {
  if (addressProblem(mcpUrl)) {
    return null;
  }
  const server = new URL(mcpUrl);
  let issuer = server.origin;
  let scopes: string[] = [];
  for (const url of wellKnown(server, 'oauth-protected-resource')) {
    const about = await readJson(fetcher, url);
    const first = Array.isArray(about?.authorization_servers)
      ? usable(about.authorization_servers[0])
      : null;
    if (about && first) {
      issuer = first;
      scopes = Array.isArray(about.scopes_supported)
        ? about.scopes_supported.filter((s): s is string => typeof s === 'string').slice(0, 20)
        : [];
      break;
    }
  }
  const at = new URL(issuer);
  const places = [
    ...wellKnown(at, 'oauth-authorization-server'),
    ...wellKnown(at, 'openid-configuration'),
    `${issuer.replace(/\/+$/, '')}/.well-known/openid-configuration`,
  ];
  for (const url of [...new Set(places)]) {
    const meta = await readJson(fetcher, url);
    if (!meta) {
      continue;
    }
    const authorizationEndpoint = usable(meta.authorization_endpoint);
    const tokenEndpoint = usable(meta.token_endpoint);
    const registrationEndpoint = usable(meta.registration_endpoint);
    const methods = meta.code_challenge_methods_supported;
    // A server that lists its challenge methods and leaves S256 out cannot be
    // signed in at safely.
    if (Array.isArray(methods) && !methods.includes('S256')) {
      return null;
    }
    if (authorizationEndpoint && tokenEndpoint && registrationEndpoint) {
      return {
        authorizationEndpoint,
        tokenEndpoint,
        registrationEndpoint,
        scopes,
        resource: server.href,
      };
    }
    return null;
  }
  return null;
}

/** Introduce ourselves to the server that signs people in. Null when it refuses. */
export async function registerClient(
  plan: SignInPlan,
  fetcher: typeof fetch
): Promise<SignInClient | null> {
  const made = await readJson(fetcher, plan.registrationEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: brand.name,
      client_uri: SITE_URL,
      redirect_uris: [signInCallbackUrl()],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      ...(plan.scopes.length ? { scope: plan.scopes.join(' ') } : {}),
    }),
  });
  const clientId = text(made?.client_id);
  if (!clientId) {
    return null;
  }
  const clientSecret = text(made?.client_secret);
  return clientSecret ? { clientId, clientSecret } : { clientId };
}

/** A PKCE pair: the verifier stays with us, the challenge goes with the person. */
export function newPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(48).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

export function authorizeUrl(
  plan: SignInPlan,
  client: SignInClient,
  state: string,
  challenge: string
): string {
  const url = new URL(plan.authorizationEndpoint);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', client.clientId);
  url.searchParams.set('redirect_uri', signInCallbackUrl());
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('resource', plan.resource);
  if (plan.scopes.length) {
    url.searchParams.set('scope', plan.scopes.join(' '));
  }
  return url.toString();
}

/** The server's token answer as we keep it, or null for a refusal. Pure. */
export function readTokens(json: Json | null, now: number = Date.now()): SignInTokens | null {
  const accessToken = text(json?.access_token);
  const kind = text(json?.token_type);
  if (!accessToken || (kind && kind.toLowerCase() !== 'bearer')) {
    return null;
  }
  const seconds =
    typeof json?.expires_in === 'number' && json.expires_in > 0 ? json.expires_in : 3600;
  const refreshToken = text(json?.refresh_token);
  return {
    accessToken,
    ...(refreshToken ? { refreshToken } : {}),
    expiresAt: now + seconds * 1000,
  };
}

function tokenRequest(
  fetcher: typeof fetch,
  tokenEndpoint: string,
  client: SignInClient,
  fields: Record<string, string>
): Promise<Json | null> {
  if (addressProblem(tokenEndpoint)) {
    return Promise.resolve(null);
  }
  const body = new URLSearchParams({ ...fields, client_id: client.clientId });
  if (client.clientSecret) {
    body.set('client_secret', client.clientSecret);
  }
  return readJson(fetcher, tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
}

/** The code the person came back with, for tokens. */
export async function exchangeCode(
  at: { tokenEndpoint: string; resource: string },
  client: SignInClient,
  code: string,
  verifier: string,
  fetcher: typeof fetch
): Promise<SignInTokens | null> {
  return readTokens(
    await tokenRequest(fetcher, at.tokenEndpoint, client, {
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: signInCallbackUrl(),
      resource: at.resource,
    })
  );
}

/**
 * A new access token. A server may hand out a new refresh token with it and
 * end the old one, so the answer's own is kept when it has one.
 */
export async function refreshAccess(
  at: { tokenEndpoint: string; resource: string },
  client: SignInClient,
  refreshToken: string,
  fetcher: typeof fetch
): Promise<SignInTokens | null> {
  const tokens = readTokens(
    await tokenRequest(fetcher, at.tokenEndpoint, client, {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      resource: at.resource,
    })
  );
  return tokens ? { refreshToken, ...tokens } : null;
}
