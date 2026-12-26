/**
 * Signing in at an MCP server instead of pasting a token. A stand-in server
 * answers the way the specifications say one does; what is held here is our
 * side of that conversation: what we ask, what we send the person off with,
 * what we refuse, and that a sign-in started by one person is not finished
 * by another.
 */
import { createHash } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => ({
  inserted: [] as Array<Record<string, unknown>>,
  updated: [] as Array<Record<string, unknown>>,
  rows: [] as Array<Record<string, unknown>>,
  tools: null as null | string,
}));

vi.mock('@/lib/crypto/webhookSecretCipher', () => ({
  encryptWebhookSecret: (v: string) => Buffer.from(`sealed:${v}`),
  decryptWebhookSecret: (b: Buffer) => {
    const v = b.toString();
    if (!v.startsWith('sealed:')) {
      throw new Error('not ours');
    }
    return v.slice(7);
  },
}));
vi.mock('@bitbaum/ai-kit/mcp', () => ({
  McpClient: class {
    constructor(private readonly o: { token?: string }) {}
    async listTools() {
      held.tools = this.o.token ?? null;
      return [{ name: 'search', description: 'Find notes', inputSchema: {} }];
    }
  },
}));

import {
  authorizeUrl,
  discoverSignIn,
  exchangeCode,
  newPkce,
  readTokens,
  refreshAccess,
  registerClient,
  signInCallbackUrl,
} from '@/services/connections/sign-in';
import { beginSignIn, finishSignIn } from '@/services/connections/sign-in-flow';
import { tokenOf } from '@/services/connections/store';

const MCP = 'https://notes.example/mcp';
const AS = 'https://login.example';
const meta = {
  issuer: AS,
  authorization_endpoint: `${AS}/authorize`,
  token_endpoint: `${AS}/token`,
  registration_endpoint: `${AS}/register`,
  code_challenge_methods_supported: ['S256'],
};

type Call = { url: string; method: string; body: string };
/** A stand-in for the two servers: fixed answers by address, every request recorded. */
function servers(answers: Record<string, unknown>) {
  const calls: Call[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method ?? 'GET', body: String(init?.body ?? '') });
    const answer = answers[url];
    return answer === undefined
      ? new Response('not found', { status: 404 })
      : new Response(JSON.stringify(answer), { status: 200 });
  }) as typeof fetch;
  return { fetcher, calls };
}

const usual = (more: Record<string, unknown> = {}) =>
  servers({
    'https://notes.example/.well-known/oauth-protected-resource/mcp': {
      resource: MCP,
      authorization_servers: [AS],
      scopes_supported: ['notes.read'],
    },
    [`${AS}/.well-known/oauth-authorization-server`]: meta,
    [`${AS}/register`]: { client_id: 'client-1' },
    [`${AS}/token`]: { access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 600 },
    ...more,
  });

const admin = {
  from: () => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order', 'limit']) {
      q[m] = () => q;
    }
    q.insert = (values: Record<string, unknown>) => {
      held.inserted.push(values);
      held.rows.push({ id: 'c1', checked_at: null, ...values });
      return q;
    };
    q.update = (values: Record<string, unknown>) => {
      held.updated.push(values);
      return q;
    };
    q.single = async () => ({ data: held.rows.at(-1) ?? null, error: null });
    q.then = (done: (v: unknown) => unknown) => done({ data: [], error: null });
    return q;
  },
} as never;

beforeEach(() => {
  held.inserted = [];
  held.updated = [];
  held.rows = [];
  held.tools = null;
});

describe('finding out how to sign in', () => {
  it('asks the server who signs people in for it, and that server how', async () => {
    const { fetcher, calls } = usual();
    expect(await discoverSignIn(MCP, fetcher)).toEqual({
      authorizationEndpoint: `${AS}/authorize`,
      tokenEndpoint: `${AS}/token`,
      registrationEndpoint: `${AS}/register`,
      scopes: ['notes.read'],
      resource: MCP,
    });
    expect(calls.every(c => c.url.startsWith('https://'))).toBe(true);
  });

  it('takes the server itself as the one that signs people in when it names nobody', async () => {
    const { fetcher } = servers({
      'https://notes.example/.well-known/oauth-authorization-server': {
        ...meta,
        authorization_endpoint: 'https://notes.example/authorize',
      },
    });
    expect((await discoverSignIn(MCP, fetcher))?.authorizationEndpoint).toBe(
      'https://notes.example/authorize'
    );
  });

  it('follows no server to plain http, a private address, or a sign-in without S256', async () => {
    const bad = [
      { ...meta, token_endpoint: 'http://login.example/token' },
      { ...meta, token_endpoint: 'https://10.0.0.7/token' },
      { ...meta, authorization_endpoint: 'https://localhost/authorize' },
      { ...meta, code_challenge_methods_supported: ['plain'] },
      { ...meta, registration_endpoint: undefined },
    ];
    for (const answer of bad) {
      const { fetcher } = usual({ [`${AS}/.well-known/oauth-authorization-server`]: answer });
      expect(await discoverSignIn(MCP, fetcher)).toBeNull();
    }
    expect(await discoverSignIn('http://notes.example/mcp', usual().fetcher)).toBeNull();
    expect(await discoverSignIn(MCP, servers({}).fetcher)).toBeNull();
  });
});

describe('the sign-in itself', () => {
  const plan = {
    authorizationEndpoint: `${AS}/authorize`,
    tokenEndpoint: `${AS}/token`,
    registrationEndpoint: `${AS}/register`,
    scopes: ['notes.read'],
    resource: MCP,
  };

  it('introduces us as a client with no secret and our one way back', async () => {
    const { fetcher, calls } = usual();
    expect(await registerClient(plan, fetcher)).toEqual({ clientId: 'client-1' });
    const sent = JSON.parse(calls[0].body);
    expect(sent.redirect_uris).toEqual([signInCallbackUrl()]);
    expect(sent.token_endpoint_auth_method).toBe('none');
    expect(new URL(signInCallbackUrl()).pathname).toBe('/api/connections/sign-in/callback');
  });

  it('sends the person off with a challenge only we can answer, and the server named', () => {
    const { verifier, challenge } = newPkce();
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
    const url = new URL(authorizeUrl(plan, { clientId: 'client-1' }, 'state-1', challenge));
    expect(url.origin + url.pathname).toBe(`${AS}/authorize`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: 'client-1',
      redirect_uri: signInCallbackUrl(),
      state: 'state-1',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      resource: MCP,
      scope: 'notes.read',
    });
    expect(url.search).not.toContain(verifier);
  });

  it('turns the code into tokens with the verifier, and renews with the refresh token', async () => {
    const { fetcher, calls } = usual();
    const tokens = await exchangeCode(
      plan,
      { clientId: 'client-1' },
      'code-1',
      'verifier-1',
      fetcher
    );
    expect(tokens).toMatchObject({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    expect(Object.fromEntries(new URLSearchParams(calls[0].body))).toEqual({
      grant_type: 'authorization_code',
      code: 'code-1',
      code_verifier: 'verifier-1',
      redirect_uri: signInCallbackUrl(),
      resource: MCP,
      client_id: 'client-1',
    });
    // A server that sends no new refresh token leaves the old one in use.
    const renewed = await refreshAccess(
      plan,
      { clientId: 'client-1' },
      'refresh-1',
      usual({ [`${AS}/token`]: { access_token: 'access-2', expires_in: 600 } }).fetcher
    );
    expect(renewed).toMatchObject({ accessToken: 'access-2', refreshToken: 'refresh-1' });
  });

  it('reads a refusal, and a token that is not a bearer token, as no tokens', () => {
    expect(readTokens({ error: 'invalid_grant' })).toBeNull();
    expect(readTokens({ access_token: 'a', token_type: 'mac' })).toBeNull();
    expect(readTokens(null)).toBeNull();
    expect(readTokens({ access_token: 'a' }, 1000)).toEqual({
      accessToken: 'a',
      expiresAt: 3_601_000,
    });
  });
});

describe('from the tap to the kept connection', () => {
  const start = () =>
    beginSignIn('ana', { name: 'Notes', url: MCP, from: 'bot-1' }, usual().fetcher, 1_000);
  const stateOf = (url: string) => new URL(url).searchParams.get('state') as string;

  it('hands back where to send the person, and keeps nothing yet', async () => {
    const begun = await start();
    expect(begun?.host).toBe('login.example');
    expect(begun?.url.startsWith(`${AS}/authorize?`)).toBe(true);
    expect(held.inserted).toEqual([]);
  });

  it('says there is no sign-in to follow when the server offers none', async () => {
    expect(await beginSignIn('ana', { name: 'Notes', url: MCP }, servers({}).fetcher)).toBeNull();
  });

  it('keeps the connection, its tokens sealed, when the person comes back with the code', async () => {
    const begun = (await start())!;
    const back = { state: stateOf(begun.url), code: 'code-1', error: null };
    const done = await finishSignIn(admin, 'ana', begun.pending, back, usual().fetcher, 2_000);
    expect(done).toEqual({ outcome: 'connected', from: 'bot-1' });
    expect(held.tools).toBe('access-1');
    const row = held.inserted[0];
    expect(row).toMatchObject({ user_id: 'ana', name: 'Notes', url: MCP });
    expect(String(row.token_encrypted)).not.toContain('access-1');
    expect(String(row.oauth_encrypted)).not.toContain('refresh-1');
  });

  it('finishes nothing for another person, another state, a late return or a no', async () => {
    const begun = (await start())!;
    const state = stateOf(begun.url);
    const f = usual().fetcher;
    const good = { state, code: 'code-1', error: null };
    expect((await finishSignIn(admin, 'ben', begun.pending, good, f, 2_000)).outcome).toBe(
      'failed'
    );
    expect(
      (await finishSignIn(admin, 'ana', begun.pending, { ...good, state: 'other' }, f, 2_000))
        .outcome
    ).toBe('failed');
    expect((await finishSignIn(admin, 'ana', begun.pending, good, f, 700_000)).outcome).toBe(
      'failed'
    );
    expect((await finishSignIn(admin, 'ana', undefined, good, f, 2_000)).outcome).toBe('failed');
    expect((await finishSignIn(admin, 'ana', 'bm90IG91cnM', good, f, 2_000)).outcome).toBe(
      'failed'
    );
    expect(
      (
        await finishSignIn(
          admin,
          'ana',
          begun.pending,
          { state, code: null, error: 'access_denied' },
          f,
          2_000
        )
      ).outcome
    ).toBe('denied');
    expect(held.inserted).toEqual([]);
  });

  it('keeps nothing when the server refuses the code', async () => {
    const begun = (await start())!;
    const refused = usual({ [`${AS}/token`]: { error: 'invalid_grant' } }).fetcher;
    const back = { state: stateOf(begun.url), code: 'code-1', error: null };
    expect((await finishSignIn(admin, 'ana', begun.pending, back, refused, 2_000)).outcome).toBe(
      'failed'
    );
    expect(held.inserted).toEqual([]);
  });
});

describe('the token a call goes out with', () => {
  const seal = (v: string) => Buffer.from(`sealed:${v}`).toString('base64');
  const kept = (expiresAt: number, refreshToken: string | null = 'refresh-1') =>
    seal(
      JSON.stringify({
        client: { clientId: 'client-1' },
        tokenEndpoint: `${AS}/token`,
        resource: MCP,
        ...(refreshToken ? { refreshToken } : {}),
        expiresAt,
      })
    );
  const row = (oauth: string | null) => ({
    id: 'c1',
    token_encrypted: seal('access-1'),
    oauth_encrypted: oauth,
  });
  const renewing = () =>
    usual({
      [`${AS}/token`]: { access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 600 },
    });

  it('is the pasted token, untouched, for a connection without a sign-in', async () => {
    const { fetcher, calls } = renewing();
    expect(await tokenOf(admin, row(null), fetcher, 0)).toBe('access-1');
    expect(calls).toEqual([]);
  });

  it('is the kept one while it has time left', async () => {
    const { fetcher, calls } = renewing();
    expect(await tokenOf(admin, row(kept(1_000_000)), fetcher, 0)).toBe('access-1');
    expect(calls).toEqual([]);
  });

  it('is renewed shortly before it runs out, and the new pair is kept sealed', async () => {
    const { fetcher } = renewing();
    expect(await tokenOf(admin, row(kept(30_000)), fetcher, 0)).toBe('access-2');
    expect(held.updated).toHaveLength(1);
    const stored = held.updated[0];
    expect(Buffer.from(String(stored.token_encrypted), 'base64').toString()).toBe(
      'sealed:access-2'
    );
    expect(Buffer.from(String(stored.oauth_encrypted), 'base64').toString()).toContain('refresh-2');
  });

  it('falls back to the old one when the server will not renew, or there is nothing to renew with', async () => {
    const refused = usual({ [`${AS}/token`]: { error: 'invalid_grant' } }).fetcher;
    expect(await tokenOf(admin, row(kept(30_000)), refused, 0)).toBe('access-1');
    expect(await tokenOf(admin, row(kept(30_000, null)), renewing().fetcher, 0)).toBe('access-1');
    expect(held.updated).toEqual([]);
  });
});
