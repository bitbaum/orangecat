// Mock for @/lib/nostr/nwc — prevents nostr-tools ESM/CJS issues in Jest.
// NWCClient is mocked with vi.fn() stubs; real NWC tests use integration environment.

const { bech32 } = require('bech32');

/** A well-formed invoice for `sats`, made now: what the amount check reads. */
function mockInvoice(sats) {
  const words = (value, count) => {
    const out = [];
    let rest = value;
    for (let i = 0; i < count; i++) {
      out.unshift(rest % 32);
      rest = Math.floor(rest / 32);
    }
    return out;
  };
  return bech32.encode(
    `lnbc${sats * 10}n`,
    [...words(Math.floor(Date.now() / 1000), 7), ...new Array(104).fill(0)],
    4096
  );
}

class NWCClient {
  constructor(_uri) {}
  connect() {
    return Promise.resolve();
  }
  disconnect() {}
  payInvoice(_bolt11) {
    return Promise.resolve({ payment_hash: 'mock_hash', invoice: _bolt11 });
  }
  makeInvoice(sats, _desc, _expiry) {
    return Promise.resolve({ invoice: mockInvoice(sats), payment_hash: 'mock_hash' });
  }
  getBalance() {
    return Promise.resolve(100000);
  }
  lookupInvoice(_hash) {
    return Promise.resolve({ payment_hash: _hash });
  }
}

function parseNWCUri(uri) {
  return { walletPubkey: 'mock', relayUrl: 'wss://mock', secret: 'mock' };
}
function isValidNWCUri(uri) {
  return typeof uri === 'string' && uri.startsWith('nostr+walletconnect://');
}

module.exports = { NWCClient, parseNWCUri, isValidNWCUri };
