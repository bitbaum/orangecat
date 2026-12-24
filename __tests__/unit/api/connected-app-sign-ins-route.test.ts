/** PATCH and DELETE /api/connected-apps/sign-ins/[id]: the person's own, or nothing. */
vi.mock('next/server', () => ({
  NextResponse: { json: (body: unknown, init?: ResponseInit) => Response.json(body, init) },
}));
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
const session = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: session.user }, error: null }) },
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => ({})) }));
vi.mock('@/services/auth/signIns', async () => ({
  ...(await vi.importActual<typeof import('@/services/auth/signIns')>('@/services/auth/signIns')),
  endSignIns: vi.fn(),
  renameSignIn: vi.fn(),
}));

import { DELETE, PATCH } from '@/app/api/connected-apps/sign-ins/[id]/route';
import { endSignIns, renameSignIn } from '@/services/auth/signIns';

const ID = '3f0c2a52-6d0b-4a53-9a25-0f6d6a0b7c11';
const call = (handler: typeof PATCH, body?: unknown, id = ID) =>
  handler(
    new Request(`https://orangecat.ch/api/connected-apps/sign-ins/${id}`, {
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
    }) as never,
    { params: Promise.resolve({ id }) } as never
  );

beforeEach(() => {
  session.user = { id: 'anna' };
  vi.mocked(endSignIns).mockReset().mockResolvedValue(1);
  vi.mocked(renameSignIn).mockReset().mockResolvedValue(true);
});

it('renames the caller’s sign-in and answers with the name as kept', async () => {
  const res = await call(PATCH, { name: ' Work\u202E laptop ' });
  expect(res.status).toBe(200);
  expect((await res.json()).data).toEqual({ deviceName: 'Work laptop' });
  expect(renameSignIn).toHaveBeenCalledWith('anna', ID, 'Work laptop');
});

it('asks for a name instead of saving an empty one', async () => {
  for (const body of [{ name: '  ' }, { name: 7 }, {}, undefined]) {
    expect((await call(PATCH, body)).status).toBe(400);
  }
  expect(renameSignIn).not.toHaveBeenCalled();
});

it('ends the caller’s sign-in, naming the caller', async () => {
  expect((await call(DELETE)).status).toBe(200);
  expect(endSignIns).toHaveBeenCalledWith({ id: ID, userId: 'anna' });
});

it('says so when there is no such open sign-in of theirs', async () => {
  vi.mocked(endSignIns).mockResolvedValue(0);
  vi.mocked(renameSignIn).mockResolvedValue(false);
  expect((await call(DELETE)).status).toBe(404);
  expect((await call(PATCH, { name: 'x' })).status).toBe(404);
});

it('does nothing for a visitor or a malformed id', async () => {
  expect((await call(DELETE, undefined, 'not-an-id')).status).toBe(400);
  session.user = null;
  expect((await call(DELETE)).status).toBe(401);
  expect((await call(PATCH, { name: 'x' })).status).toBe(401);
  expect(endSignIns).not.toHaveBeenCalled();
});
