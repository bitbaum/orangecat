/**
 * A connection by signing in at the server: the two ends of it.
 *
 *   beginSignIn   the person asked for a connection and the server wants a
 *                 sign-in: find out how, introduce ourselves, and hand back
 *                 the address to send the person to.
 *   finishSignIn  the server sent them back with a code: turn it into
 *                 tokens, ask for the tools, keep the connection.
 *
 * What has to survive the trip to the server and back (the verifier, the
 * client we registered as, the name the person gave) travels in a sealed
 * cookie of the person's own browser, ten minutes long. Nothing is stored
 * for a sign-in that is never finished. The cookie names the person: one
 * started by somebody else is not finished by this one.
 */

import { randomBytes, timingSafeEqual } from 'crypto';
import { API_ROUTES } from '@/config/api-routes';
import { decryptWebhookSecret, encryptWebhookSecret } from '@/lib/crypto/webhookSecretCipher';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { pinnedFetch } from './pinned-fetch';
import {
  authorizeUrl,
  discoverSignIn,
  exchangeCode,
  newPkce,
  registerClient,
  type SignInClient,
} from './sign-in';
import { addConnection } from './store';

export const SIGN_IN_COOKIE = 'oc_connection_sign_in';
/** The cookie goes to the one address that reads it, the way back, and nowhere else. */
export const SIGN_IN_COOKIE_PATH = API_ROUTES.CONNECTIONS.SIGN_IN_CALLBACK;
export const SIGN_IN_SECONDS = 600;
const COOKIE_MAX = 3500;

interface Pending {
  userId: string;
  name: string;
  url: string;
  state: string;
  verifier: string;
  client: SignInClient;
  tokenEndpoint: string;
  resource: string;
  /** The bot whose page the person came from, to send them back there. */
  from: string | null;
  until: number;
}

export interface Begun {
  /** Where to send the person. */
  url: string;
  /** The server they will sign in at, for the button. */
  host: string;
  /** For the sealed cookie. */
  pending: string;
}

/** Null when the server does not offer a sign-in we can follow. */
export async function beginSignIn(
  userId: string,
  input: { name: string; url: string; from?: string | null },
  fetcher: typeof fetch = pinnedFetch,
  now: number = Date.now()
): Promise<Begun | null> {
  const plan = await discoverSignIn(input.url, fetcher);
  const client = plan ? await registerClient(plan, fetcher) : null;
  if (!plan || !client) {
    return null;
  }
  const { verifier, challenge } = newPkce();
  const pending: Pending = {
    userId,
    name: input.name,
    url: input.url,
    state: randomBytes(24).toString('base64url'),
    verifier,
    client,
    tokenEndpoint: plan.tokenEndpoint,
    resource: plan.resource,
    from: input.from ?? null,
    until: now + SIGN_IN_SECONDS * 1000,
  };
  const sealed = encryptWebhookSecret(JSON.stringify(pending)).toString('base64url');
  // A browser keeps about 4,000 characters in one cookie.
  if (sealed.length > COOKIE_MAX) {
    return null;
  }
  return {
    url: authorizeUrl(plan, client, pending.state, challenge),
    host: new URL(plan.authorizationEndpoint).host,
    pending: sealed,
  };
}

export type Finished =
  | { outcome: 'connected'; from: string | null }
  | { outcome: 'denied' | 'failed'; from: string | null; error?: string };

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function readPending(sealed: string | undefined): Pending | null {
  if (!sealed) {
    return null;
  }
  try {
    const pending = JSON.parse(
      decryptWebhookSecret(Buffer.from(sealed, 'base64url'))
    ) as Partial<Pending>;
    return typeof pending.userId === 'string' && typeof pending.state === 'string'
      ? (pending as Pending)
      : null;
  } catch {
    return null;
  }
}

export async function finishSignIn(
  admin: AnySupabaseClient,
  userId: string,
  sealed: string | undefined,
  back: { state: string | null; code: string | null; error: string | null },
  fetcher: typeof fetch = pinnedFetch,
  now: number = Date.now()
): Promise<Finished> {
  const pending = readPending(sealed);
  const from = pending?.userId === userId ? pending.from : null;
  if (
    !pending ||
    pending.userId !== userId ||
    pending.until < now ||
    !back.state ||
    !same(pending.state, back.state)
  ) {
    return { outcome: 'failed', from };
  }
  if (back.error || !back.code) {
    return { outcome: 'denied', from };
  }
  const tokens = await exchangeCode(pending, pending.client, back.code, pending.verifier, fetcher);
  if (!tokens) {
    return { outcome: 'failed', from };
  }
  const added = await addConnection(admin, userId, {
    name: pending.name,
    url: pending.url,
    signedIn: {
      tokens,
      client: pending.client,
      tokenEndpoint: pending.tokenEndpoint,
      resource: pending.resource,
    },
  });
  return added.ok
    ? { outcome: 'connected', from }
    : { outcome: 'failed', from, error: added.error };
}
