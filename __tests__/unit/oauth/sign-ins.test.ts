/**
 * Each computer is its own sign-in, through the real token and revoke
 * endpoints: a code becomes a sign-in, a renewal replaces its token, a lost
 * answer loses nobody, and a copied token ends the sign-in.
 *
 * The database is in memory and pauses before every answer
 * (test-utils/fakeOAuthDb.ts), so "two calls at once" is two calls at once.
 */
import { createHash } from 'node:crypto';
import { decodeJwt, generateKeyPair } from 'jose';
import { FakeOAuthDb, type OAuthRow } from '../../../test-utils/fakeOAuthDb';

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: ResponseInit) => Response.json(body, init),
  },
}));
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/oauth/keys', async () => {
  const { privateKey } = await generateKeyPair('RS256');
  return { getSigningKey: async () => ({ privateKey, kid: 'test-kid' }) };
});
const { holder } = vi.hoisted(() => ({ holder: { db: null as unknown } }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => holder.db }));

import { POST as tokenEndpoint } from '@/app/oauth/token/route';
import { POST as revokeEndpoint } from '@/app/oauth/revoke/route';
import { OAUTH_RESOURCES, OAUTH_TTL } from '@/lib/oauth/config';
import { createAuthCode } from '@/services/auth/oauthProvider';
import { recordGrant } from '@/services/auth/rememberedConsent';
import {
  listConnectedApps,
  revokeAllConnectedApps,
  revokeConnectedApp,
} from '@/services/auth/connectedApps';
import {
  cleanDeviceName,
  endSignIns,
  renameSignIn,
  renewalTurn,
  type SignInToken,
} from '@/services/auth/signIns';

const OC = OAUTH_RESOURCES.orangecat.uri;
const LOKI = OAUTH_RESOURCES.loki.uri;
const VERIFIER = 'v'.repeat(50);
const REDIRECT = 'http://127.0.0.1:50000/signed-in';
const DAY = 86_400_000;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

let db: FakeOAuthDb;

beforeEach(() => {
  db = new FakeOAuthDb();
  holder.db = db;
  const client = (id: string, over: OAuthRow = {}) => ({
    client_id: id,
    name: id,
    is_confidential: false,
    is_trusted: false,
    registered_via: 'admin',
    client_secret_hash: null,
    disabled_at: null,
    ...over,
  });
  db.tables.oauth_clients = [
    client('virgil'),
    client('dcr_x', { registered_via: 'dcr' }),
    client('solon', { is_confidential: true, client_secret_hash: sha256('s3cret') }),
  ];
});

interface Answer {
  status: number;
  access_token?: string;
  refresh_token?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

async function post(
  endpoint: typeof tokenEndpoint,
  form: Record<string, string> | Array<[string, string]>
): Promise<Answer> {
  const res = await endpoint(
    new Request('https://orangecat.ch/oauth', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
    }) as never
  );
  const body = await res.text();
  return { status: res.status, ...(body ? JSON.parse(body) : {}) };
}

/** Sign in as the browser would leave it, and redeem the code. */
async function signIn(
  opts: {
    client?: string;
    device?: string;
    scopes?: string[];
    resources?: string[];
    resource?: string;
    user?: string;
  } = {}
): Promise<Answer> {
  const client = opts.client ?? 'virgil';
  const code = await createAuthCode({
    clientId: client,
    actorId: `actor-of-${opts.user ?? 'anna'}`,
    userId: opts.user ?? 'anna',
    redirectUri: REDIRECT,
    scopes: opts.scopes ?? ['openid'],
    codeChallenge: createHash('sha256').update(VERIFIER).digest('base64url'),
    codeChallengeMethod: 'S256',
    resources: opts.resources,
    deviceName: opts.device,
  });
  return redeem(code, client, opts.resource);
}

const redeem = (code: string, client: string, resource?: string) =>
  post(tokenEndpoint, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT,
    code_verifier: VERIFIER,
    client_id: client,
    ...(client === 'solon' ? { client_secret: 's3cret' } : {}),
    ...(resource ? { resource } : {}),
  });

const renew = (token: string | undefined, over: Record<string, string> = {}) =>
  post(tokenEndpoint, {
    grant_type: 'refresh_token',
    refresh_token: token ?? '',
    client_id: 'virgil',
    ...over,
  });

const signIns = () => db.rows('oauth_sign_ins');
const tokenRow = (token: string | undefined) =>
  db.rows('oauth_refresh_tokens').find(r => r.token_hash === sha256(token ?? ''))!;

/** The tokens that would still be renewed as the current one: never more than one. */
const current = () =>
  db.rows('oauth_refresh_tokens').filter(t => {
    const s = signIns().find(row => row.id === t.sign_in_id);
    return s && !s.ended_at && s.turn === t.turn && !t.revoked_at;
  });

describe('signing in', () => {
  it('records the sign-in of a program with the name the person gave the computer', async () => {
    const answer = await signIn({ device: '  Anna’s\u202E laptop\n', resources: [OC] });
    expect(answer.status).toBe(200);
    expect(signIns()).toHaveLength(1);
    expect(signIns()[0]).toMatchObject({
      user_id: 'anna',
      actor_id: 'actor-of-anna',
      client_id: 'virgil',
      device_name: 'Anna’s laptop',
      scopes: ['openid'],
      resources: [OC],
      ended_at: null,
    });
    expect(tokenRow(answer.refresh_token)).toMatchObject({ sign_in_id: signIns()[0].id, turn: 0 });
  });

  it('calls it "A computer" when the program sent no name', async () => {
    await signIn();
    expect(signIns()[0].device_name).toBe('A computer');
  });

  it('records none for a client that keeps a secret', async () => {
    const answer = await signIn({ client: 'solon' });
    expect(answer.refresh_token).toBeTruthy();
    expect(signIns()).toHaveLength(0);
    expect(tokenRow(answer.refresh_token).sign_in_id).toBeNull();
  });

  it('hands out nothing when the sign-in cannot be recorded', async () => {
    db.failing = 'insert oauth_sign_ins';
    const answer = await signIn();
    expect(answer).toMatchObject({ status: 500, error: 'server_error' });
    expect(answer.access_token).toBeUndefined();
  });

  it('lasts 180 days for our own program and 30 for every other client', async () => {
    const days = (a: Answer) =>
      Math.round(
        (new Date(tokenRow(a.refresh_token).expires_at as string).getTime() - Date.now()) / DAY
      );
    const first = await signIn();
    expect(days(first)).toBe(180);
    expect(days(await renew(first.refresh_token))).toBe(180);
    expect(days(await signIn({ client: 'dcr_x' }))).toBe(30);
    expect(days(await signIn({ client: 'solon' }))).toBe(30);
    expect(OAUTH_TTL.refreshToken).toBe(30 * 86_400);
  });
});

describe('cleanDeviceName', () => {
  it.each([
    [undefined, 'A computer'],
    [' \u200b\n ', 'A computer'],
    ['<b>Laptop</b>', '<b>Laptop</b>'], // text, never markup: React escapes it
    ['Kitchen\u202Egnp', 'Kitchen gnp'],
    ['half \ud83d emoji', 'half emoji'],
  ])('%j becomes %j', (raw, clean) => {
    expect(cleanDeviceName(raw)).toBe(clean);
  });

  it('keeps 60 characters and never half of one', () => {
    expect(cleanDeviceName('x'.repeat(80))).toHaveLength(60);
    expect(Array.from(cleanDeviceName('💻'.repeat(80)))).toHaveLength(60);
  });
});

describe('renewal', () => {
  /**
   * T0 is the token of the sign-in; each step presents one and names the token
   * it gets T1, T2, … in order of issue. `no` is a refusal.
   */
  const cases: Array<{
    name: string;
    steps: Array<[present: string, answer: 'new' | 'no']>;
    ended: boolean;
  }> = [
    {
      name: 'the current token is replaced, each time',
      steps: [
        ['T0', 'new'],
        ['T1', 'new'],
        ['T2', 'new'],
      ],
      ended: false,
    },
    {
      name: 'the answer was lost: the old token gets a fresh one',
      steps: [
        ['T0', 'new'],
        ['T0', 'new'],
        ['T2', 'new'],
      ],
      ended: false,
    },
    {
      name: 'the answer was lost three times in a row',
      steps: [
        ['T0', 'new'],
        ['T0', 'new'],
        ['T0', 'new'],
        ['T3', 'new'],
      ],
      ended: false,
    },
    {
      name: 'a token replaced before anybody used it: two programs hold this sign-in',
      steps: [
        ['T0', 'new'],
        ['T0', 'new'], // whoever sent this never received T1
        ['T1', 'no'], // and this one did
        ['T2', 'no'],
      ],
      ended: true,
    },
    {
      name: 'a thief and the person renewing in turn: seen at the third call',
      steps: [
        ['T0', 'new'], // the thief, with a copy of T0
        ['T0', 'new'], // the person, whose program reads it as a lost answer
        ['T1', 'no'], // the thief again
        ['T2', 'no'],
      ],
      ended: true,
    },
    {
      name: 'a copy: the old token comes back after a newer one was used',
      steps: [
        ['T0', 'new'],
        ['T1', 'new'],
        ['T0', 'no'],
        ['T2', 'no'], // the current one is refused too: the sign-in is over
      ],
      ended: true,
    },
    {
      name: 'a copy: the oldest comes back after a lost answer was made good',
      steps: [
        ['T0', 'new'],
        ['T0', 'new'],
        ['T2', 'new'],
        ['T0', 'no'],
        ['T3', 'no'],
      ],
      ended: true,
    },
    {
      name: 'a thief renews first: the person’s next renewal ends it for both',
      steps: [
        ['T0', 'new'], // the thief, with a copy of T0
        ['T1', 'new'], // the thief goes on
        ['T0', 'no'], // the person
        ['T2', 'no'], // the thief
      ],
      ended: true,
    },
  ];

  it.each(cases)('$name', async ({ steps, ended }) => {
    const tokens = [(await signIn()).refresh_token];
    for (const [present, expected] of steps) {
      const answer = await renew(tokens[Number(present.slice(1))]);
      if (expected === 'new') {
        expect(answer.status).toBe(200);
        expect(tokens).not.toContain(answer.refresh_token);
        tokens.push(answer.refresh_token);
        expect(current()).toHaveLength(1);
      } else {
        expect(answer).toMatchObject({ status: 400, error: 'invalid_grant' });
        expect(answer.access_token).toBeUndefined();
      }
    }
    expect(!!signIns()[0].ended_at).toBe(ended);
    expect(current()).toHaveLength(ended ? 0 : 1);
  });

  it('still answers a lost renewal days later, and not after the token itself ran out', async () => {
    const { refresh_token: first } = await signIn();
    await renew(first);
    tokenRow(first).revoked_at = new Date(Date.now() - 9 * DAY).toISOString();
    expect((await renew(first)).status).toBe(200);
    tokenRow(first).expires_at = new Date(Date.now() - 1000).toISOString();
    expect((await renew(first)).error).toBe('invalid_grant');
  });

  it('two calls at once with the current token: one gets a token, one is refused', async () => {
    const { refresh_token: first } = await signIn();
    const answers = await Promise.all([renew(first), renew(first)]);
    expect(answers.map(a => a.status).sort()).toEqual([200, 400]);
    expect(current()).toHaveLength(1);
    const winner = answers.find(a => a.status === 200)!;
    expect(current()[0].token_hash).toBe(sha256(winner.refresh_token!));
    // Refused is not ended: it was the same program asking twice.
    expect(signIns()[0].ended_at).toBeNull();
    expect((await renew(winner.refresh_token)).status).toBe(200);
  });

  it('a second call that read the token just before the first one used it ends nothing', async () => {
    const { refresh_token: first } = await signIn();
    const asReadBefore = { ...tokenRow(first) }; // not used yet
    await renew(first);
    expect(await renewalTurn(asReadBefore as unknown as SignInToken)).toBe(1);
    expect(signIns()[0].ended_at).toBeNull();
  });

  it('two calls at once after a lost answer: one token at most', async () => {
    const { refresh_token: first } = await signIn();
    await renew(first);
    const answers = await Promise.all([renew(first), renew(first), renew(first)]);
    expect(answers.filter(a => a.status === 200)).toHaveLength(1);
    expect(current()).toHaveLength(1);
  });

  it('an old and the current token at once: one token at most', async () => {
    const { refresh_token: first } = await signIn();
    const { refresh_token: second } = await renew(first);
    const answers = await Promise.all([renew(first), renew(second)]);
    expect(answers.filter(a => a.status === 200).length).toBeLessThanOrEqual(1);
    expect(current().length).toBeLessThanOrEqual(1);
  });

  it('a removal that lands during a renewal wins', async () => {
    const { refresh_token: first } = await signIn();
    const [answer] = await Promise.all([
      renew(first),
      endSignIns({ id: signIns()[0].id as string, userId: 'anna' }),
    ]);
    expect(current()).toHaveLength(0);
    expect((await renew(answer.refresh_token ?? first)).error).toBe('invalid_grant');
  });

  it('refuses when the database does not answer, and ends nothing', async () => {
    const { refresh_token: first } = await signIn();
    for (const failure of [
      'select oauth_sign_ins',
      'update oauth_sign_ins',
      'update oauth_refresh_tokens',
    ]) {
      db.failing = failure;
      expect((await renew(first)).status).toBe(400);
    }
    db.failing = null;
    expect(signIns()[0].ended_at).toBeNull();
    expect((await renew(first)).status).toBe(200);
  });

  it('a new token that could not be stored loses nobody: the old one is renewed again', async () => {
    const { refresh_token: first } = await signIn();
    db.failing = 'insert oauth_refresh_tokens';
    expect((await renew(first)).refresh_token).toBeUndefined();
    db.failing = null;
    expect((await renew(first)).refresh_token).toBeTruthy();
  });

  it('refuses another client’s token without touching the sign-in', async () => {
    const { refresh_token: first } = await signIn();
    expect((await renew(first, { client_id: 'dcr_x' })).error).toBe('invalid_grant');
    expect((await renew(first)).status).toBe(200);
  });

  it('a token from before sign-ins were recorded is replaced once and then refused, as before', async () => {
    db.rows('oauth_refresh_tokens').push({
      id: 'old',
      token_hash: sha256('old-token'),
      client_id: 'dcr_x',
      actor_id: 'actor-of-anna',
      user_id: 'anna',
      scopes: ['openid'],
      resource: LOKI,
      expires_at: new Date(Date.now() + DAY).toISOString(),
      revoked_at: null,
    });
    const renewed = await renew('old-token', { client_id: 'dcr_x' });
    expect(renewed.status).toBe(200);
    expect(decodeJwt(renewed.access_token!).aud).toBe(LOKI);
    expect(signIns()).toHaveLength(0);
    expect((await renew('old-token', { client_id: 'dcr_x' })).error).toBe('invalid_grant');
    expect((await renew(renewed.refresh_token, { client_id: 'dcr_x' })).status).toBe(200);
  });
});

describe('several resources in one sign-in', () => {
  const scopes = ['openid', 'planner.read', 'loki.chat'];
  const both = { scopes, resources: [OC, LOKI] };

  it('gives each token one audience and only that resource’s permissions', async () => {
    const first = await signIn({ ...both, resource: OC });
    expect(decodeJwt(first.access_token!)).toMatchObject({
      aud: OC,
      scope: 'openid planner.read',
    });
    expect(first.scope).toBe('openid planner.read');
    const second = await renew(first.refresh_token, { resource: LOKI });
    expect(decodeJwt(second.access_token!)).toMatchObject({ aud: LOKI, scope: 'openid loki.chat' });
    // The set survives renewal: back to the first.
    const third = await renew(second.refresh_token, { resource: OC });
    expect(decodeJwt(third.access_token!).scope).toBe('openid planner.read');
  });

  it('says which to name when the call names none, and uses nothing up', async () => {
    const code = await createAuthCode({
      clientId: 'virgil',
      actorId: 'a',
      userId: 'anna',
      redirectUri: REDIRECT,
      codeChallenge: createHash('sha256').update(VERIFIER).digest('base64url'),
      codeChallengeMethod: 'S256',
      ...both,
    });
    const refused = await redeem(code, 'virgil');
    expect(refused).toMatchObject({ status: 400, error: 'invalid_target' });
    expect(refused.error_description).toContain(OC);
    expect(refused.error_description).toContain(LOKI);
    const first = await redeem(code, 'virgil', LOKI);
    expect(first.status).toBe(200);
    expect((await renew(first.refresh_token)).error).toBe('invalid_target');
    expect((await renew(first.refresh_token, { resource: OC })).status).toBe(200);
  });

  it('refuses two resources in one token call, and one the sign-in does not cover', async () => {
    const { refresh_token: token } = await signIn({ ...both, resource: OC });
    const twice = await post(tokenEndpoint, [
      ['grant_type', 'refresh_token'],
      ['refresh_token', token!],
      ['client_id', 'virgil'],
      ['resource', OC],
      ['resource', LOKI],
    ]);
    expect(twice.error).toBe('invalid_target');
    const one = await signIn({ scopes, resources: [OC] });
    expect((await renew(one.refresh_token, { resource: LOKI })).error).toBe('invalid_target');
  });

  it('with one resource or none, a call may name nothing, as before', async () => {
    const one = await signIn({ scopes, resources: [OC] });
    expect(decodeJwt(one.access_token!)).toMatchObject({ aud: OC, scope: scopes.join(' ') });
    expect(tokenRow(one.refresh_token)).toMatchObject({ resource: OC, resources: [OC] });
    const none = await signIn({ scopes });
    expect(decodeJwt(none.access_token!).aud).toBe('virgil');
  });
});

describe('POST /oauth/revoke', () => {
  const revoke = (token: string, over: Record<string, string> = {}) =>
    post(revokeEndpoint, { token, client_id: 'virgil', ...over });

  it('ends the sign-in, whichever of its tokens is given back, and no other', async () => {
    const laptop = await signIn({ device: 'Laptop' });
    const home = await signIn({ device: 'Home' });
    const newer = await renew(laptop.refresh_token);
    expect((await revoke(laptop.refresh_token!)).status).toBe(200);
    expect((await renew(newer.refresh_token)).error).toBe('invalid_grant');
    expect((await renew(home.refresh_token)).status).toBe(200);
  });

  it('answers 200 for a token that is unknown or already given back', async () => {
    const { refresh_token: token } = await signIn();
    expect((await revoke('never-heard-of-it')).status).toBe(200);
    expect((await revoke('a.b.c')).status).toBe(200);
    expect((await revoke(token!, { token_type_hint: 'access_token' })).status).toBe(200);
    expect((await revoke(token!)).status).toBe(200);
  });

  it('says an access token cannot be revoked', async () => {
    const { access_token: token } = await signIn();
    expect(await revoke(token!, { token_type_hint: 'refresh_token' })).toMatchObject({
      status: 400,
      error: 'unsupported_token_type',
    });
  });

  it('needs the secret of a client that has one, and then ends that one token', async () => {
    const { refresh_token: token } = await signIn({ client: 'solon' });
    expect((await revoke(token!, { client_id: 'solon' })).status).toBe(401);
    expect(tokenRow(token).revoked_at).toBeNull();
    const ok = await revoke(token!, { client_id: 'solon', client_secret: 's3cret' });
    expect(ok.status).toBe(200);
    expect(tokenRow(token).revoked_at).toBeTruthy();
  });

  it('does not end another client’s token, and says so', async () => {
    const { refresh_token: token } = await signIn();
    expect((await revoke(token!, { client_id: 'dcr_x' })).error).toBe('invalid_grant');
    expect((await renew(token)).status).toBe(200);
  });

  it('never says it worked when it did not', async () => {
    const { refresh_token: token } = await signIn();
    db.failing = 'update oauth_sign_ins';
    expect(await revoke(token!)).toMatchObject({ status: 503, error: 'server_error' });
  });

  it('asks for the token, and for a client it knows', async () => {
    expect((await post(revokeEndpoint, { client_id: 'virgil' })).error).toBe('invalid_request');
    expect((await revoke('x', { client_id: 'nobody' })).status).toBe(401);
  });
});

describe('in Settings', () => {
  it('lists each computer by name, last used first, and counts them as sessions', async () => {
    await signIn({ device: 'Laptop' });
    await signIn({ device: 'Home' });
    await signIn({ device: 'Somebody else', user: 'ben' });
    signIns()[0].last_used_at = new Date(Date.now() - 100 * DAY).toISOString();
    const [app] = await listConnectedApps('anna');
    expect(app.signIns.map(s => s.deviceName)).toEqual(['Home', 'Laptop']);
    expect(app.liveSessions).toBe(2);
    expect(app.lastUsedAt).toBe(signIns()[1].last_used_at);
  });

  it('leaves out one that ran out by itself', async () => {
    await signIn({ device: 'In a drawer' });
    signIns()[0].last_used_at = new Date(Date.now() - 181 * DAY).toISOString();
    await signIn({ device: 'Laptop' });
    const [app] = await listConnectedApps('anna');
    expect(app.signIns.map(s => s.deviceName)).toEqual(['Laptop']);
  });

  it('renames only the person’s own', async () => {
    await signIn({ device: 'Laptop' });
    const id = signIns()[0].id as string;
    expect(await renameSignIn('ben', id, 'Mine now')).toBe(false);
    expect(await renameSignIn('anna', id, 'Work\u202E laptop')).toBe(true);
    expect(signIns()[0].device_name).toBe('Work laptop');
  });

  it('removes only the person’s own, and that one at once', async () => {
    const laptop = await signIn({ device: 'Laptop' });
    const home = await signIn({ device: 'Home' });
    const id = signIns()[0].id as string;
    expect(await endSignIns({ id, userId: 'ben' })).toBe(0);
    expect(await endSignIns({ id, userId: 'anna' })).toBe(1);
    expect((await renew(laptop.refresh_token)).error).toBe('invalid_grant');
    expect((await renew(home.refresh_token)).status).toBe(200);
  });

  it('refuses to end anything on a filter with a hole in it', async () => {
    await signIn();
    await expect(endSignIns({ userId: '' })).rejects.toThrow();
    await expect(endSignIns({} as never)).rejects.toThrow();
    expect(signIns()[0].ended_at).toBeNull();
  });
});

describe('ending all of them', () => {
  it('removing the app ends its sign-ins, and only that app’s and that person’s', async () => {
    const mine = await signIn();
    const otherApp = await signIn({ client: 'dcr_x' });
    const ben = await signIn({ user: 'ben' });
    expect(await revokeConnectedApp('anna', 'virgil')).toMatchObject({ revoked: true });
    expect((await renew(mine.refresh_token)).error).toBe('invalid_grant');
    expect((await renew(otherApp.refresh_token, { client_id: 'dcr_x' })).status).toBe(200);
    expect((await renew(ben.refresh_token)).status).toBe(200);
  });

  it('signing out everywhere ends every one, before it touches a token', async () => {
    const a = await signIn();
    const b = await signIn({ client: 'dcr_x' });
    db.writes = [];
    await revokeAllConnectedApps('anna', { forgetConsents: false });
    // A revoked token of an open sign-in would read as a lost answer.
    expect(db.writes[0]).toBe('update oauth_sign_ins');
    expect((await renew(a.refresh_token)).error).toBe('invalid_grant');
    expect((await renew(b.refresh_token, { client_id: 'dcr_x' })).error).toBe('invalid_grant');
    expect(signIns()).toHaveLength(2);
  });

  it('deleting the account or handing it over also removes the names of the computers', async () => {
    const mine = await signIn({ device: 'Anna’s laptop' });
    await signIn({ user: 'ben' });
    await revokeAllConnectedApps('anna', { forgetConsents: true });
    expect(signIns().map(s => s.user_id)).toEqual(['ben']);
    expect((await renew(mine.refresh_token)).error).toBe('invalid_grant');
  });
});

describe('what the person agreed to', () => {
  const grant = () => db.rows('oauth_user_grants').find(g => g.client_id === 'virgil');

  it('grows by the new permissions, and forgets none', async () => {
    await recordGrant('anna', 'virgil', ['openid', 'planner.read']);
    await recordGrant('anna', 'virgil', ['openid', 'loki.chat']);
    expect(grant()?.scopes).toEqual(['openid', 'planner.read', 'loki.chat']);
  });

  it('is kept per app and per person', async () => {
    await recordGrant('anna', 'dcr_x', ['wallet.read']);
    await recordGrant('ben', 'virgil', ['bots.run']);
    await recordGrant('anna', 'virgil', ['openid']);
    expect(
      db.rows('oauth_user_grants').find(g => g.user_id === 'anna' && g.client_id === 'virgil')
    ).toMatchObject({ scopes: ['openid'] });
  });
});
