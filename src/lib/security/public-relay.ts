/**
 * The relay inside a wallet connection is an address the wallet's owner
 * pasted. The server connects to it to mint, to look an invoice up and to pay,
 * so it is checked like any other address somebody else chose: `wss` only, and
 * never a private or reserved address.
 *
 * Server-only (it resolves the name), which is why it is not inside the wallet
 * client: that file is also bundled for the browser. Every server file that
 * builds a client from a person's connection calls this before `connect()`;
 * __tests__/unit/security/outbound-addresses.test.ts fails on one that does not.
 *
 * As with webhook addresses (ssrfGuard.ts) the check runs in production only,
 * so a relay on localhost keeps working in development, and it resolves the
 * name just before the connect rather than pinning the socket: the WebSocket
 * is opened by the Nostr library.
 */

import { checkPublicUrl } from './ssrfGuard';

type Resolver = Parameters<typeof checkPublicUrl>[1];

/** Why a relay address is refused, or null when the server may connect to it. */
export async function relayRefusal(nwcUri: string, resolve?: Resolver): Promise<string | null> {
  const query = nwcUri.includes('?') ? nwcUri.slice(nwcUri.indexOf('?') + 1) : '';
  const relays = new URLSearchParams(query).getAll('relay');
  // No relay at all is the wallet client's error to report.
  for (const relay of relays) {
    let url: URL;
    try {
      url = new URL(relay);
    } catch {
      return 'not a valid address';
    }
    if (url.protocol !== 'wss:') {
      return 'only wss relays are allowed';
    }
    const check = await checkPublicUrl(`https://${url.host}`, resolve);
    if (!check.ok) {
      return check.reason;
    }
  }
  return null;
}

/**
 * Throws when the connection's relay is not a public `wss` address. The
 * message starts like the wallet client's own connect failure, so callers
 * that read it treat it the same way: nothing was asked of the wallet.
 */
export async function assertPublicRelay(nwcUri: string): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }
  const refusal = await relayRefusal(nwcUri);
  if (refusal) {
    throw new Error(`Failed to connect to NWC relay: address refused (${refusal})`);
  }
}
