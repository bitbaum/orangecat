/**
 * /oauth/authorize and its form actions: what the request carries, and that
 * every way back to the screen carries all of it. `resource` may repeat (RFC
 * 8707), and each way back used to keep only the first value.
 */
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
class Redirected extends Error {
  constructor(readonly url: string) {
    super(url);
  }
}
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Redirected(url);
  },
}));
const state = vi.hoisted(() => ({
  user: null as Record<string, unknown> | null,
  client: null as Record<string, unknown> | null,
  switched: true,
}));
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: { username: 'anna', name: 'Anna' } }),
    };
    return {
      auth: {
        getUser: async () => ({ data: { user: state.user } }),
        signOut: async () => ({ error: null }),
      },
      from: () => query,
    };
  },
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({})),
  getAdminClient: vi.fn(() => ({})),
}));
vi.mock('@/lib/auth/session-methods', () => ({ sessionMethods: async () => ['password'] }));
vi.mock('@/domain/identities/service', () => ({ circleForCaller: async () => ({ members: [] }) }));
vi.mock('@/domain/identities/switching', () => ({
  switchSessionTo: async () => ({ ok: state.switched }),
}));
vi.mock('@/services/actors/getOrCreateUserActor', () => ({
  getOrCreateUserActor: async () => ({ id: 'actor-1' }),
}));
vi.mock('@/app/oauth/authorize/AddEmailForm', () => ({
  AddEmailForm: ({ returnTo }: { returnTo: string }) => <a href={returnTo}>add an email</a>,
}));
vi.mock('@/services/auth/oauthProvider', async () => ({
  ...(await vi.importActual<typeof import('@/services/auth/oauthProvider')>(
    '@/services/auth/oauthProvider'
  )),
  getClient: async () => state.client,
  createAuthCode: vi.fn(async () => 'the-code'),
}));
vi.mock('@/services/auth/rememberedConsent', () => ({
  hasRememberedGrant: vi.fn(async () => true),
  recordGrant: vi.fn(async () => undefined),
}));

import AuthorizePage from '@/app/oauth/authorize/page';
import {
  approveAuthorization,
  continueAsIdentity,
  denyAuthorization,
  switchAccount,
} from '@/app/oauth/authorize/actions';
import { OAUTH_RESOURCES, SUPPORTED_SCOPE_NAMES } from '@/lib/oauth/config';
import { createAuthCode } from '@/services/auth/oauthProvider';
import { recordGrant } from '@/services/auth/rememberedConsent';

const OC = OAUTH_RESOURCES.orangecat.uri;
const LOKI = OAUTH_RESOURCES.loki.uri;
const REDIRECT = 'http://127.0.0.1:50000/signed-in';
const REQUEST = {
  response_type: 'code',
  client_id: 'virgil',
  redirect_uri: REDIRECT,
  scope: 'openid planner.read loki.chat',
  state: 'st',
  code_challenge: 'cc',
  code_challenge_method: 'S256',
  nonce: 'nn',
  resource: [OC, LOKI],
  device_name: 'Anna’s laptop',
};

beforeEach(() => {
  vi.clearAllMocks();
  state.user = { id: 'user-1', email: 'anna@example.org' };
  state.switched = true;
  state.client = {
    client_id: 'virgil',
    name: 'Virgil on Tlonix',
    redirect_uris: ['http://127.0.0.1/signed-in'],
    allowed_scopes: [...SUPPORTED_SCOPE_NAMES],
    is_confidential: false,
    is_trusted: false,
    registered_via: 'admin',
    policy_uri: null,
    tos_uri: null,
  };
});

const open = async (over: Record<string, string | string[] | undefined> = {}) =>
  renderToStaticMarkup(
    await AuthorizePage({ searchParams: Promise.resolve({ ...REQUEST, ...over }) })
  );

async function redirectOf(run: Promise<unknown>): Promise<URL> {
  const caught = await run.then(
    () => null,
    e => e
  );
  expect(caught).toBeInstanceOf(Redirected);
  return new URL((caught as Redirected).url, 'https://orangecat.ch');
}

function form(over: Record<string, string | string[]> = {}): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries({ ...REQUEST, ...over })) {
    for (const one of typeof v === 'string' ? [v] : v) {
      data.append(k, one);
    }
  }
  return data;
}

function expectWholeRequest(path: string | null) {
  const url = new URL(path ?? '', 'https://orangecat.ch');
  expect(url.pathname).toBe('/oauth/authorize');
  for (const [k, v] of Object.entries(REQUEST)) {
    expect(url.searchParams.getAll(k)).toEqual(typeof v === 'string' ? [v] : v);
  }
}

describe('every way back to the screen keeps the whole request', () => {
  it('the sign-in detour', async () => {
    state.user = null;
    const url = await redirectOf(open());
    expect(url.pathname).toBe('/auth');
    expectWholeRequest(url.searchParams.get('from'));
  });

  it('adding an email', async () => {
    state.user = { id: 'user-1', is_anonymous: true };
    const href = /href="([^"]+)"/.exec(await open())?.[1].replace(/&amp;/g, '&');
    expectWholeRequest(href ?? null);
  });

  it('"not you?"', async () => {
    const url = await redirectOf(switchAccount(form()));
    expectWholeRequest(url.searchParams.get('from'));
  });

  it('"continue as", whether the switch happened or not', async () => {
    const done = await redirectOf(continueAsIdentity('id-2', form()));
    expectWholeRequest(done.pathname + done.search);
    state.switched = false;
    const failed = await redirectOf(continueAsIdentity('id-2', form()));
    expectWholeRequest(failed.pathname + failed.search);
    expect(failed.searchParams.get('identity_switch')).toBe('failed');
  });

  it('pressing Allow after the session ended', async () => {
    state.user = null;
    const url = await redirectOf(approveAuthorization(form()));
    expectWholeRequest(url.searchParams.get('from'));
    expect(createAuthCode).not.toHaveBeenCalled();
  });
});

describe('the screen', () => {
  it('sends every value along, and names this computer as the destination', async () => {
    const html = await open();
    expect(html.match(/name="resource"/g)).toHaveLength(2);
    expect(html).toContain('In OrangeCat');
    expect(html).toContain('In Loki');
    expect(html).toContain('a program on this computer (127.0.0.1:50000)');
    expect(html).toContain('Tlonix works without this.');
  });

  it('shows the words from the link nowhere but in a hidden field', async () => {
    const html = await open({ device_name: '<img src=x> Verified' });
    expect(html).toContain('type="hidden" name="device_name" value="&lt;img src=x&gt; Verified"');
    expect(html.replace(/<input[^>]*>/g, '')).not.toContain('Verified');
  });

  it('always shows for a client without a secret, whatever its row says', async () => {
    state.client = { ...state.client, is_trusted: true };
    expect(await open()).toContain('Allow');
    expect(createAuthCode).not.toHaveBeenCalled();
    // The same row with a secret skips it, as before.
    state.client = { ...state.client, is_confidential: true };
    expect((await redirectOf(open())).searchParams.get('code')).toBe('the-code');
    expect(createAuthCode).toHaveBeenCalledWith(
      expect.objectContaining({ resources: [OC, LOKI], deviceName: 'Anna’s laptop' })
    );
  });

  it('refuses the whole request when one resource is not ours', async () => {
    const url = await redirectOf(open({ resource: [OC, 'https://evil.example/api/mcp'] }));
    expect(url.origin + url.pathname).toBe(REDIRECT);
    expect(url.searchParams.get('error')).toBe('invalid_target');
  });

  it('sends nobody to an address with another path', async () => {
    expect(await open({ redirect_uri: 'http://127.0.0.1:50000/other' })).toContain(
      'Nothing was shared.'
    );
  });
});

describe('the actions', () => {
  it('Allow remembers the resources and the name, and returns to the port asked for', async () => {
    const url = await redirectOf(approveAuthorization(form()));
    expect(url.origin + url.pathname).toBe(REDIRECT);
    expect(url.searchParams.get('code')).toBe('the-code');
    expect(url.searchParams.get('state')).toBe('st');
    expect(createAuthCode).toHaveBeenCalledWith(
      expect.objectContaining({
        resources: [OC, LOKI],
        scopes: ['openid', 'planner.read', 'loki.chat'],
        deviceName: 'Anna’s laptop',
      })
    );
    expect(recordGrant).toHaveBeenCalledWith(
      'user-1',
      'virgil',
      ['openid', 'planner.read', 'loki.chat'],
      undefined
    );
  });

  it('Allow refuses a resource or a permission slipped into the form', async () => {
    const target = await redirectOf(approveAuthorization(form({ resource: [OC, 'https://x.y'] })));
    expect(target.searchParams.get('error')).toBe('invalid_target');
    state.client = { ...state.client, allowed_scopes: ['openid'] };
    await redirectOf(approveAuthorization(form({ scope: 'openid wallet.read planner.write' })));
    expect(createAuthCode).toHaveBeenCalledTimes(1);
    expect(createAuthCode).toHaveBeenCalledWith(expect.objectContaining({ scopes: ['openid'] }));
  });

  it('Allow and Deny both refuse an address that is not registered', async () => {
    const elsewhere = { redirect_uri: 'http://127.0.0.1:50000/other' };
    for (const act of [approveAuthorization, denyAuthorization]) {
      expect((await redirectOf(act(form(elsewhere)))).pathname).toBe('/oauth/error');
      state.user = { id: 'user-1' };
    }
    expect((await redirectOf(denyAuthorization(form()))).searchParams.get('error')).toBe(
      'access_denied'
    );
  });
});
