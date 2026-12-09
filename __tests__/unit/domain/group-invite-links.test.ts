import { describe, expect, it, vi } from 'vitest';
import {
  acceptGroupInviteLink,
  createGroupInviteLink,
  getInviteLinkPreview,
} from '@/domain/groups/invite-links.server';
import type { AnySupabaseClient } from '@/lib/supabase/types';

function makeChain(result: unknown) {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  for (const m of ['select', 'insert', 'update', 'eq', 'maybeSingle', 'single']) {
    chain[m] = vi.fn(m === 'maybeSingle' || m === 'single' ? async () => result : self);
  }
  return chain;
}

describe('shareable group invite links', () => {
  it('mints a URL-safe token link under /groups/join/<token>', async () => {
    const insertChain = makeChain({
      data: { id: 'inv-1', token: 'abc', status: 'pending' },
      error: null,
    });
    const sb = { from: vi.fn(() => insertChain) } as unknown as AnySupabaseClient;

    const res = await createGroupInviteLink(sb, 'grp-1', 'user-1', {
      role: 'member',
      expires_in_days: 7,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.invite_path).toMatch(/^\/groups\/join\/[A-Za-z0-9_-]{32}$/);
    }
  });

  it('rejects malformed or short tokens without hitting the database', async () => {
    const from = vi.fn();
    const admin = { from } as unknown as AnySupabaseClient;

    expect(await getInviteLinkPreview(admin, 'short')).toBeNull();
    const res = await acceptGroupInviteLink(admin, 'short', 'user-2');
    expect(res).toEqual({ ok: false, code: 'not_found', message: 'Invitation link not found' });
    expect(from).not.toHaveBeenCalled();
  });

  it('rejects expired invite links without adding membership', async () => {
    const token = 'a'.repeat(32);
    const past = new Date(Date.now() - 86_400_000).toISOString();
    let calls = 0;
    const admin = {
      from: vi.fn((table: string) => {
        calls++;
        if (table === 'group_invitations' && calls === 1) {
          return makeChain({
            data: {
              id: 'inv-1',
              group_id: 'grp-1',
              role: 'member',
              status: 'pending',
              expires_at: past,
              invited_by: 'user-1',
            },
            error: null,
          });
        }
        if (table === 'groups') {
          return makeChain({ data: { slug: 'smith-family' }, error: null });
        }
        if (table === 'group_members') {
          return makeChain({ data: null, error: null });
        }
        return makeChain({ data: null, error: null });
      }),
    } as unknown as AnySupabaseClient;

    const res = await acceptGroupInviteLink(admin, token, 'user-2');
    expect(res.ok).toBe(false);
    if (!res.ok && 'code' in res) {
      expect(res.code).toBe('invalid');
      expect(res.message).toMatch(/expired/i);
    }
  });

  it('lets an already-joined member through without burning the link', async () => {
    const token = 'b'.repeat(32);
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const admin = {
      from: vi.fn((table: string) => {
        if (table === 'group_invitations') {
          return makeChain({
            data: {
              id: 'inv-2',
              group_id: 'grp-1',
              role: 'member',
              status: 'pending',
              expires_at: future,
              invited_by: 'user-1',
            },
            error: null,
          });
        }
        if (table === 'groups') {
          return makeChain({ data: { slug: 'smith-family' }, error: null });
        }
        return makeChain({ data: { id: 'mem-1' }, error: null });
      }),
    } as unknown as AnySupabaseClient;

    const res = await acceptGroupInviteLink(admin, token, 'user-2');
    expect(res).toEqual({
      ok: true,
      message: 'You are already a member',
      group_slug: 'smith-family',
    });
  });
});
