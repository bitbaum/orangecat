import { describe, expect, it, vi } from 'vitest';
import {
  getGroupAiPoolStatus,
  resolveSharedGroupKeysForUser,
  upsertGroupAiPool,
} from '@/domain/groups/ai-pool.server';
import type { AnySupabaseClient } from '@/lib/supabase/types';

vi.mock('@/services/ai/api-key-service', () => ({
  createApiKeyService: () => ({
    listDecryptedKeysOrdered: vi.fn(async (uid: string) =>
      uid === 'sponsor-1'
        ? [{ provider: 'openrouter', key: 'sk-or-secret-test', sortOrder: 0 }]
        : []
    ),
  }),
}));

vi.mock('@/domain/groups/helpers.server', () => ({
  checkGroupAdmin: vi.fn(async (_sb: unknown, _gid: string, uid: string) =>
    uid === 'sponsor-1' ? 'founder' : null
  ),
}));

function makeChain(result: unknown) {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  for (const m of ['select', 'insert', 'update', 'upsert', 'delete', 'eq', 'in', 'limit']) {
    chain[m] = vi.fn(self);
  }
  chain.maybeSingle = vi.fn(async () => result);
  chain.single = vi.fn(async () => result);
  chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return chain;
}

describe('group shared AI pool', () => {
  it('never exposes raw API keys in status responses', async () => {
    const admin = {
      from: vi.fn((table: string) => {
        if (table === 'group_ai_pools') {
          return makeChain({
            data: { sponsor_user_id: 'sponsor-1', enabled: true, daily_limit_per_member: 25 },
            error: null,
          });
        }
        if (table === 'user_api_keys') {
          return makeChain({ data: [{ id: 'k-1' }], error: null });
        }
        if (table === 'group_ai_pool_usage') {
          return makeChain({ data: { requests_used: 4 }, error: null });
        }
        return makeChain({ data: { name: 'Ada', username: 'ada' }, error: null });
      }),
    } as unknown as AnySupabaseClient;

    const status = await getGroupAiPoolStatus(admin, 'grp-1', 'member-2');
    expect(status).toEqual({
      enabled: true,
      dailyLimitPerMember: 25,
      sponsorName: 'Ada',
      sponsorIsYou: false,
      sponsorHasKey: true,
      viewerHasOwnKey: true,
      usedToday: 4,
    });
    expect(JSON.stringify(status)).not.toContain('sk-or-secret');
  });

  it('refuses enabling a pool when the sponsor has no valid BYOK key', async () => {
    const sb = {
      from: vi.fn(() => makeChain({ data: [], error: null })),
    } as unknown as AnySupabaseClient;
    const res = await upsertGroupAiPool(sb, sb, 'grp-1', 'sponsor-1', {
      enabled: true,
      daily_limit_per_member: 30,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('invalid');
      expect(res.message).toMatch(/Settings → AI/);
    }
  });

  it('returns sponsor keys for a member under their daily cap and stops at the cap', async () => {
    const makeAdmin = (requestsUsed: number) =>
      ({
        from: vi.fn((table: string) => {
          if (table === 'group_members') {
            return makeChain({ data: [{ group_id: 'grp-1' }], error: null });
          }
          if (table === 'group_ai_pools') {
            return makeChain({
              data: [
                { group_id: 'grp-1', sponsor_user_id: 'sponsor-1', daily_limit_per_member: 10 },
              ],
              error: null,
            });
          }
          if (table === 'group_ai_pool_usage') {
            return makeChain({
              data: [{ group_id: 'grp-1', requests_used: requestsUsed }],
              error: null,
            });
          }
          return makeChain({ data: null, error: null });
        }),
      }) as unknown as AnySupabaseClient;

    const underCap = await resolveSharedGroupKeysForUser(makeAdmin(3), 'member-2');
    expect(underCap).toHaveLength(1);
    expect(underCap[0]).toMatchObject({ provider: 'openrouter', groupId: 'grp-1' });

    const atCap = await resolveSharedGroupKeysForUser(makeAdmin(10), 'member-2');
    expect(atCap).toEqual([]);
  });
});
