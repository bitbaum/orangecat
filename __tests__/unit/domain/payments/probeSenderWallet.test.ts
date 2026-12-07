/**
 * A saved wallet connection that decrypts says nothing about the wallet behind
 * it. Observed on a real account: the relay accepted the connection and every
 * request then ran out its thirty seconds unanswered, while the send screen
 * went on offering the form.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const getInfo = vi.fn();
const connect = vi.fn(async () => undefined);
const disconnect = vi.fn();

vi.mock('@/lib/nostr/nwc', () => ({
  NWCClient: class {
    connect = connect;
    getInfo = getInfo;
    disconnect = disconnect;
  },
}));
vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { probeSenderWallet } from '@/domain/payments/sendPaymentService';

const URI = 'nostr+walletconnect://pubkey?relay=wss://relay.example&secret=s';

beforeEach(() => vi.clearAllMocks());

describe('probeSenderWallet', () => {
  it('passes a wallet that answers', async () => {
    getInfo.mockResolvedValue({ methods: ['pay_invoice'] });
    expect(await probeSenderWallet(URI)).toBeNull();
  });

  it('reports a wallet that never answers, in words the owner can act on', async () => {
    getInfo.mockRejectedValue(new Error('NWC request timed out: get_info'));
    const failure = await probeSenderWallet(URI);
    expect(failure).toMatchObject({ ok: false, reason: 'wallet_not_answering' });
    expect(failure?.message).toMatch(/new connection/);
  });

  it('counts a refusal as an answer: the wallet is there', async () => {
    getInfo.mockRejectedValue(new Error('NWC error: RESTRICTED'));
    expect(await probeSenderWallet(URI)).toBeNull();
  });

  it('hangs up whatever happened', async () => {
    getInfo.mockRejectedValue(new Error('NWC request timed out: get_info'));
    await probeSenderWallet(URI);
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
