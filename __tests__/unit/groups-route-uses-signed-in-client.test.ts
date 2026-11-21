// The group route used to call groupsService.updateGroup/deleteGroup WITHOUT the
// request's signed-in client. The mutation then fell back to the browser client,
// which on the server has no session, so every edit and delete of an
// organization answered 500 "Authentication required" — nobody could delete one.
import { PUT, DELETE } from '@/app/api/groups/[slug]/route';

const svc = vi.hoisted(() => ({
  getGroup: vi.fn(),
  updateGroup: vi.fn(),
  deleteGroup: vi.fn(),
  checkGroupPermission: vi.fn(async () => true),
}));
vi.mock('@/lib/api/withAuth', () => ({ withAuth: (handler: unknown) => handler }));
vi.mock('@/lib/rate-limit', () => ({
  rateLimitWriteAsync: async () => ({ success: true }),
  retryAfterSeconds: () => 1,
}));
vi.mock('@/services/groups', () => ({ default: svc }));
vi.mock('@/lib/api/standardResponse', () => ({
  apiSuccess: (data: unknown) => Response.json({ success: true, data }),
  apiNotFound: (m: string) => Response.json({ m }, { status: 404 }),
  apiBadRequest: (m: string) => Response.json({ m }, { status: 400 }),
  apiForbidden: (m: string) => Response.json({ m }, { status: 403 }),
  apiInternalError: (m: string) => Response.json({ m }, { status: 500 }),
  apiRateLimited: () => Response.json({}, { status: 429 }),
}));

const signedIn = { marker: 'the request client' };
const request = (body?: unknown) => ({
  user: { id: 'founder' },
  supabase: signedIn,
  json: async () => body,
});
const ctx = { params: Promise.resolve({ slug: 'bitbaum' }) };

beforeEach(() => {
  svc.getGroup.mockResolvedValue({
    success: true,
    group: { id: 'g1', slug: 'bitbaum', created_by: 'founder' },
  });
  svc.updateGroup.mockResolvedValue({ success: true, group: { id: 'g1', slug: 'bitbaum' } });
  svc.deleteGroup.mockResolvedValue({ success: true });
});
afterEach(() => vi.clearAllMocks());

it('deletes as the signed-in user', async () => {
  const res = await DELETE(request() as never, ctx as never);
  expect(res.status).toBe(200);
  expect(svc.deleteGroup).toHaveBeenCalledWith('g1', signedIn);
});

it('updates as the signed-in user', async () => {
  const res = await PUT(request({ name: 'bitbaum' }) as never, ctx as never);
  expect(res.status).toBe(200);
  expect(svc.updateGroup).toHaveBeenCalledWith('g1', expect.anything(), signedIn);
});
