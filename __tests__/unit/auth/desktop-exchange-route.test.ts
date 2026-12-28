/**
 * POST /api/auth/desktop/exchange signs a window in, so it answers only the
 * desktop app, and only with the secret the app itself adds as a header. A
 * link somebody posted in a chat must not sign the app in as them.
 */
import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CATBOT_DESKTOP_SIGN_IN } from '@/config/catbot-desktop';
import { challengeOf, desktopKey, makeDesktopCode } from '@/services/auth/desktop-handover';

const USER = '0b8f3c1e-5a52-4d0b-9a57-3c1f2a7e9d10';
const verifyOtp = vi.fn();
const generateLink = vi.fn();

// next/server is a stand-in under test (vitest.config.ts), so the answers are
// plain objects that keep their status.
vi.mock('@/lib/api/standardResponse', () => {
  const answer = (status: number) => () => ({ status });
  return {
    apiSuccess: answer(200),
    apiBadRequest: answer(400),
    apiForbidden: answer(403),
    apiServiceUnavailable: answer(503),
    apiError: (_message: string, _code: string, status: number) => ({ status }),
    handleApiError: (error: unknown) => {
      throw error;
    },
  };
});
vi.mock('@/lib/rate-limit', () => ({
  rateLimitEmailCodeByIp: async () => ({ success: true }),
  createRateLimitResponse: () => new Response(null, { status: 429 }),
}));
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => ({
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: { id, email: 'person@example.test' } },
        }),
        generateLink: (...args: unknown[]) => generateLink(...args),
      },
    },
  }),
}));
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({
    auth: { verifyOtp: (...args: unknown[]) => verifyOtp(...args), signOut: async () => ({}) },
  }),
}));
vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

process.env.SUPABASE_SERVICE_ROLE_KEY = 'a-secret-of-the-server';
const verifier = 'v1_'.repeat(15).slice(0, 43);
const code = () =>
  makeDesktopCode({ userId: USER, challenge: challengeOf(verifier) }, desktopKey() as Buffer);

const APP = 'Mozilla/5.0 Chrome/150 Electron/40 CatbotDesktop/0.2.0';
function ask(body: unknown, headers: Record<string, string> = {}) {
  return {
    headers: new Headers({
      host: 'orangecat.ch',
      origin: 'https://orangecat.ch',
      'content-type': 'application/json',
      'user-agent': APP,
      ...headers,
    }),
    json: async () => body,
  } as unknown as NextRequest;
}

describe('exchanging the code of the desktop app', () => {
  beforeEach(() => {
    verifyOtp.mockReset().mockResolvedValue({ data: { user: { id: USER } }, error: null });
    generateLink
      .mockReset()
      .mockResolvedValue({ data: { properties: { email_otp: '123456' } }, error: null });
  });

  it('signs the window in for the code with the secret in the header', async () => {
    const { POST } = await import('@/app/api/auth/desktop/exchange/route');
    const res = await POST(ask({ code: code() }, { [CATBOT_DESKTOP_SIGN_IN.header]: verifier }));
    expect(res.status).toBe(200);
    expect(verifyOtp).toHaveBeenCalledTimes(1);
  });

  it('refuses a code without the secret: a link somebody posted', async () => {
    const { POST } = await import('@/app/api/auth/desktop/exchange/route');
    const res = await POST(ask({ code: code() }));
    expect(res.status).toBe(400);
    expect(generateLink).not.toHaveBeenCalled();
  });

  it('does not take the secret from the body, where a page could put it', async () => {
    const { POST } = await import('@/app/api/auth/desktop/exchange/route');
    const res = await POST(ask({ code: code(), verifier }));
    expect(res.status).toBe(400);
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it('refuses the secret of another app', async () => {
    const { POST } = await import('@/app/api/auth/desktop/exchange/route');
    const res = await POST(
      ask({ code: code() }, { [CATBOT_DESKTOP_SIGN_IN.header]: 'w'.repeat(43) })
    );
    expect(res.status).toBe(400);
  });

  it('answers only the app: not a browser, not another site, not a form', async () => {
    const { POST } = await import('@/app/api/auth/desktop/exchange/route');
    const good = { [CATBOT_DESKTOP_SIGN_IN.header]: verifier };
    for (const wrong of [
      { 'user-agent': 'Mozilla/5.0 Chrome/150' },
      { origin: 'https://evil.example' },
      { 'content-type': 'text/plain' },
    ]) {
      const res = await POST(ask({ code: code() }, { ...good, ...wrong }));
      expect(res.status).toBe(403);
    }
    expect(generateLink).not.toHaveBeenCalled();
  });

  it('signs nobody in when the one who came in is not the one who said yes', async () => {
    verifyOtp.mockResolvedValue({ data: { user: { id: 'somebody-else' } }, error: null });
    const { POST } = await import('@/app/api/auth/desktop/exchange/route');
    const res = await POST(ask({ code: code() }, { [CATBOT_DESKTOP_SIGN_IN.header]: verifier }));
    expect(res.status).toBe(503);
  });
});
