/**
 * GET a JSON answer from an address somebody else chose.
 *
 * A Lightning address, the callback its provider names, a verify link stored
 * with a payment and a Nostr name all end in a request this server makes to a
 * host it did not pick. They go through here: https on its own port, never a
 * private or reserved address (the socket's own lookup is the check, see
 * pinned-get.ts), a time limit, and an answer larger than a provider's JSON
 * ever is refused. A redirect is followed a few times at most, and each hop is
 * checked the same way: an address on a person's own domain often forwards to
 * their provider.
 *
 * Never throws for a bad address or a failed request: it answers `ok: false`
 * with status 0, so a caller that only asks "did it work" cannot forget the
 * refusal.
 */

import { APP_NAME } from '@/config/brand';
import { pinnedGetBytes } from './pinned-get';

const DEFAULT_TIMEOUT_MS = 8_000;
/** LNURL metadata and invoices are a few kilobytes. */
const MAX_BYTES = 256 * 1024;

export interface PublicJson {
  ok: boolean;
  /** 0 when no answer was read: refused address, network error, timeout. */
  status: number;
  /** The parsed body, or null when it was not JSON. */
  body: unknown;
}

const NO_ANSWER: PublicJson = { ok: false, status: 0, body: null };

export async function getPublicJson(
  rawUrl: string,
  opts: { timeoutMs?: number; maxRedirects?: number } = {}
): Promise<PublicJson> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return NO_ANSWER;
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    return NO_ANSWER;
  }
  try {
    const answer = await pinnedGetBytes(url.toString(), {
      timeoutMs: opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      maxBytes: MAX_BYTES,
      maxRedirects: opts.maxRedirects ?? 3,
      accept: 'application/json',
      userAgent: APP_NAME,
    });
    let body: unknown = null;
    try {
      body = JSON.parse(answer.body.toString('utf8'));
    } catch {
      body = null;
    }
    return { ok: answer.status >= 200 && answer.status < 300, status: answer.status, body };
  } catch {
    return NO_ANSWER;
  }
}
