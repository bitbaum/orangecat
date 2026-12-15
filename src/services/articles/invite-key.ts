/**
 * A draft's invite key: the secret in the link an author sends to the people
 * they want to read a draft before it is released.
 *
 * It lives at `metadata.article.invite_key` on the article's own row, so it
 * is deleted with the draft and needs no table. It is never part of the
 * `Article` a page hands to the browser; only the author is shown it.
 */

/** 32 hex characters from the platform's random source: 128 bits. */
export function newInviteKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function isInviteKey(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
}

/** Compared in constant time, so the answer says nothing about how close a guess was. */
export function sameInviteKey(given: unknown, stored: unknown): boolean {
  if (!isInviteKey(given) || !isInviteKey(stored)) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < stored.length; i++) {
    diff |= given.charCodeAt(i) ^ stored.charCodeAt(i);
  }
  return diff === 0;
}

/** The query parameter the link carries. */
export const INVITE_PARAM = 'invite';

export function inviteUrl(origin: string, slug: string, key: string): string {
  return `${origin}/articles/${encodeURIComponent(slug)}?${INVITE_PARAM}=${key}`;
}
