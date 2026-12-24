import { beforeEach, describe, expect, it, vi } from 'vitest';

// Built, not written out: a 32-character hex literal reads as a credential to the secret scanner.
const KEY = 'a1'.repeat(16);
let row: Record<string, unknown> | null = null;
let queried = 0;

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    const chain = {
      from: () => chain,
      select: () => chain,
      eq: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => {
        queried++;
        return { data: row, error: null };
      },
    };
    return chain;
  },
}));
vi.mock('@/lib/supabase/server', () => ({ createServerClient: async () => ({}) }));

const draft = (over: Record<string, unknown> = {}) => ({
  id: 'e1',
  title: 'A draft',
  description: 'Summary',
  visibility: 'private',
  event_timestamp: '2026-12-15T10:00:00Z',
  is_deleted: false,
  actor_id: 'author-1',
  actor_data: { id: 'author-1', display_name: 'Cato' },
  metadata: {
    is_article: true,
    article: { slug: 'a-draft', body: 'Body', reading_time: 1, invite_key: KEY },
  },
  ...over,
});

describe('opening a draft by its invite link', () => {
  beforeEach(() => {
    row = draft();
    queried = 0;
  });

  it('opens with the right key, and the key is not in what is returned', async () => {
    const { getInvitedArticle } = await import('@/services/articles/invite-server');
    const article = await getInvitedArticle('a-draft', KEY);
    expect(article?.title).toBe('A draft');
    expect(JSON.stringify(article)).not.toContain(KEY);
  });

  it('refuses a wrong key', async () => {
    const { getInvitedArticle } = await import('@/services/articles/invite-server');
    expect(await getInvitedArticle('a-draft', KEY.replace('a', 'b'))).toBeNull();
  });

  it('does not read anything for a value that cannot be a key', async () => {
    const { getInvitedArticle } = await import('@/services/articles/invite-server');
    for (const bad of [undefined, '', 'abc', [KEY]]) {
      expect(await getInvitedArticle('a-draft', bad)).toBeNull();
    }
    expect(queried).toBe(0);
  });

  it('refuses a draft whose link was turned off', async () => {
    row = draft({ metadata: { is_article: true, article: { slug: 'a-draft', body: 'Body' } } });
    const { getInvitedArticle } = await import('@/services/articles/invite-server');
    expect(await getInvitedArticle('a-draft', KEY)).toBeNull();
  });

  it('never serves a followers-only or released article this way', async () => {
    const { getInvitedArticle } = await import('@/services/articles/invite-server');
    for (const visibility of ['followers', 'public']) {
      row = draft({ visibility });
      expect(await getInvitedArticle('a-draft', KEY)).toBeNull();
    }
  });
});
