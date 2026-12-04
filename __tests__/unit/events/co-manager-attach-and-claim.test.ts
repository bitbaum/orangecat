/**
 * QA on f973fc1e (2026-12-04), the JD flow:
 *  - adding "qa-andrew-jd-test" (no @) minted a SECOND placeholder and claim
 *    link instead of attaching the unclaimed profile that already had that
 *    address;
 *  - once claimed, the claimer did not see the event in /dashboard/events and
 *    its detail page answered "This page isn't here".
 * The handle is looked up first (with or without @), a placeholder is made
 * only when nobody has it, and a claimed co-manager runs the event through
 * their own actor.
 */
import { vi } from 'vitest';

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const claims: Array<{ name: string }> = [];
const groupMembers = new Set<string>();

function query(table: string) {
  let rows = [...(tables[table] ?? [])];
  let insert: Row | null = null;
  const q: Record<string, unknown> = {};
  q.select = () => q;
  q.order = () => q;
  q.limit = (n: number) => {
    rows = rows.slice(0, n);
    return q;
  };
  q.eq = (col: string, val: unknown) => {
    rows = rows.filter(r => r[col] === val);
    return q;
  };
  q.in = (col: string, vals: unknown[]) => {
    rows = rows.filter(r => vals.includes(r[col]));
    return q;
  };
  q.ilike = (col: string, pattern: string) => {
    const want = pattern.replace(/\\(.)/g, '$1').toLowerCase();
    rows = rows.filter(r => String(r[col] ?? '').toLowerCase() === want);
    return q;
  };
  q.insert = (row: Row) => {
    insert = { id: `m${(tables[table] ?? []).length + 1}`, ...row };
    tables[table] = [...(tables[table] ?? []), insert];
    return q;
  };
  q.then = (resolve: (v: unknown) => void) =>
    resolve(insert ? { data: insert, error: null } : { data: rows, error: null });
  return q;
}
const client = { from: query };

vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => client }));
vi.mock('@/lib/supabase/untyped', () => ({
  looseClient: (c: unknown) => c,
  fromTable: (_c: unknown, table: string) => query(table),
}));
vi.mock('@/services/actors', () => ({
  checkOwnership: async (entity: { actor_id: string | null }, userId: string) =>
    !!entity.actor_id && groupMembers.has(`${entity.actor_id}:${userId}`),
}));
vi.mock('@/domain/profileClaims/stewardship', () => ({
  getActorStewardUserId: async () => null,
}));
vi.mock('@/domain/profileClaims/service', () => ({
  createProfileClaim: async (input: { draft: { profile: { name: string } } }) => {
    claims.push({ name: input.draft.profile.name });
    const id = `actor-new-${claims.length}`;
    tables.actors.push({
      id,
      actor_type: 'unclaimed',
      user_id: null,
      display_name: input.draft.profile.name,
      slug: `new-${claims.length}`,
      claim_id: `claim-${claims.length}`,
    });
    return { ok: true, data: { actorId: id } };
  },
}));

import { addEventCoManager, looksLikeHandle } from '@/domain/events/co-managers';
import { canManageEvent, isEventOrganizer, listManagedEventIds } from '@/domain/events/managers';
import { managesEntity } from '@/components/public/manages-entity';

const EVENT = { id: 'ev1', user_id: 'organizer', actor_id: 'actor-organizer' };

beforeEach(() => {
  for (const k of Object.keys(tables)) {
    delete tables[k];
  }
  claims.length = 0;
  tables.profiles = [
    { id: 'maria', username: 'maria' },
    { id: 'andrew2', username: 'andrew.k2' },
  ];
  tables.actors = [
    { id: 'actor-organizer', actor_type: 'user', user_id: 'organizer' },
    { id: 'actor-maria', actor_type: 'user', user_id: 'maria' },
    { id: 'actor-andrew2', actor_type: 'user', user_id: 'andrew2' },
    {
      id: 'actor-jd-placeholder',
      actor_type: 'unclaimed',
      user_id: null,
      display_name: 'Andrew JD',
      slug: 'qa-andrew-jd-test',
      claim_id: 'claim-jd',
    },
  ];
  tables.event_managers = [];
  // Set up with a name, addressed by the handle the steward chose for it (QA,
  // 2026-12-04: "qa-andrew-jd-test2" minted a second claim and a second page).
  tables.actors.push({
    id: 'actor-jd2',
    actor_type: 'unclaimed',
    user_id: null,
    display_name: 'QA TEST person 2 (delete me)',
    slug: 'qa-test-person-2-delete-me',
    claim_id: 'claim-jd2',
  });
  tables.profile_claims = [
    {
      id: 'claim-jd2',
      token: 'token-jd2',
      status: 'pending',
      actor_id: 'actor-jd2',
      suggested_username: 'qa-andrew-jd-test2',
    },
  ];
});

const add = (input: { username?: string; personName?: string }) =>
  addEventCoManager({
    eventId: 'ev1',
    addedBy: 'organizer',
    organizerUserId: 'organizer',
    ...input,
  });

describe('adding a co-manager attaches who is already here', () => {
  it.each([
    ['no @, sent as a name (the editor)', { personName: 'qa-andrew-jd-test' }],
    ['with @, sent as a name', { personName: '@qa-andrew-jd-test' }],
    ['no @, sent as a username (API)', { username: 'qa-andrew-jd-test' }],
    ['with @, sent as a username', { username: '@QA-Andrew-JD-test' }],
  ])('the unclaimed profile, by its address: %s', async (_label, input) => {
    const result = await add(input);
    expect(result.ok).toBe(true);
    expect(claims).toHaveLength(0); // no second placeholder, no second link
    expect(tables.event_managers).toEqual([
      expect.objectContaining({ event_id: 'ev1', actor_id: 'actor-jd-placeholder' }),
    ]);
  });

  it.each([
    ['no @, as a name', { personName: 'qa-andrew-jd-test2' }],
    ['with @, as a name', { personName: '@qa-andrew-jd-test2' }],
    ['no @, as a username', { username: 'qa-andrew-jd-test2' }],
    ['with @, as a username', { username: '@qa-andrew-jd-test2' }],
  ])(
    'a placeholder known by its claim handle: one claim, same actor, its name, no new token: %s',
    async (_label, input) => {
      const result = await add(input);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(claims).toHaveLength(0);
      expect(tables.profile_claims).toHaveLength(1);
      expect(tables.actors.filter(a => a.actor_type === 'unclaimed')).toHaveLength(2);
      expect(result.manager).toMatchObject({
        actorId: 'actor-jd2',
        name: 'QA TEST person 2 (delete me)',
        pending: true,
        claimPath: expect.stringContaining('token-jd2'),
      });
    }
  );

  it('an account, by its username, with or without @', async () => {
    expect((await add({ personName: 'andrew.k2' })).ok).toBe(true);
    expect(tables.event_managers[0].actor_id).toBe('actor-andrew2');
    tables.event_managers = [];
    expect((await add({ username: 'maria' })).ok).toBe(true);
    expect(tables.event_managers[0].actor_id).toBe('actor-maria');
    expect(claims).toHaveLength(0);
  });

  it('a plain name is someone new, even when a username matches it', async () => {
    expect(looksLikeHandle('Maria')).toBe(false);
    expect(looksLikeHandle('JD')).toBe(false);
    expect(looksLikeHandle('qa-andrew-jd-test')).toBe(true);
    expect((await add({ personName: 'Maria' })).ok).toBe(true);
    expect(claims).toEqual([{ name: 'Maria' }]);
    expect(tables.event_managers[0].actor_id).toBe('actor-new-1');
  });

  it('a handle-shaped name nobody has makes the placeholder', async () => {
    expect((await add({ personName: 'kelly-goy' })).ok).toBe(true);
    expect(claims).toEqual([{ name: 'kelly-goy' }]);
  });

  it('an unknown username is a 404, not a new person', async () => {
    const result = await add({ username: '@nobody-here' });
    expect(result).toMatchObject({ ok: false, code: 'not_found' });
    expect(claims).toHaveLength(0);
  });

  it('the organizer is not their own co-manager', async () => {
    tables.profiles.push({ id: 'organizer', username: 'orga-1' });
    expect(await add({ username: 'orga-1' })).toMatchObject({ ok: false, code: 'self' });
  });
});

describe('claim, then manage', () => {
  it('the claimer runs the event through their own actor, and only as a co-manager', async () => {
    await add({ personName: 'qa-andrew-jd-test' });
    // Before the claim nobody's account runs it through the placeholder.
    expect(await listManagedEventIds('jd')).toEqual([]);
    expect(await canManageEvent({ id: 'jd' }, EVENT)).toBe(false);

    // claim_placeholder_actor(): the row moves to the claimer's actor and the
    // placeholder is deleted.
    tables.actors.push({ id: 'actor-jd', actor_type: 'user', user_id: 'jd' });
    tables.event_managers[0].actor_id = 'actor-jd';
    tables.actors = tables.actors.filter(a => a.id !== 'actor-jd-placeholder');

    expect(await listManagedEventIds('jd')).toEqual(['ev1']); // /dashboard/events lists it
    expect(await canManageEvent({ id: 'jd' }, EVENT)).toBe(true); // the API lets them edit
    expect(await managesEntity('jd', 'event', EVENT.id, EVENT)).toBe(true); // the detail page opens
    // ...but organizer-only stays the organizer's: delete, payouts, the co-managers.
    expect(await isEventOrganizer('jd', EVENT)).toBe(false);
  });

  it('a stranger is not shown the event and does not run it', async () => {
    tables.actors.push({ id: 'actor-stranger', actor_type: 'user', user_id: 'stranger' });
    expect(await listManagedEventIds('stranger')).toEqual([]);
    expect(await managesEntity('stranger', 'event', EVENT.id, EVENT)).toBe(false);
    expect(await managesEntity('organizer', 'product', EVENT.id, EVENT)).toBe(false);
  });
});
