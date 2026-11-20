/**
 * POST /oauth/token — how the client is authenticated.
 *
 * Self-registered clients are public (see oauthRegistration.ts), but a client
 * that asked for client_secret_post or client_secret_basic at registration may
 * still send a secret here. For a public client that secret is ignored — PKCE
 * binds the code — and the request must not fail. A confidential client still
 * needs its real secret, in the form or in a Basic header.
 */
import { createHash } from 'node:crypto';

// The suite-wide next/server mock stubs NextResponse.json to return nothing;
// these tests read the response, so give it a real one.
vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: ResponseInit) =>
      new Response(JSON.stringify(body), {
        ...init,
        headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
      }),
  },
}));
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/services/auth/oauthProvider', async () => {
  const actual = await vi.importActual<typeof import('@/services/auth/oauthProvider')>(
    '@/services/auth/oauthProvider'
  );
  return {
    ...actual,
    getClient: vi.fn(),
    consumeAuthCode: vi.fn(),
    issueTokens: vi.fn(),
  };
});

import { POST } from '@/app/oauth/token/route';
import { readClientCredentials } from '@/lib/oauth/clientCredentials';
import {
  consumeAuthCode,
  getClient,
  issueTokens,
  type OAuthClient,
} from '@/services/auth/oauthProvider';
import type { MockedFunction } from 'vitest';

const mockGetClient = getClient as MockedFunction<typeof getClient>;
const mockConsume = consumeAuthCode as MockedFunction<typeof consumeAuthCode>;
const mockIssue = issueTokens as MockedFunction<typeof issueTokens>;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

function client(over: Partial<OAuthClient>): OAuthClient {
  return {
    id: 'row-1',
    client_id: 'dcr_public',
    client_secret_hash: null,
    name: 'Claude',
    redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
    allowed_scopes: ['openid'],
    is_confidential: false,
    is_trusted: false,
    disabled_at: null,
    registered_via: 'dcr',
    policy_uri: null,
    tos_uri: null,
    ...over,
  };
}

const basic = (id: string, secret: string) =>
  `Basic ${Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString('base64')}`;

function tokenRequest(form: Record<string, string>, authorization?: string): Promise<Response> {
  return POST(
    new Request('https://orangecat.ch/oauth/token', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...(authorization ? { authorization } : {}),
      },
      body: new URLSearchParams(form).toString(),
    }) as never
  );
}

const codeGrant = {
  grant_type: 'authorization_code',
  code: 'the-code',
  redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
  code_verifier: 'v'.repeat(43),
};

beforeEach(() => {
  mockGetClient.mockReset();
  mockConsume.mockReset();
  mockIssue.mockReset();
  mockConsume.mockResolvedValue({
    actorId: 'actor-1',
    userId: 'user-1',
    scopes: ['openid'],
    nonce: null,
    resource: null,
  } as never);
  mockIssue.mockResolvedValue({ access_token: 'at', token_type: 'Bearer' } as never);
});

describe('public client that sends a secret anyway', () => {
  beforeEach(() => {
    mockGetClient.mockImplementation(async id => (id === 'dcr_public' ? client({}) : null));
  });

  it('is served when it sends no secret (none)', async () => {
    const res = await tokenRequest({ ...codeGrant, client_id: 'dcr_public' });
    expect(res.status).toBe(200);
  });

  it('is served when it sends client_secret in the form (client_secret_post)', async () => {
    const res = await tokenRequest({
      ...codeGrant,
      client_id: 'dcr_public',
      client_secret: 'whatever-it-thinks-it-has',
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ access_token: 'at' });
  });

  it('is served when it authenticates with a Basic header (client_secret_basic)', async () => {
    const res = await tokenRequest(codeGrant, basic('dcr_public', 'whatever'));
    expect(res.status).toBe(200);
    expect(mockGetClient).toHaveBeenCalledWith('dcr_public');
  });

  it('still needs PKCE: a wrong verifier fails as invalid_grant, secret or not', async () => {
    mockConsume.mockResolvedValue(null);
    const res = await tokenRequest({ ...codeGrant, client_id: 'dcr_public', client_secret: 'x' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_grant');
    expect(mockIssue).not.toHaveBeenCalled();
  });
});

describe('confidential client', () => {
  beforeEach(() => {
    mockGetClient.mockResolvedValue(
      client({ client_id: 'conf', is_confidential: true, client_secret_hash: sha256('s3cret') })
    );
  });

  it('accepts its secret in the form or in a Basic header', async () => {
    expect(
      (await tokenRequest({ ...codeGrant, client_id: 'conf', client_secret: 's3cret' })).status
    ).toBe(200);
    expect((await tokenRequest(codeGrant, basic('conf', 's3cret'))).status).toBe(200);
  });

  it('refuses a missing or wrong secret with 401 invalid_client', async () => {
    for (const res of [
      await tokenRequest({ ...codeGrant, client_id: 'conf' }),
      await tokenRequest({ ...codeGrant, client_id: 'conf', client_secret: 'nope' }),
      await tokenRequest(codeGrant, basic('conf', 'nope')),
    ]) {
      expect(res.status).toBe(401);
      expect((await res.json()).error).toBe('invalid_client');
    }
    expect(mockIssue).not.toHaveBeenCalled();
  });
});

describe('readClientCredentials', () => {
  const read = (
    authorization: string | null,
    id: string | null = null,
    secret: string | null = null
  ) => readClientCredentials({ authorization, formClientId: id, formClientSecret: secret });

  it('takes the form when there is no Basic header', () => {
    expect(read(null, 'a', 'b')).toEqual({ ok: true, clientId: 'a', clientSecret: 'b' });
    expect(read('Bearer xyz', 'a', null)).toEqual({ ok: true, clientId: 'a', clientSecret: null });
  });

  it('form-decodes the Basic id and secret (RFC 6749 §2.3.1)', () => {
    expect(read(basic('a:b c', 'p+w%d'))).toEqual({
      ok: true,
      clientId: 'a:b c',
      clientSecret: 'p+w%d',
    });
  });

  it('refuses a malformed header or two different client ids', () => {
    expect(read('Basic').ok).toBe(false);
    expect(read(`Basic ${Buffer.from('no-colon').toString('base64')}`).ok).toBe(false);
    expect(read(basic('one', 's'), 'two').ok).toBe(false);
    expect(read(basic('one', 's'), 'one').ok).toBe(true);
  });

  it('refuses two different client ids at the endpoint with 400', async () => {
    const res = await tokenRequest({ ...codeGrant, client_id: 'other' }, basic('dcr_public', 'x'));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_request');
  });
});
