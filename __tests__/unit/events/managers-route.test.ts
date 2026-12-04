/**
 * /api/events/[id]/managers — co-manager changes are organizer-only.
 * A co-manager may READ the list (without claim links) but not add or remove.
 */
import { vi } from 'vitest';

const role = vi.fn();
const organizer = vi.fn();
const add = vi.fn();
const remove = vi.fn();
const list = vi.fn();

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api/standardResponse', () => ({
  apiSuccess: vi.fn((data: unknown, opts?: { status?: number }) => ({
    status: opts?.status ?? 200,
    data,
  })),
  apiError: vi.fn((message: string, _code: string, status: number) => ({ status, message })),
  apiRateLimited: vi.fn(() => ({ status: 429 })),
}));
vi.mock('@/lib/api/authHelpers', () => ({ getAuthenticatedUserId: vi.fn(async () => 'u1') }));
vi.mock('@/lib/rate-limit', () => ({
  rateLimitWriteAsync: vi.fn(async () => ({ success: true })),
  retryAfterSeconds: () => 1,
}));
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { id: 'ev1', user_id: 'org', actor_id: 'a' } }),
        }),
      }),
    }),
  }),
}));
vi.mock('@/domain/events/managers', () => ({
  eventManagementRole: (...a: unknown[]) => role(...a),
  isEventOrganizer: (...a: unknown[]) => organizer(...a),
}));
vi.mock('@/domain/events/co-managers', () => ({
  addEventCoManager: (...a: unknown[]) => add(...a),
  removeEventCoManager: (...a: unknown[]) => remove(...a),
  listEventCoManagers: (...a: unknown[]) => list(...a),
}));

import { GET, POST, DELETE } from '@/app/api/events/[id]/managers/route';

const ctx = { params: Promise.resolve({ id: 'ev1' }) };
const req = (_method: string, body?: unknown) =>
  ({ json: () => Promise.resolve(body ?? {}) }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  list.mockResolvedValue([{ id: 'm1', name: 'JD', claimPath: '/claim/tok' }]);
});

describe('co-manager changes are organizer-only', () => {
  it('a co-manager cannot add one', async () => {
    organizer.mockResolvedValue(false);
    const res = await POST(req('POST', { name: 'JD' }), ctx);
    expect(res.status).toBe(403);
    expect(add).not.toHaveBeenCalled();
  });

  it('a co-manager cannot remove one', async () => {
    organizer.mockResolvedValue(false);
    const res = await DELETE(req('DELETE', { managerId: 'm1' }), ctx);
    expect(res.status).toBe(403);
    expect(remove).not.toHaveBeenCalled();
  });

  it('the organizer can add a name with no account', async () => {
    organizer.mockResolvedValue(true);
    add.mockResolvedValue({ ok: true, manager: { id: 'm1', name: 'JD', claimPath: '/claim/tok' } });
    const res = await POST(req('POST', { name: 'JD' }), ctx);
    expect(res.status).toBe(201);
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'ev1', addedBy: 'u1', personName: 'JD' })
    );
  });

  it('a co-manager reads the list without the claim links; the organizer gets them', async () => {
    role.mockResolvedValue('co_manager');
    let res = await GET(req('GET'), ctx);
    expect(JSON.stringify(res)).not.toContain('/claim/tok');
    role.mockResolvedValue('organizer');
    res = await GET(req('GET'), ctx);
    expect(JSON.stringify(res)).toContain('/claim/tok');
  });

  it('a stranger cannot read the list', async () => {
    role.mockResolvedValue(null);
    expect((await GET(req('GET'), ctx)).status).toBe(403);
  });
});
