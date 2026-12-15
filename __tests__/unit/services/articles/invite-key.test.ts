import { describe, expect, it } from 'vitest';
import {
  inviteUrl,
  isInviteKey,
  newInviteKey,
  sameInviteKey,
} from '@/services/articles/invite-key';
import { buildArticleMetadata } from '@/services/articles/write-shared';

describe('a draft invite key', () => {
  it('is 32 hex characters and different every time', () => {
    const a = newInviteKey();
    const b = newInviteKey();
    expect(isInviteKey(a)).toBe(true);
    expect(a).not.toBe(b);
  });

  it('matches only itself', () => {
    const key = newInviteKey();
    const other = key.slice(0, 31) + (key[31] === '0' ? '1' : '0');
    expect(sameInviteKey(key, key)).toBe(true);
    expect(sameInviteKey(other, key)).toBe(false);
  });

  it('never matches when either side is missing or malformed', () => {
    const key = newInviteKey();
    for (const bad of [undefined, null, '', 'undefined', key.slice(1), key.toUpperCase(), [key]]) {
      expect(sameInviteKey(bad, key)).toBe(false);
      expect(sameInviteKey(key, bad)).toBe(false);
      expect(sameInviteKey(bad, bad)).toBe(false);
    }
  });

  it('goes in the address of the draft', () => {
    const key = newInviteKey();
    expect(inviteUrl('https://orangecat.ch', 'my-draft', key)).toBe(
      `https://orangecat.ch/articles/my-draft?invite=${key}`
    );
  });
});

describe('article metadata', () => {
  const base = { title: 'T', body: 'Body', excerpt: 'E', coverImage: undefined, slug: 's' };

  it('keeps the invite key an edit hands back, and has none otherwise', () => {
    const key = newInviteKey();
    const kept = buildArticleMetadata({ ...base, inviteKey: key }) as {
      article: { invite_key?: string };
    };
    expect(kept.article.invite_key).toBe(key);
    const none = buildArticleMetadata(base) as { article: Record<string, unknown> };
    expect('invite_key' in none.article).toBe(false);
  });
});
