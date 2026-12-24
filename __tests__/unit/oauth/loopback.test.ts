/**
 * Return addresses. A code sent to the wrong address is a stolen sign-in, so
 * the one freedom given (another port on the person's own computer, RFC 8252
 * §7.3) is pinned from both sides.
 */
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => ({})) }));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clientAllowsRedirect, type OAuthClient } from '@/services/auth/oauthProvider';

const allows = (registered: string, requested: string) =>
  clientAllowsRedirect({ redirect_uris: [registered] } as OAuthClient, requested);

describe('a registered http address on 127.0.0.1 or [::1]', () => {
  it.each([
    ['http://127.0.0.1/signed-in', 'http://127.0.0.1/signed-in'],
    ['http://127.0.0.1/signed-in', 'http://127.0.0.1:49152/signed-in'],
    ['http://127.0.0.1/signed-in', 'http://127.0.0.1:65535/signed-in'],
    ['http://127.0.0.1:6274/cb?a=1', 'http://127.0.0.1:50000/cb?a=1'],
    ['http://[::1]/signed-in', 'http://[::1]:49152/signed-in'],
    ['http://127.0.0.1', 'http://127.0.0.1:3000'],
  ])('%s accepts %s', (registered, requested) => {
    expect(allows(registered, requested)).toBe(true);
  });

  it.each([
    'https://127.0.0.1:49152/signed-in', // scheme
    'http://[::1]:49152/signed-in', // the other address
    'http://localhost:49152/signed-in',
    'http://127.0.0.2:49152/signed-in',
    'http://127.1:49152/signed-in', // parses to 127.0.0.1, and is not written so
    'http://127.0.0.1:49152/other', // path
    'http://127.0.0.1:49152/signed-in/',
    'http://127.0.0.1:49152/a/../signed-in',
    'http://127.0.0.1:49152/signed-in?next=x', // query
    'http://127.0.0.1:49152/signed-in#x',
    'http://127.0.0.1:99999/signed-in', // no such port
    'http://127.0.0.1:0/signed-in',
    'http://127.0.0.1:/signed-in',
    'http://127.0.0.1:80:90/signed-in',
    'http://127.0.0.1.evil.example/signed-in',
    'http://127.0.0.1:80@evil.example/signed-in',
    'http://evil.example@127.0.0.1:80/signed-in',
    'http://127.0.0.1:49152\\@evil.example/signed-in',
    'http://127.0.0.1:49152/signed-in\n',
    '',
  ])('http://127.0.0.1/signed-in refuses %j', requested => {
    expect(allows('http://127.0.0.1/signed-in', requested)).toBe(false);
  });
});

describe('every other registered address stays exact', () => {
  it.each([
    ['https://app.example/cb', 'https://app.example:8443/cb'],
    ['https://127.0.0.1/cb', 'https://127.0.0.1:8443/cb'],
    ['http://localhost:33418/callback', 'http://localhost:33419/callback'],
    ['http://localhost/callback', 'http://127.0.0.1:33419/callback'],
  ])('%s refuses %s', (registered, requested) => {
    expect(allows(registered, registered)).toBe(true);
    expect(allows(registered, requested)).toBe(false);
  });
});

it('the page policy lets the answer to "Allow" go back to the computer', () => {
  const config = readFileSync(join(process.cwd(), 'next.config.js'), 'utf8');
  expect(config).toContain(`"form-action 'self' http://127.0.0.1:* http://localhost:*"`);
});
