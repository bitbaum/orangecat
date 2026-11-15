import { describe, expect, it, vi } from 'vitest';

vi.mock('@/features/messaging/server/shared', () => ({
  createConvRecord: vi.fn(async () => 'new-conv'),
}));
vi.mock('@/features/messaging/server/write-message', () => ({ writeMessage: vi.fn() }));
vi.mock('@/services/mentions/cat-account', () => ({ ensureCatAccount: vi.fn() }));

import { catConversationWith } from '@/services/cat/cat-dm';

/** A tiny stand-in for the participants table: rows of [conversation, user]. */
function adminWith(rows: Array<[string, string]>) {
  const inserted: unknown[] = [];
  const table = () => {
    const filters: Record<string, unknown> = {};
    let inIds: string[] | null = null;
    const q = {
      select: () => q,
      eq: (col: string, v: unknown) => ((filters[col] = v), q),
      in: (_c: string, ids: string[]) => ((inIds = ids), q),
      insert: (r: unknown) => (inserted.push(r), Promise.resolve({ error: null })),
      delete: () => q,
      then: (res: (v: unknown) => void) =>
        res({
          data: rows
            .filter(
              ([c, u]) =>
                (!filters.user_id || u === filters.user_id) &&
                (!filters.conversation_id || c === filters.conversation_id) &&
                (!inIds || inIds.includes(c))
            )
            .map(([c, u]) => ({ conversation_id: c, user_id: u })),
        }),
    };
    return q;
  };
  return { admin: { from: table } as never, inserted };
}

describe('the conversation the Cat writes into', () => {
  it('is the existing one of just the person and the Cat, not a group with the Cat in it', async () => {
    const { admin, inserted } = adminWith([
      ['group', 'me'],
      ['group', 'cat'],
      ['group', 'ana'],
      ['direct', 'me'],
      ['direct', 'cat'],
    ]);
    expect(await catConversationWith(admin, 'cat', 'me')).toBe('direct');
    expect(inserted).toHaveLength(0);
  });

  it('is opened once when there is none yet', async () => {
    const { admin, inserted } = adminWith([
      ['group', 'me'],
      ['group', 'cat'],
      ['group', 'ana'],
    ]);
    expect(await catConversationWith(admin, 'cat', 'me')).toBe('new-conv');
    expect(inserted).toHaveLength(1);
  });
});
