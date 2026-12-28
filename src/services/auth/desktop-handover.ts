/**
 * Signing in to Catbot's desktop app through the person's own browser.
 *
 * The app is a window on this site, and some ways in do not work inside such
 * a window: Google refuses a sign-in page that is embedded in an app, and a
 * passkey lives in the browser's own store. So the app sends the person to
 * the browser they already use, where they are signed in or can sign in any
 * way, and the browser hands the app a code.
 *
 * The hand-over is the one every desktop app uses (RFC 8252 with PKCE):
 *   1. the app makes a secret (the verifier) and shows the browser only its
 *      SHA-256 (the challenge);
 *   2. the signed-in person says yes, and the browser opens
 *      `catbot://signin?code=…`: a code that names them and the challenge,
 *      signed by this server and good for two minutes;
 *   3. the app sends the code back together with the verifier. Only the app
 *      that asked has it, so a code that another program on the computer
 *      catches is worth nothing.
 *
 * Nothing is stored. The code is its own record, and it expires.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const DESKTOP_CODE_SECONDS = 120;

/** A SHA-256 in base64url: 43 characters. A verifier is 43 to 128 of the same letters. */
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER = /^[A-Za-z0-9_-]{43,128}$/;

export function validChallenge(value: unknown): value is string {
  return typeof value === 'string' && CHALLENGE.test(value);
}

export function challengeOf(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

/**
 * The key the codes are signed with: made from the server's own secret, for
 * this one purpose, so no new secret has to be kept. Null where the server
 * has none (a build, a preview without it): then there is no hand-over.
 */
export function desktopKey(env: Record<string, string | undefined> = process.env): Buffer | null {
  const secret =
    env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_KEY;
  return secret ? createHmac('sha256', secret).update('catbot-desktop-signin:v1').digest() : null;
}

const sign = (body: string, key: Buffer) =>
  createHmac('sha256', key).update(body).digest('base64url');

/** The code the browser hands the app: who, for which app that asked, until when. */
export function makeDesktopCode(
  grant: { userId: string; challenge: string },
  key: Buffer,
  now: number = Date.now()
): string {
  const body = Buffer.from(
    JSON.stringify({
      u: grant.userId,
      c: grant.challenge,
      e: Math.floor(now / 1000) + DESKTOP_CODE_SECONDS,
    })
  ).toString('base64url');
  return `${body}.${sign(body, key)}`;
}

/**
 * Who a code is for, or null: not ours, changed, too old, or brought by
 * somebody who does not hold the secret of the app that asked.
 */
export function readDesktopCode(
  code: unknown,
  verifier: unknown,
  key: Buffer,
  now: number = Date.now()
): { userId: string } | null {
  if (typeof code !== 'string' || code.length > 600) {
    return null;
  }
  if (typeof verifier !== 'string' || !VERIFIER.test(verifier)) {
    return null;
  }
  const [body, mark, more] = code.split('.');
  if (!body || !mark || more !== undefined) {
    return null;
  }
  const given = Buffer.from(mark);
  const ours = Buffer.from(sign(body, key));
  if (given.length !== ours.length || !timingSafeEqual(given, ours)) {
    return null;
  }
  let said: { u?: unknown; c?: unknown; e?: unknown };
  try {
    said = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof said.u !== 'string' || typeof said.c !== 'string' || typeof said.e !== 'number') {
    return null;
  }
  if (said.e * 1000 < now) {
    return null;
  }
  const asked = Buffer.from(said.c);
  const brought = Buffer.from(challengeOf(verifier));
  if (asked.length !== brought.length || !timingSafeEqual(asked, brought)) {
    return null;
  }
  return { userId: said.u };
}
