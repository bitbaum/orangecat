/**
 * The Loki → OrangeCat direction of the signed rail.
 *
 * OrangeCat has always signed its calls to Loki (signed-post.ts,
 * `x-orangecat-signature`). Loki now calls OrangeCat too — a person's message
 * from their linked Telegram chat, to be put in their conversation with the
 * Cat — and signs it the same way: HMAC-SHA256 with the SAME shared
 * `ORANGECAT_WEBHOOK_SECRET`, over the raw body, as `x-loki-signature:
 * sha256=<hex>`. The signature is computed by signLokiRailBody, the one helper
 * the outbound direction uses as well.
 *
 * A signature alone can be replayed forever, so every body carries an
 * `issuedAt`, and anything older (or newer) than five minutes is refused —
 * the window Loki already applies to OrangeCat's actor-status reads.
 *
 * Order is the load-bearing part, as on Loki's side: the secret is checked
 * before anything (no secret = every request looks alike), the signature
 * before the body is parsed (it is over the bytes), the freshness after.
 */
import { timingSafeEqual } from 'crypto';
import type { z, ZodType } from 'zod';
import { lokiRailConfigured, signLokiRailBody } from './signed-post';

/** Loki refuses OrangeCat's requests older than this; OrangeCat refuses Loki's the same. */
export const LOKI_REQUEST_MAX_AGE_MS = 5 * 60 * 1000;

export const LOKI_SIGNATURE_HEADER = 'x-loki-signature';

/** Timing-safe check of `sha256=<hex>` (or a bare `<hex>`) over the raw body. */
export function verifyLokiSignature(raw: string, header: string | null, secret: string): boolean {
  if (!header) {
    return false;
  }
  const want = Buffer.from(signLokiRailBody(raw, secret).slice('sha256='.length), 'hex');
  const got = Buffer.from(header.startsWith('sha256=') ? header.slice(7) : header, 'hex');
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Issued within the window, in either direction (clock skew). */
export function isFreshIssuedAt(issuedAt: string, now: number = Date.now()): boolean {
  const t = Date.parse(issuedAt);
  return Number.isFinite(t) && Math.abs(now - t) <= LOKI_REQUEST_MAX_AGE_MS;
}

export type SignedLokiBody<T> =
  { ok: true; data: T } | { ok: false; status: 400 | 401 | 503; error: string };

/**
 * The whole front door of a Loki → OrangeCat receiver: configured, signed,
 * parsed, valid, fresh. The schema must have an `issuedAt` string.
 */
export function readSignedLokiBody<S extends ZodType<{ issuedAt: string }>>(
  raw: string,
  header: string | null,
  schema: S,
  opts: { secret?: string; now?: number } = {}
): SignedLokiBody<z.infer<S>> {
  const secret = opts.secret ?? process.env.ORANGECAT_WEBHOOK_SECRET;
  if (!lokiRailConfigured(secret)) {
    return { ok: false, status: 503, error: 'The Loki rail is not configured here.' };
  }
  if (!verifyLokiSignature(raw, header, secret as string)) {
    return { ok: false, status: 401, error: 'invalid signature' };
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, status: 400, error: 'invalid JSON' };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, status: 400, error: 'invalid body' };
  }
  const data = parsed.data as z.infer<S>;
  if (!isFreshIssuedAt(data.issuedAt, opts.now)) {
    return { ok: false, status: 401, error: 'request expired' };
  }
  return { ok: true, data };
}
