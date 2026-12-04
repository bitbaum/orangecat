/**
 * QA, 2026-12-04: revoking a claim, or deleting the account that claimed it,
 * left /profiles/<handle> a live public page ("Set up by @… Not on OrangeCat
 * yet"). Revoking the pending claim removes the placeholder and frees the
 * handle; a placeholder whose claim is not pending is no page at all.
 */
import { vi } from 'vitest';

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];

function query(table: string) {
  let rows = [...(tables[table] ?? [])];
  let patch: Row | null = null;
  const q: Record<string, unknown> = {};
  q.select = () => q;
  q.eq = (col: string, val: unknown) => {
    rows = rows.filter(r => r[col] === val);
    return q;
  };
  q.ilike = (col: string, val: string) => {
    rows = rows.filter(r => String(r[col]).toLowerCase() === val.toLowerCase());
    return q;
  };
  q.update = (p: Row) => {
    patch = p;
    return q;
  };
  q.maybeSingle = async () => ({ data: rows[0] ?? null, error: null });
  q.then = (resolve: (v: unknown) => void) => {
    if (patch) {
      for (const r of rows) {
        Object.assign(r, patch);
      }
      return resolve({ error: null });
    }
    return resolve({ data: rows, error: null });
  };
  return q;
}
const client = { from: query };

vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => client }));
vi.mock('@/lib/supabase/untyped', () => ({
  looseClient: (c: unknown) => c,
  fromTable: (_c: unknown, table: string) => query(table),
  // decline_placeholder_actor: the placeholder goes, the claim says declined.
  callRpc: async (_c: unknown, name: string, args: Record<string, unknown>) => {
    rpcCalls.push({ name, args });
    const claim = tables.profile_claims.find(c => c.id === args.p_claim_id)!;
    tables.actors = tables.actors.filter(a => a.id !== claim.actor_id);
    Object.assign(claim, { status: 'declined', declined_at: 'now', actor_id: null });
    return { error: null };
  },
}));

import { revokeProfileClaim } from '@/domain/profileClaims/creator';
import { getUnclaimedOwnerBySlug } from '@/domain/profileClaims/unclaimed';

beforeEach(() => {
  rpcCalls.length = 0;
  tables.profiles = [{ id: 'steward', username: 'steward' }];
  tables.actors = [
    {
      id: 'ph',
      actor_type: 'unclaimed',
      display_name: 'QA person',
      slug: 'qa-andrew-jd-test2',
      claim_id: 'c1',
    },
  ];
  tables.profile_claims = [
    { id: 'c1', created_by: 'steward', status: 'pending', actor_id: 'ph', token: 't1' },
  ];
});

describe('revoking the pending claim', () => {
  it('removes the placeholder: the public page 404s and the handle is free', async () => {
    expect(await getUnclaimedOwnerBySlug(client as never, 'qa-andrew-jd-test2')).not.toBeNull();

    const result = await revokeProfileClaim('c1', 'steward');

    expect(result.ok).toBe(true);
    expect(rpcCalls).toEqual([{ name: 'decline_placeholder_actor', args: { p_claim_id: 'c1' } }]);
    expect(tables.actors).toHaveLength(0);
    expect(tables.profile_claims[0]).toMatchObject({ status: 'revoked', declined_at: null });
    expect(await getUnclaimedOwnerBySlug(client as never, 'qa-andrew-jd-test2')).toBeNull();
  });

  it('is the creator’s alone, and only while pending', async () => {
    expect((await revokeProfileClaim('c1', 'someone-else')).ok).toBe(false);
    tables.profile_claims[0].status = 'claimed';
    expect((await revokeProfileClaim('c1', 'steward')).ok).toBe(false);
    expect(rpcCalls).toHaveLength(0);
    expect(tables.actors).toHaveLength(1);
  });
});

describe('a placeholder is a page only while its claim is pending', () => {
  it.each([['revoked'], ['declined'], ['claimed']])(
    'a leftover whose claim is %s is no page',
    async status => {
      tables.profile_claims[0].status = status;
      expect(await getUnclaimedOwnerBySlug(client as never, 'qa-andrew-jd-test2')).toBeNull();
    }
  );

  it('a leftover whose claim row is gone (its claimer was deleted) is no page', async () => {
    tables.profile_claims = [];
    expect(await getUnclaimedOwnerBySlug(client as never, 'qa-andrew-jd-test2')).toBeNull();
  });
});
