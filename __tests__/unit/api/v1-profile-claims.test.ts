/**
 * POST /api/v1/profile-claims — a profile for someone who is not here yet.
 * Pinned: identity.write is required (event.write is not enough), the claim
 * link comes back to the creator, and no email or notification goes out.
 */
import { vi } from 'vitest';

const createProfileClaim = vi.fn();
const sendEmail = vi.fn();
const notify = vi.fn();

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api/standardResponse', () => ({
  apiCreated: vi.fn((data: unknown) => ({ status: 201, data })),
  apiError: vi.fn((message: string, _code: string, status: number) => ({ status, message })),
  apiValidationError: vi.fn((message: string) => ({ status: 422, message })),
  apiRateLimited: vi.fn(() => ({ status: 429 })),
  handleApiError: vi.fn(() => ({ status: 500 })),
}));
vi.mock('@/lib/api/resolveRequestAuth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/resolveRequestAuth')>(
    '@/lib/api/resolveRequestAuth'
  );
  return { ...actual, resolveRequestAuth: vi.fn() };
});
vi.mock('@/lib/rate-limit', () => ({
  rateLimitWriteAsync: vi.fn().mockResolvedValue({ success: true }),
  rateLimitIntegrationKeyWrite: vi.fn().mockResolvedValue({ success: true }),
  retryAfterSeconds: () => 1,
}));
vi.mock('@/domain/profileClaims/service', () => ({
  createProfileClaim: (...a: unknown[]) => createProfileClaim(...a),
}));
vi.mock('@/lib/email/client', () => ({ sendEmail: (...a: unknown[]) => sendEmail(...a) }));
vi.mock('@/services/notifications/dispatcher', () => ({
  dispatchNotification: (...a: unknown[]) => notify(...a),
}));

import { POST } from '@/app/api/v1/profile-claims/route';
import { resolveRequestAuth } from '@/lib/api/resolveRequestAuth';
import type { MockedFunction } from 'vitest';

const mockAuth = resolveRequestAuth as MockedFunction<typeof resolveRequestAuth>;
const req = (body: unknown) => ({ json: () => Promise.resolve(body) }) as never;
const authWith = (scopes: string[]) =>
  mockAuth.mockResolvedValue({
    userId: 'creator',
    scopes,
    source: 'integration_key',
    integrationKeyId: 'k1',
  } as never);

beforeEach(() => {
  vi.clearAllMocks();
  createProfileClaim.mockResolvedValue({
    ok: true,
    data: { id: 'c1', token: 'tok-1', actorId: 'actor-1', slug: 'jd' },
  });
});

describe('POST /api/v1/profile-claims', () => {
  it('is 403 without identity.write, even with event.write', async () => {
    authWith(['event.write', 'project.write']);
    const res = await POST(req({ name: 'JD' }));
    expect(res.status).toBe(403);
    expect(createProfileClaim).not.toHaveBeenCalled();
  });

  it('is 401 without a credential', async () => {
    mockAuth.mockResolvedValue(null as never);
    expect((await POST(req({ name: 'JD' }))).status).toBe(401);
  });

  it('makes the profile for "JD" and returns claimUrl, actorId and slug to the creator', async () => {
    authWith(['identity.write']);
    const res = await POST(req({ name: 'JD' }));
    expect(res.status).toBe(201);
    const { data } = res as unknown as { data: unknown };
    expect(data).toEqual({
      claimUrl: expect.stringContaining('/claim/tok-1'),
      actorId: 'actor-1',
      slug: 'jd',
    });
    expect(createProfileClaim).toHaveBeenCalledWith(
      expect.objectContaining({
        createdBy: 'creator',
        draft: { kind: 'person', profile: { name: 'JD', bio: undefined } },
      })
    );
  });

  it('sends no email and no notification', async () => {
    authWith(['identity.write']);
    await POST(req({ name: 'JD' }));
    expect(sendEmail).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('refuses an empty name', async () => {
    authWith(['identity.write']);
    expect((await POST(req({ name: '  ' }))).status).toBe(422);
  });
});
