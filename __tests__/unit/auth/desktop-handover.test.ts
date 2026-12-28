/**
 * The code the browser hands Catbot's desktop app: only the app that asked
 * can use it, only for two minutes, and nobody can make or change one.
 */
import { describe, expect, it } from 'vitest';
import {
  DESKTOP_CODE_SECONDS,
  challengeOf,
  desktopKey,
  makeDesktopCode,
  readDesktopCode,
  validChallenge,
} from '@/services/auth/desktop-handover';

const key = desktopKey({ SUPABASE_SERVICE_ROLE_KEY: 'a-secret-of-the-server' }) as Buffer;
const verifier = 'v1_'.repeat(15).slice(0, 43);
const challenge = challengeOf(verifier);
const USER = '0b8f3c1e-5a52-4d0b-9a57-3c1f2a7e9d10';
const NOW = 1_800_000_000_000;

describe('the code for the desktop app', () => {
  it('names the person to the app that asked', () => {
    const code = makeDesktopCode({ userId: USER, challenge }, key, NOW);
    expect(readDesktopCode(code, verifier, key, NOW + 5_000)).toEqual({ userId: USER });
  });

  it('is worth nothing to somebody without the secret of the app that asked', () => {
    const code = makeDesktopCode({ userId: USER, challenge }, key, NOW);
    expect(readDesktopCode(code, 'w'.repeat(43), key, NOW)).toBeNull();
    expect(readDesktopCode(code, undefined, key, NOW)).toBeNull();
    expect(readDesktopCode(code, 'short', key, NOW)).toBeNull();
  });

  it('is good for two minutes', () => {
    const code = makeDesktopCode({ userId: USER, challenge }, key, NOW);
    expect(readDesktopCode(code, verifier, key, NOW + DESKTOP_CODE_SECONDS * 1000)).not.toBeNull();
    expect(
      readDesktopCode(code, verifier, key, NOW + (DESKTOP_CODE_SECONDS + 2) * 1000)
    ).toBeNull();
  });

  it('cannot be changed: another person, a later hour', () => {
    const code = makeDesktopCode({ userId: USER, challenge }, key, NOW);
    const [, mark] = code.split('.');
    const other = Buffer.from(
      JSON.stringify({ u: 'somebody-else', c: challenge, e: NOW / 1000 + 9999 })
    ).toString('base64url');
    expect(readDesktopCode(`${other}.${mark}`, verifier, key, NOW)).toBeNull();
  });

  it('cannot be made with another key, and nothing odd is read as one', () => {
    const theirs = desktopKey({ SUPABASE_SERVICE_ROLE_KEY: 'another-secret' }) as Buffer;
    const forged = makeDesktopCode({ userId: USER, challenge }, theirs, NOW);
    expect(readDesktopCode(forged, verifier, key, NOW)).toBeNull();
    for (const odd of ['', 'a', 'a.b.c', '.', 'x'.repeat(700), null, 12]) {
      expect(readDesktopCode(odd, verifier, key, NOW)).toBeNull();
    }
  });

  it('is signed with a key of its own, never the server secret itself', () => {
    expect(key.toString('utf8')).not.toContain('a-secret-of-the-server');
    expect(key).toHaveLength(32);
    expect(desktopKey({})).toBeNull();
    // Any of the three names the deployment may use.
    expect(desktopKey({ SUPABASE_SECRET_KEY: 'a-secret-of-the-server' })?.equals(key)).toBe(true);
  });

  it('takes a challenge only in the shape of a SHA-256', () => {
    expect(validChallenge(challenge)).toBe(true);
    expect(validChallenge('short')).toBe(false);
    expect(validChallenge(`${challenge}x`)).toBe(false);
    expect(validChallenge('a b'.repeat(15))).toBe(false);
    expect(validChallenge(undefined)).toBe(false);
  });
});
