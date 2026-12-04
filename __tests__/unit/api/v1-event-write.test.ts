/**
 * PUT / PATCH /api/v1/events/[id] — an agent changes an event it manages.
 *
 * Pinned: a credential without `event.write` is refused, someone else's event
 * cannot be touched, the happy path writes through the SAME field builder as
 * the web app, and a PATCH is validated as the whole event it produces.
 */
import { PUT, PATCH } from '@/app/api/v1/events/[id]/route';
import { resolveRequestAuth } from '@/lib/api/resolveRequestAuth';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkOwnership } from '@/services/actors';
import type { MockedFunction } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api/resolveRequestAuth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/resolveRequestAuth')>(
    '@/lib/api/resolveRequestAuth'
  );
  return { ...actual, resolveRequestAuth: vi.fn() };
});
vi.mock('@/lib/api/standardResponse', () => ({
  apiSuccess: vi.fn((data: unknown) => ({ status: 200, data })),
  apiError: vi.fn((message: string, _code: string, status: number) => ({ status, message })),
  apiNotFound: vi.fn((message: string) => ({ status: 404, message })),
  apiValidationError: vi.fn((message: string) => ({ status: 422, message })),
  apiRateLimited: vi.fn(() => ({ status: 429 })),
  handleSupabaseError: vi.fn(() => ({ status: 500 })),
  handleApiError: vi.fn(() => ({ status: 500 })),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createServerClient: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({
  rateLimitWriteAsync: vi.fn().mockResolvedValue({ success: true }),
  rateLimitIntegrationKeyWrite: vi.fn().mockResolvedValue({ success: true }),
  retryAfterSeconds: () => 1,
}));
vi.mock('@/services/actors', () => ({ checkOwnership: vi.fn() }));
// canManageEvent's own matrix is pinned in events/managers.test.ts; here it is
// the owner check plus the (mocked) actor ownership, as before co-managers.
vi.mock('@/domain/events/managers', () => ({
  eventManagementRole: async (userId: string, event: { user_id?: string; actor_id?: string }) =>
    event.user_id === userId ||
    (await (checkOwnership as unknown as (e: unknown, id: string) => Promise<boolean>)(
      event,
      userId
    ))
      ? 'organizer'
      : null,
  mayChangeEventStatus: (role: string | null) => role === 'organizer' || role === 'steward',
}));
// The pin lookup is a network geocode; the field builder stays real.
vi.mock('@/domain/events/venue', () => ({ repinIfMoved: async (p: unknown) => p }));
vi.mock('@/lib/api/entityGetByIdHandler', () => ({ createEntityGetByIdHandler: () => vi.fn() }));

const mockAuth = resolveRequestAuth as MockedFunction<typeof resolveRequestAuth>;
const mockAdmin = createAdminClient as MockedFunction<typeof createAdminClient>;
const mockOwnership = checkOwnership as MockedFunction<typeof checkOwnership>;

const EVENT_ID = '11111111-1111-4111-8111-111111111111';
const OWNER = 'owner-user-id';
const ctx = { params: Promise.resolve({ id: EVENT_ID }) };

const EXISTING = {
  id: EVENT_ID,
  user_id: OWNER,
  actor_id: 'owner-actor',
  title: 'Winter Night',
  event_type: 'concert',
  start_date: '2026-12-05T19:00:00.000Z',
  timezone: 'Europe/Zurich',
  is_free: true,
  status: 'draft',
  description: null,
};

function authAs(overrides: Record<string, unknown> = {}) {
  mockAuth.mockResolvedValue({
    userId: OWNER,
    scopes: ['event.write'],
    source: 'integration_key',
    integrationKeyId: 'key-1',
    ...overrides,
  } as never);
}

function supabaseWith(row: Record<string, unknown> | null) {
  const update = vi.fn().mockReturnValue({
    eq: () => ({
      select: () => ({
        single: async () => ({ data: { ...row, saved: true }, error: null }),
      }),
    }),
  });
  mockAdmin.mockReturnValue({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }),
      update,
    }),
  } as never);
  return update;
}

const req = (body: unknown) => ({ json: () => Promise.resolve(body) }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  mockOwnership.mockResolvedValue(false);
});

describe('who may change an event', () => {
  it('refuses an unauthenticated request', async () => {
    mockAuth.mockResolvedValue(null);
    expect((await PATCH(req({ title: 'x' }), ctx)).status).toBe(401);
  });

  it('refuses a credential without event.write (403), even for the owner', async () => {
    authAs({ scopes: ['project.write'] });
    const update = supabaseWith(EXISTING);
    expect((await PATCH(req({ title: 'New name' }), ctx)).status).toBe(403);
    expect((await PUT(req({ title: 'New name' }), ctx)).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses someone else's event (403) and writes nothing", async () => {
    authAs({ userId: 'a-stranger' });
    const update = supabaseWith(EXISTING);
    const res = await PATCH(req({ title: 'Hijacked' }), ctx);
    expect(res.status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it('404s an event that does not exist', async () => {
    authAs();
    supabaseWith(null);
    expect((await PATCH(req({ title: 'Anything' }), ctx)).status).toBe(404);
  });
});

describe('the write', () => {
  it('PATCH changes only what was sent, through the web app field builder', async () => {
    authAs();
    const update = supabaseWith(EXISTING);
    const res = await PATCH(
      req({ title: 'Winter Night II', start_date: '2026-12-05T20:00', timezone: 'Europe/Zurich' }),
      ctx
    );
    expect(res.status).toBe(200);
    const payload = update.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.title).toBe('Winter Night II');
    // Venue-local 20:00 in Zurich in December is 19:00Z.
    expect(payload.start_date).toBe('2026-12-05T19:00:00.000Z');
    // Ownership columns are never in an update payload.
    expect(payload).not.toHaveProperty('user_id');
    expect(payload).not.toHaveProperty('actor_id');
    // An unsent field keeps its value instead of being reset to a default.
    expect(payload.event_type).toBe('concert');
  });

  it('PUT validates a whole event: a missing title is 422', async () => {
    authAs();
    const update = supabaseWith(EXISTING);
    const res = await PUT(req({ start_date: '2026-12-05T20:00', is_free: true }), ctx);
    expect(res.status).toBe(422);
    expect(update).not.toHaveBeenCalled();
  });

  it('PATCH that makes the event invalid (paid with no price) is refused', async () => {
    authAs();
    const update = supabaseWith(EXISTING);
    await PATCH(req({ is_free: false }), ctx);
    expect(update).not.toHaveBeenCalled();
  });

  it('a manager through the actor (group member) may change it too', async () => {
    authAs({ userId: 'group-member' });
    mockOwnership.mockResolvedValue(true);
    const update = supabaseWith(EXISTING);
    expect((await PATCH(req({ title: 'By the group' }), ctx)).status).toBe(200);
    expect(update).toHaveBeenCalled();
  });
});
