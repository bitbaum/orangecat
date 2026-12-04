/**
 * Who may run an event (src/domain/events/managers).
 *
 * canManageEvent: the organizer, a co-manager, or the steward of a pending
 * claim — and nobody else. The matrix includes the moment a claim lands:
 * claim_placeholder_actor() moves event_managers.actor_id from the placeholder
 * to the claimer's actor (the FK to actors(id) is found by actor_owner_columns),
 * so a placeholder co-manager becomes the claimed user, and the steward loses
 * the right they held only while the claim was pending.
 */
import { vi } from 'vitest';

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const stewards: Record<string, string | null> = {};
const groupMembers = new Set<string>();

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => ({
    from: (table: string) => {
      let rows = [...(tables[table] ?? [])];
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = (col: string, val: unknown) => {
        rows = rows.filter(r => r[col] === val);
        return q;
      };
      q.in = (col: string, vals: unknown[]) => {
        rows = rows.filter(r => vals.includes(r[col]));
        return q;
      };
      q.then = (resolve: (v: unknown) => void) => resolve({ data: rows, error: null });
      return q;
    },
  }),
}));
vi.mock('@/lib/supabase/untyped', () => ({ looseClient: (c: unknown) => c }));
vi.mock('@/services/actors', () => ({
  checkOwnership: async (entity: { actor_id: string | null }, userId: string) =>
    !!entity.actor_id && groupMembers.has(`${entity.actor_id}:${userId}`),
}));
vi.mock('@/domain/profileClaims/stewardship', () => ({
  getActorStewardUserId: async (actorId: string) => stewards[actorId] ?? null,
}));

import { canManageEvent, eventManagementRole, isEventOrganizer } from '@/domain/events/managers';

const EVENT = { id: 'ev1', user_id: 'organizer', actor_id: 'actor-organizer' };
const PLACEHOLDER_EVENT = { id: 'ev2', user_id: 'steward', actor_id: 'actor-placeholder' };

beforeEach(() => {
  for (const k of Object.keys(tables)) {
    delete tables[k];
  }
  for (const k of Object.keys(stewards)) {
    delete stewards[k];
  }
  groupMembers.clear();
  tables.actors = [
    { id: 'actor-organizer', user_id: 'organizer' },
    { id: 'actor-comanager', user_id: 'comanager' },
    { id: 'actor-stranger', user_id: 'stranger' },
    { id: 'actor-jd-placeholder', user_id: null },
  ];
  tables.event_managers = [{ id: 'm1', event_id: 'ev1', actor_id: 'actor-comanager' }];
  stewards['actor-placeholder'] = 'steward';
});

describe('canManageEvent', () => {
  it('lets the organizer in', async () => {
    expect(await canManageEvent({ id: 'organizer' }, EVENT)).toBe(true);
    expect(await eventManagementRole('organizer', EVENT)).toBe('organizer');
  });

  it('lets a co-manager in, as a co-manager and not as the organizer', async () => {
    expect(await canManageEvent({ id: 'comanager' }, EVENT)).toBe(true);
    expect(await eventManagementRole('comanager', EVENT)).toBe('co_manager');
    expect(await isEventOrganizer('comanager', EVENT)).toBe(false);
  });

  it('lets the steward of a pending claim in', async () => {
    expect(await canManageEvent({ id: 'steward' }, { ...PLACEHOLDER_EVENT, user_id: null })).toBe(
      true
    );
    expect(await eventManagementRole('steward', { ...PLACEHOLDER_EVENT, user_id: null })).toBe(
      'steward'
    );
  });

  it('keeps a stranger out, and a co-manager of another event out', async () => {
    expect(await canManageEvent({ id: 'stranger' }, EVENT)).toBe(false);
    expect(await canManageEvent({ id: 'comanager' }, { ...EVENT, id: 'ev-other' })).toBe(false);
    expect(await canManageEvent(null, EVENT)).toBe(false);
  });

  it('a placeholder co-manager cannot act until the claim lands, then the claimed user can', async () => {
    tables.event_managers.push({ id: 'm2', event_id: 'ev1', actor_id: 'actor-jd-placeholder' });
    // Before: the placeholder has no account, so JD's future user id manages nothing.
    expect(await canManageEvent({ id: 'jd' }, EVENT)).toBe(false);

    // The claim lands: claim_placeholder_actor() repoints the row at JD's actor.
    tables.actors.push({ id: 'actor-jd', user_id: 'jd' });
    tables.event_managers.find(r => r.id === 'm2')!.actor_id = 'actor-jd';
    tables.actors = tables.actors.filter(a => a.id !== 'actor-jd-placeholder');

    expect(await canManageEvent({ id: 'jd' }, EVENT)).toBe(true);
    expect(await eventManagementRole('jd', EVENT)).toBe('co_manager');
  });

  it('the steward loses the right once the claim is no longer pending', async () => {
    const event = { ...PLACEHOLDER_EVENT, user_id: null };
    expect(await canManageEvent({ id: 'steward' }, event)).toBe(true);
    stewards['actor-placeholder'] = null; // claimed or declined
    expect(await canManageEvent({ id: 'steward' }, event)).toBe(false);
  });

  it('a member of the owning group is an organizer', async () => {
    groupMembers.add('actor-organizer:member');
    expect(
      await isEventOrganizer('member', { id: 'ev1', user_id: null, actor_id: 'actor-organizer' })
    ).toBe(true);
  });
});
