/**
 * This service spends real money, so the tests are about refusals as much as
 * successes: never pay a non-mainnet invoice, never pay an invoice with no
 * stated amount, and never resolve a recipient more loosely than the receive
 * side does (the previous inline version read wallets.lightning_address
 * directly and silently could not pay NWC-only recipients).
 */

import { payInvoice, sendToRecipient } from '@/domain/payments/sendPaymentService';
import { resolveUserWallet } from '@/domain/payments/walletResolutionService';
import { generateInvoice } from '@/domain/payments/invoiceGenerationService';
import { getAdminClient } from '@/lib/supabase/admin';
import { decrypt, isEncryptionConfigured } from '@/domain/payments/encryptionService';
import { NWCClient } from '@/lib/nostr/nwc';
import { auditLog } from '@/lib/api/auditLog';
import { testInvoice } from '../../../../test-utils/bolt11';

import type { Mock } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn() }));
vi.mock('@/domain/payments/encryptionService', () => ({
  decrypt: vi.fn(),
  isEncryptionConfigured: vi.fn(() => true),
}));
vi.mock('@/domain/payments/walletResolutionService', () => ({ resolveUserWallet: vi.fn() }));
vi.mock('@/domain/payments/invoiceGenerationService', () => ({ generateInvoice: vi.fn() }));
vi.mock('@/lib/nostr/nwc', () => ({ NWCClient: vi.fn() }));
vi.mock('@/lib/api/auditLog', () => ({
  auditLog: vi.fn(),
  AUDIT_ACTIONS: {
    PAYMENT_SENT: 'PAYMENT_SENT',
    PAYMENT_SEND_FAILED: 'PAYMENT_SEND_FAILED',
    PAYMENT_SEND_UNCONFIRMED: 'PAYMENT_SEND_UNCONFIRMED',
  },
}));

const adminMock = getAdminClient as Mock;
const decryptMock = decrypt as Mock;
const isEncryptionConfiguredMock = isEncryptionConfigured as Mock;
const resolveWalletMock = resolveUserWallet as Mock;
const generateInvoiceMock = generateInvoice as Mock;
const NWCClientMock = NWCClient as unknown as Mock;
const auditLogMock = auditLog as Mock;

/** A well-formed invoice for 0.0001 BTC, as a recipient's wallet would mint it. */
const MAINNET_INVOICE = testInvoice({ sats: 10_000 });
/** How a wallet says no (lib/nostr/nwc). */
const WALLET_SAID_NO = 'NWC pay_invoice failed: Not enough balance (INSUFFICIENT_BALANCE)';
const payInvoiceSpy = vi.fn();

/** Admin client whose wallets query yields the given NWC row. */
function mockAdmin({ nwc, profileId }: { nwc?: string | null; profileId?: string | null } = {}) {
  adminMock.mockReturnValue({
    rpc: async () => ({ data: null, error: null }),
    from: (table: string) => {
      if (table === 'profiles') {
        const b: Record<string, unknown> = {};
        b.select = () => b;
        b.eq = () => b;
        b.maybeSingle = () =>
          Promise.resolve({
            data: profileId ? { id: profileId, username: 'lena', display_name: 'Lena' } : null,
          });
        return b;
      }
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = () => b;
      b.not = () => b;
      b.order = () => b;
      b.limit = () => Promise.resolve({ data: nwc ? [{ nwc_connection_uri: nwc }] : [] });
      return b;
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  payInvoiceSpy.mockResolvedValue({ payment_hash: 'hash-1' });
  // function (not arrow): vitest constructs mock implementations with `new`.
  NWCClientMock.mockImplementation(function () {
    return {
      connect: vi.fn().mockResolvedValue(undefined),
      payInvoice: payInvoiceSpy,
      disconnect: vi.fn(),
    };
  });
  decryptMock.mockReturnValue('nostr+walletconnect://sender');
  isEncryptionConfiguredMock.mockReturnValue(true);
});

describe('payInvoice', () => {
  it('pays a mainnet invoice and reports the amount it read', async () => {
    mockAdmin({ nwc: 'enc' });
    const result = await payInvoice('user-1', MAINNET_INVOICE);
    expect(result).toEqual({
      ok: true,
      paymentHash: 'hash-1',
      amountBtc: 0.0001,
      destination: 'invoice',
    });
    expect(payInvoiceSpy).toHaveBeenCalledWith(MAINNET_INVOICE);
  });

  it('accepts an invoice pasted with the lightning: scheme', async () => {
    mockAdmin({ nwc: 'enc' });
    const result = await payInvoice('user-1', `lightning:${MAINNET_INVOICE.toUpperCase()}`);
    expect(result.ok).toBe(true);
    expect(payInvoiceSpy).toHaveBeenCalledWith(MAINNET_INVOICE);
  });

  it.each([
    ['a testnet invoice', 'lntb100u1pabc'],
    ['a regtest invoice', 'lnbcrt100u1pabc'],
    ['something that is not an invoice', 'lena@orangecat.ch'],
  ])('refuses %s without paying', async (_label, input) => {
    mockAdmin({ nwc: 'enc' });
    const result = await payInvoice('user-1', input);
    expect(result.ok).toBe(false);
    expect(payInvoiceSpy).not.toHaveBeenCalled();
  });

  it('refuses a zero-amount invoice rather than paying blind', async () => {
    mockAdmin({ nwc: 'enc' });
    const result = await payInvoice('user-1', 'lnbc1pabc');
    expect(result).toMatchObject({ ok: false, reason: 'invalid_invoice' });
    expect(payInvoiceSpy).not.toHaveBeenCalled();
  });

  it('asks the user to connect a wallet instead of failing opaquely', async () => {
    mockAdmin({ nwc: null });
    const result = await payInvoice('user-1', MAINNET_INVOICE);
    expect(result).toMatchObject({ ok: false, reason: 'no_sender_wallet' });
    expect(payInvoiceSpy).not.toHaveBeenCalled();
  });

  it('reports an unreadable wallet connection distinctly from a failed payment', async () => {
    mockAdmin({ nwc: 'enc' });
    decryptMock.mockImplementation(() => {
      throw new Error('bad key');
    });
    const result = await payInvoice('user-1', MAINNET_INVOICE);
    expect(result).toMatchObject({ ok: false, reason: 'wallet_unreadable' });
  });

  it('blames itself, not the payer, when the encryption key is missing', async () => {
    // Found live: every send failed with "reconnect your wallet" because the
    // box had no PAYMENT_ENCRYPTION_KEY. Reconnecting needs the same key to
    // encrypt, so that advice cannot work — it just moves our outage onto them.
    mockAdmin({ nwc: 'enc' });
    decryptMock.mockImplementation(() => {
      throw new Error('no key');
    });
    isEncryptionConfiguredMock.mockReturnValue(false);

    const result = await payInvoice('user-1', MAINNET_INVOICE);
    expect(result).toMatchObject({ ok: false, reason: 'sending_unavailable' });
    expect((result as { message: string }).message).not.toMatch(/reconnect/i);
  });

  it('surfaces a rejected payment as payment_failed', async () => {
    mockAdmin({ nwc: 'enc' });
    payInvoiceSpy.mockRejectedValue(new Error(WALLET_SAID_NO));
    const result = await payInvoice('user-1', MAINNET_INVOICE);
    expect(result).toMatchObject({ ok: false, reason: 'payment_failed' });
  });

  it.each([
    ['an answer that could not be read', 'Failed to decrypt NWC response: bad mac'],
    ['an empty answer', 'NWC pay_invoice returned empty result'],
    ['the wallet’s own internal error', 'NWC pay_invoice failed: try later (INTERNAL)'],
    ['a publish that timed out', 'Failed to publish NWC request: publish timed out'],
  ])('%s is unconfirmed too: only a plain no is a failure', async (_label, message) => {
    mockAdmin({ nwc: 'enc' });
    payInvoiceSpy.mockRejectedValue(new Error(message));
    const result = await payInvoice('user-1', MAINNET_INVOICE);
    expect(result).toMatchObject({ ok: false, reason: 'payment_unconfirmed' });
  });

  it('a relay that was never reached is a failure: nothing was asked of the wallet', async () => {
    mockAdmin({ nwc: 'enc' });
    NWCClientMock.mockImplementation(function () {
      return {
        connect: vi.fn().mockRejectedValue(new Error('Failed to connect to NWC relay: wss://r')),
        payInvoice: payInvoiceSpy,
        disconnect: vi.fn(),
      };
    });
    const result = await payInvoice('user-1', MAINNET_INVOICE);
    expect(result).toMatchObject({ ok: false, reason: 'payment_failed' });
    expect(payInvoiceSpy).not.toHaveBeenCalled();
  });

  it('a timeout is unconfirmed, never "failed" — a retry would pay twice', async () => {
    mockAdmin({ nwc: 'enc' });
    payInvoiceSpy.mockRejectedValue(new Error('NWC request timed out: pay_invoice'));
    const result = await payInvoice('user-1', MAINNET_INVOICE);
    expect(result).toMatchObject({ ok: false, reason: 'payment_unconfirmed' });
    expect((result as { message: string }).message).toMatch(/check your wallet/i);
  });
});

describe('sendToRecipient', () => {
  it('resolves an OrangeCat username through the shared wallet resolution', async () => {
    mockAdmin({ nwc: 'enc', profileId: 'recipient-1' });
    resolveWalletMock.mockResolvedValue({ method: 'nwc', wallet_id: 'w1', nwc_uri: 'uri' });
    generateInvoiceMock.mockResolvedValue({ bolt11: MAINNET_INVOICE });

    const result = await sendToRecipient('user-1', '@lena', 0.0001);
    expect(result).toMatchObject({ ok: true, destination: 'lena' });
    // NWC-only recipients must be payable — the old inline lookup missed them.
    expect(resolveWalletMock).toHaveBeenCalledWith(expect.anything(), 'recipient-1');
  });

  it('treats anything containing @ as an external Lightning address', async () => {
    mockAdmin({ nwc: 'enc' });
    generateInvoiceMock.mockResolvedValue({ bolt11: MAINNET_INVOICE });

    const result = await sendToRecipient('user-1', 'alice@getalby.com', 0.0001);
    expect(result).toMatchObject({ ok: true, destination: 'alice@getalby.com' });
    expect(resolveWalletMock).not.toHaveBeenCalled();
  });

  it('reports an unknown username without touching the wallet', async () => {
    mockAdmin({ nwc: 'enc', profileId: null });
    const result = await sendToRecipient('user-1', 'ghost', 0.0001);
    expect(result).toMatchObject({ ok: false, reason: 'recipient_not_found' });
    expect(payInvoiceSpy).not.toHaveBeenCalled();
  });

  it('says so when the recipient cannot receive at all', async () => {
    mockAdmin({ nwc: 'enc', profileId: 'recipient-1' });
    resolveWalletMock.mockResolvedValue(null);
    const result = await sendToRecipient('user-1', 'lena', 0.0001);
    expect(result).toMatchObject({ ok: false, reason: 'recipient_cannot_receive' });
  });

  it('refuses an on-chain-only recipient rather than silently failing later', async () => {
    mockAdmin({ nwc: 'enc', profileId: 'recipient-1' });
    resolveWalletMock.mockResolvedValue({ method: 'onchain', wallet_id: 'w1' });
    const result = await sendToRecipient('user-1', 'lena', 0.0001);
    expect(result).toMatchObject({ ok: false, reason: 'recipient_cannot_receive' });
    expect(generateInvoiceMock).not.toHaveBeenCalled();
  });

  it('rejects a non-positive amount before doing any work', async () => {
    mockAdmin({ nwc: 'enc' });
    const result = await sendToRecipient('user-1', 'lena', 0);
    expect(result.ok).toBe(false);
    expect(generateInvoiceMock).not.toHaveBeenCalled();
  });

  it('reports an unreachable recipient as invoice_failed, not payment_failed', async () => {
    mockAdmin({ nwc: 'enc' });
    generateInvoiceMock.mockRejectedValue(new Error('LNURL down'));
    const result = await sendToRecipient('user-1', 'alice@getalby.com', 0.0001);
    expect(result).toMatchObject({ ok: false, reason: 'invoice_failed' });
    expect(payInvoiceSpy).not.toHaveBeenCalled();
  });
});

/**
 * The invoice is written by the recipient's side. It is paid only when it
 * asks for exactly what the payer entered; anything else is refused before
 * the wallet is asked, and the refusal is on record.
 */
describe('the invoice is checked before it is paid', () => {
  const send = (bolt11: string) => {
    mockAdmin({ nwc: 'enc' });
    generateInvoiceMock.mockResolvedValue({ bolt11 });
    return sendToRecipient('user-1', 'alice@getalby.com', 0.0001);
  };

  it.each([
    ['asks for more than was entered', testInvoice({ sats: 10_001 })],
    ['asks for a hundred times as much', testInvoice({ sats: 1_000_000 })],
    ['asks for less', testInvoice({ sats: 9_999 })],
    ['names no amount', testInvoice()],
    ['is for another network', testInvoice({ sats: 10_000, network: 'tb' })],
    [
      'has expired',
      testInvoice({ sats: 10_000, createdAt: new Date(Date.now() - 7_200_000) }),
    ],
    ['is not an invoice', 'lnbc100u1pabcdef'],
  ])('refuses an invoice that %s, and the wallet is never asked', async (_label, bolt11) => {
    const result = await send(bolt11);
    expect(result).toMatchObject({ ok: false, reason: 'invoice_refused' });
    expect(payInvoiceSpy).not.toHaveBeenCalled();
    expect(NWCClientMock).not.toHaveBeenCalled();
  });

  it('pays the invoice that asks for exactly what was entered', async () => {
    const bolt11 = testInvoice({ sats: 10_000 });
    const result = await send(bolt11);
    expect(result).toMatchObject({ ok: true, amountBtc: 0.0001 });
    expect(payInvoiceSpy).toHaveBeenCalledTimes(1);
    expect(payInvoiceSpy).toHaveBeenCalledWith(bolt11);
  });

  it('leaves a record of a refused invoice, with the amount that was agreed', async () => {
    await send(testInvoice({ sats: 1_000_000 }));
    expect(auditLogMock).toHaveBeenCalledTimes(1);
    expect(auditLogMock.mock.calls[0][0]).toMatchObject({
      action: 'PAYMENT_SEND_FAILED',
      userId: 'user-1',
      success: false,
      metadata: { amountBtc: 0.0001, destination: 'alice@getalby.com', refused: 'wrong_amount' },
    });
  });
});

/**
 * A successful send used to write nothing anywhere: our server moved a user's
 * money and could not later say it had. These pin the trace — and pin that it
 * is written through the admin client, because the Cat calls this path too and
 * auditLog swallows a failed write, so a session-bound write could vanish.
 */
describe('the trace a send leaves', () => {
  it('records a paid invoice as an audit row of our action', async () => {
    mockAdmin({ nwc: 'enc' });
    await payInvoice('user-1', MAINNET_INVOICE);

    expect(auditLogMock).toHaveBeenCalledTimes(1);
    const [entry, client] = auditLogMock.mock.calls[0];
    expect(entry).toMatchObject({
      action: 'PAYMENT_SENT',
      userId: 'user-1',
      entityType: 'payment',
      entityId: 'hash-1',
      metadata: { rail: 'lightning', amountBtc: 0.0001, destination: 'invoice' },
    });
    expect(client).toBe(adminMock.mock.results[0].value);
  });

  it('records who was paid when paying a person', async () => {
    mockAdmin({ nwc: 'enc' });
    generateInvoiceMock.mockResolvedValue({ bolt11: testInvoice({ sats: 20_000 }) });
    await sendToRecipient('user-1', 'alice@getalby.com', 0.0002);

    expect(auditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PAYMENT_SENT',
        metadata: expect.objectContaining({ amountBtc: 0.0002, destination: 'alice@getalby.com' }),
      }),
      expect.anything()
    );
  });

  it('records a refused payment too — an attempt to move money is worth a trace', async () => {
    mockAdmin({ nwc: 'enc' });
    payInvoiceSpy.mockRejectedValue(new Error(WALLET_SAID_NO));
    const result = await payInvoice('user-1', MAINNET_INVOICE);

    expect(result).toMatchObject({ ok: false, reason: 'payment_failed' });
    expect(auditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PAYMENT_SEND_FAILED',
        userId: 'user-1',
        success: false,
        errorMessage: expect.stringContaining('INSUFFICIENT_BALANCE'),
      }),
      expect.anything()
    );
  });

  it('records a timed-out send as unconfirmed — the record may no more say "failed" than the screen', async () => {
    mockAdmin({ nwc: 'enc' });
    payInvoiceSpy.mockRejectedValue(new Error('NWC request timed out: pay_invoice'));
    const result = await payInvoice('user-1', MAINNET_INVOICE);

    expect(result).toMatchObject({ ok: false, reason: 'payment_unconfirmed' });
    expect(auditLogMock).toHaveBeenCalledTimes(1);
    const [entry] = auditLogMock.mock.calls[0];
    expect(entry).toMatchObject({ action: 'PAYMENT_SEND_UNCONFIRMED', userId: 'user-1' });
    // Unknown is its own state: neither false (it may have paid) nor true.
    expect(entry.success).toBeNull();
  });

  it('writes nothing when the request is refused before any wallet is contacted', async () => {
    mockAdmin({ nwc: 'enc' });
    await payInvoice('user-1', 'lnbc1pabc'); // zero-amount: refused, nothing sent
    await sendToRecipient('user-1', 'lena', 0); // non-positive amount
    expect(auditLogMock).not.toHaveBeenCalled();
  });
});
