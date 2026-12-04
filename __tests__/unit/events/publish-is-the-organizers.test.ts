/**
 * Publish and unpublish are the organizer's. A co-manager edits, but the status
 * route answers 403 and the owner bar shows no Publish / Take offline.
 */
import { vi } from 'vitest';

const role = vi.fn();
const updates: Array<Record<string, unknown>> = [];
const EVENT_ID = '11111111-1111-4111-8111-111111111111';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api/withAuth', () => ({ withAuth: (h: unknown) => h }));
vi.mock('@/lib/rate-limit', () => ({
  rateLimit: async () => ({ success: true }),
  applyRateLimitHeaders: (r: unknown) => r,
  retryAfterSeconds: () => 1,
}));
vi.mock('@/lib/api/standardResponse', () => {
  const res = (status: number) => (message: string) => ({ status, message });
  return {
    apiSuccess: (data: unknown) => ({ status: 200, data }),
    apiNotFound: res(404),
    apiForbidden: res(403),
    apiValidationError: res(422),
    apiRateLimited: res(429),
    apiBadRequest: res(400),
    handleApiError: (e: unknown) => ({ status: 500, e }),
    handleSupabaseError: (e: unknown) => ({ status: 500, e }),
  };
});
vi.mock('@/services/actors', () => ({ checkOwnership: async () => false }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => ({}) }));
vi.mock('@/domain/events/managers', async () => {
  const actual = await vi.importActual<typeof import('@/domain/events/managers')>(
    '@/domain/events/managers'
  );
  return { ...actual, eventManagementRole: (...a: unknown[]) => role(...a) };
});
vi.mock('@/lib/supabase/untyped', () => ({
  fromTable: () => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.update = (p: Record<string, unknown>) => {
      updates.push(p);
      return q;
    };
    q.maybeSingle = async () => ({
      data: { id: EVENT_ID, status: 'draft', user_id: 'org', actor_id: 'a' },
      error: null,
    });
    q.single = async () => ({ data: { id: EVENT_ID, status: 'active' }, error: null });
    return q;
  },
}));

import { PATCH } from '@/app/api/entities/[entityType]/[id]/status/route';
import { mayChangeEventStatus } from '@/domain/events/managers';
import { PublicEntityOwnerBar } from '@/components/public/PublicEntityOwnerBar';

const call = (userId: string) =>
  (PATCH as unknown as (r: unknown, c: unknown) => Promise<{ status: number }>)(
    { user: { id: userId }, supabase: {}, json: async () => ({ status: 'active' }) },
    { params: Promise.resolve({ entityType: 'event', id: EVENT_ID }) }
  );

beforeEach(() => {
  updates.length = 0;
  role.mockReset();
});

describe('event status route', () => {
  it('a co-manager cannot publish: 403, nothing written', async () => {
    role.mockResolvedValue('co_manager');
    expect((await call('jd')).status).toBe(403);
    expect(updates).toHaveLength(0);
  });

  it('the organizer still can', async () => {
    role.mockResolvedValue('organizer');
    expect((await call('org')).status).toBe(200);
    expect(updates).toHaveLength(1);
  });

  it('a stranger finds nothing', async () => {
    role.mockResolvedValue(null);
    expect((await call('x')).status).toBe(404);
    expect(updates).toHaveLength(0);
  });
});

it('only the organizer and the steward change status', () => {
  expect(mayChangeEventStatus('organizer')).toBe(true);
  expect(mayChangeEventStatus('steward')).toBe(true);
  expect(mayChangeEventStatus('co_manager')).toBe(false);
  expect(mayChangeEventStatus(null)).toBe(false);
});

const bar = (extra: Record<string, unknown>) =>
  JSON.stringify(
    PublicEntityOwnerBar({
      isOwnerPreview: true,
      entityName: 'Event',
      entityStatus: 'draft',
      editHref: '/x',
      fundingLink: null,
      entityType: 'event',
      entityId: 'ev1',
      entityTitle: 'T',
      ...extra,
    }),
    (_k, v) => (typeof v === 'function' ? v.name : v)
  );

it('the owner bar hides Publish for a co-manager, shows it to the organizer', () => {
  expect(bar({ canDelete: false, canPublish: false })).not.toContain('PublishNowButton');
  expect(bar({})).toContain('PublishNowButton');
});
