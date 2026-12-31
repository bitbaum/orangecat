/**
 * A key or a webhook is made by someone who may act for a group. When that
 * person leaves the group or loses the role, both stop: the key no longer
 * signs in, and the address gets no more of the group's events. The question
 * is asked again at each use, with the rule that decided it at the start.
 */

import { stillActsFor } from '@/services/actors/stillActsFor';
import {
  getEndpointSigningContext,
  listActiveEndpointsForActor,
} from '@/services/webhooks/webhookEndpointsService';
import { createAdminClient } from '@/lib/supabase/admin';
import { DATABASE_TABLES } from '@/config/database-tables';
import { createFakeSupabase, type Row } from '../../../test-utils/fakeSupabase';
import type { Mock } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(), getAdminClient: vi.fn() }));
vi.mock('@/lib/crypto/webhookSecretCipher', () => ({
  encryptWebhookSecret: vi.fn(),
  decryptWebhookSecret: () => 'whsec_plain',
}));

const ACTORS = DATABASE_TABLES.ACTORS;
const MEMBERS = DATABASE_TABLES.GROUP_MEMBERS;
const CLAIMS = DATABASE_TABLES.PROFILE_CLAIMS;
const ENDPOINTS = DATABASE_TABLES.WEBHOOK_ENDPOINTS;

const endpoint = (id: string, userId: string): Row => ({
  id,
  user_id: userId,
  actor_id: 'group-actor',
  url: `https://hooks.example/${id}`,
  secret_encrypted: 'c2VjcmV0',
  revoked_at: null,
});

let db: ReturnType<typeof createFakeSupabase>;
const members = () => db.tables[MEMBERS];

beforeEach(() => {
  db = createFakeSupabase({
    [ACTORS]: [
      { id: 'group-actor', actor_type: 'group', user_id: null, group_id: 'g1' },
      { id: 'ada-actor', actor_type: 'user', user_id: 'ada', group_id: null },
      { id: 'placeholder', actor_type: 'unclaimed', user_id: null, group_id: null },
    ],
    [MEMBERS]: [
      { group_id: 'g1', user_id: 'ada', role: 'founder' },
      { group_id: 'g1', user_id: 'ben', role: 'admin' },
      { group_id: 'g1', user_id: 'cy', role: 'member' },
    ],
    [CLAIMS]: [{ actor_id: 'placeholder', created_by: 'ben', status: 'pending' }],
    [ENDPOINTS]: [endpoint('ada-hook', 'ada'), endpoint('ben-hook', 'ben')],
  });
  (createAdminClient as Mock).mockImplementation(() => db.client);
});

describe('stillActsFor', () => {
  it('is yes for a founder or admin of the group, and for one’s own actor', async () => {
    await expect(stillActsFor('ada', 'group-actor')).resolves.toBe(true);
    await expect(stillActsFor('ben', 'group-actor')).resolves.toBe(true);
    await expect(stillActsFor('ada', 'ada-actor')).resolves.toBe(true);
  });

  it('is no for a plain member, a stranger, and somebody else’s actor', async () => {
    await expect(stillActsFor('cy', 'group-actor')).resolves.toBe(false);
    await expect(stillActsFor('dee', 'group-actor')).resolves.toBe(false);
    await expect(stillActsFor('ben', 'ada-actor')).resolves.toBe(false);
  });

  it('turns to no when they leave the group', async () => {
    db.tables[MEMBERS] = members().filter(m => m.user_id !== 'ben');
    await expect(stillActsFor('ben', 'group-actor')).resolves.toBe(false);
  });

  it('turns to no when they lose the role', async () => {
    Object.assign(members().find(m => m.user_id === 'ben') as Row, { role: 'member' });
    await expect(stillActsFor('ben', 'group-actor')).resolves.toBe(false);
  });

  it('holds for whoever set a page up for someone, until that person takes it over', async () => {
    await expect(stillActsFor('ben', 'placeholder')).resolves.toBe(true);
    Object.assign(db.tables[CLAIMS][0], { status: 'accepted' });
    await expect(stillActsFor('ben', 'placeholder')).resolves.toBe(false);
  });

  it('is no when it cannot be checked', async () => {
    (createAdminClient as Mock).mockImplementation(() => {
      throw new Error('no database');
    });
    await expect(stillActsFor('ada', 'group-actor')).resolves.toBe(false);
  });
});

describe('a group’s webhooks', () => {
  it('go to the addresses of people who may still act for the group', async () => {
    const before = await listActiveEndpointsForActor('group-actor');
    expect(before.map(e => e.id).sort()).toEqual(['ada-hook', 'ben-hook']);

    db.tables[MEMBERS] = members().filter(m => m.user_id !== 'ben');

    const after = await listActiveEndpointsForActor('group-actor');
    expect(after.map(e => e.id)).toEqual(['ada-hook']);
  });

  it('are not signed for someone who left between the event and its delivery', async () => {
    await expect(getEndpointSigningContext('ben-hook')).resolves.toMatchObject({
      url: 'https://hooks.example/ben-hook',
      actorId: 'group-actor',
    });

    Object.assign(members().find(m => m.user_id === 'ben') as Row, { role: 'member' });

    await expect(getEndpointSigningContext('ben-hook')).resolves.toBeNull();
    await expect(getEndpointSigningContext('ada-hook')).resolves.not.toBeNull();
  });
});
