/**
 * Addresses somebody else chose: a Lightning address's host, the callback its
 * provider names, a payment's verify link, the relay inside a wallet
 * connection. The server asks them only through the guard, and the guard
 * refuses anything that is not a public address before a connection is opened.
 * No test here touches the network: every refusal is decided before DNS.
 */

import fs from 'fs';
import path from 'path';
import { getPublicJson } from '@/lib/security/public-json';
import { assertPublicRelay, relayRefusal } from '@/lib/security/public-relay';

const NO_ANSWER = { ok: false, status: 0, body: null };

describe('getPublicJson', () => {
  it.each([
    ['plain http', 'http://provider.example/.well-known/lnurlp/a'],
    ['another scheme', 'file:///etc/hostname'],
    ['a name and password in the address', 'https://user:pass@provider.example/a'],
    ['loopback', 'https://127.0.0.1/a'],
    ['loopback, IPv6', 'https://[::1]/a'],
    ['a cloud metadata address', 'https://169.254.169.254/latest/meta-data'],
    ['a private range', 'https://10.0.0.5/a'],
    ['a mapped private address', 'https://[::ffff:192.168.1.1]/a'],
    ['another port', 'https://93.184.216.34:8443/a'],
    ['not an address', 'not a url'],
  ])('refuses %s without asking anything', async (_label, url) => {
    await expect(getPublicJson(url)).resolves.toEqual(NO_ANSWER);
  });
});

describe('the relay of a wallet connection', () => {
  const uri = (relay: string) =>
    `nostr+walletconnect://${'ab'.repeat(32)}?relay=${encodeURIComponent(relay)}&secret=${'cd'.repeat(32)}`;
  const publicName = async () => [{ address: '93.184.216.34' }];
  const privateName = async () => [{ address: '10.0.0.7' }];

  it.each([
    ['an unencrypted relay', 'ws://relay.example'],
    ['an http address', 'https://relay.example'],
    ['loopback', 'wss://127.0.0.1'],
    ['localhost', 'wss://localhost:7777'],
    ['a cloud metadata address', 'wss://169.254.169.254'],
    ['a private range', 'wss://192.168.1.10:4848'],
  ])('refuses %s', async (_label, relay) => {
    await expect(relayRefusal(uri(relay), publicName)).resolves.toEqual(expect.any(String));
  });

  it('refuses a name that points at a private address', async () => {
    await expect(relayRefusal(uri('wss://relay.example'), privateName)).resolves.toMatch(/private/);
  });

  it('refuses when any of several relays is private', async () => {
    const two = `${uri('wss://relay.example')}&relay=${encodeURIComponent('wss://10.0.0.1')}`;
    await expect(relayRefusal(two, publicName)).resolves.toEqual(expect.any(String));
  });

  it('allows a public wss relay', async () => {
    await expect(relayRefusal(uri('wss://relay.example'), publicName)).resolves.toBeNull();
    await expect(relayRefusal(uri('wss://relay.example:4848/v1'), publicName)).resolves.toBeNull();
  });

  it('throws in production, with the words of a connect failure', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    try {
      await expect(assertPublicRelay(uri('wss://127.0.0.1'))).rejects.toThrow(
        /^Failed to connect to NWC relay/
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('leaves a local relay alone outside production', async () => {
    await expect(assertPublicRelay(uri('ws://localhost:7777'))).resolves.toBeUndefined();
  });
});

/**
 * The guard only helps where it is used. These files ask an address a person
 * or a provider chose; none of them may go back to a bare fetch, and every
 * server file that connects a person's wallet checks the relay first.
 */
describe('the guard is used where such an address is asked', () => {
  const read = (rel: string) =>
    fs
      .readFileSync(path.join(process.cwd(), rel), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');

  it.each([
    'src/domain/payments/invoiceGenerationService.ts',
    'src/domain/payments/paymentStatusService.ts',
    'src/domain/wallets/verifyReceive.ts',
  ])('%s asks through getPublicJson and never fetches by itself', rel => {
    const code = read(rel);
    expect(code).toMatch(/getPublicJson\(/);
    expect(code).not.toMatch(/\bfetch\s*\(/);
  });

  it.each([
    'src/domain/payments/sendPaymentService.ts',
    'src/domain/payments/invoiceGenerationService.ts',
    'src/domain/payments/paymentStatusService.ts',
  ])('%s checks the relay before each wallet connection', rel => {
    const code = read(rel);
    const built = code.split('new NWCClient(').length - 1;
    const checked = code.split('await assertPublicRelay(').length - 1;
    expect(built).toBeGreaterThan(0);
    expect(checked).toBe(built);
  });

  it('knows every server file that builds a wallet client', () => {
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          return walk(full);
        }
        return /\.tsx?$/.test(entry.name) ? [full] : [];
      });
    const root = path.join(process.cwd(), 'src');
    const builders = walk(root)
      .filter(full => read(path.relative(process.cwd(), full)).includes('new NWCClient('))
      .map(full => path.relative(process.cwd(), full).split(path.sep).join('/'))
      .sort();
    expect(builders).toEqual([
      // The browser's own test of a connection the person just pasted.
      'src/components/nostr/useNostrConnectionCard.ts',
      'src/domain/payments/invoiceGenerationService.ts',
      'src/domain/payments/paymentStatusService.ts',
      'src/domain/payments/sendPaymentService.ts',
      // The platform's own wallet, from the server's configuration.
      'src/lib/bitcoin/platform-wallet.ts',
    ]);
  });
});
