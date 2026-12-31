/**
 * The check before a connected wallet pays: the invoice comes from the other
 * side, so it is paid only when it asks for exactly what was agreed, on
 * mainnet, and has not expired. The two long invoices are the BOLT11
 * specification's own examples.
 */

import { checkInvoiceForPayment, decodeBolt11 } from '@/lib/bitcoin/bolt11-check';
import { testInvoice } from '../../../test-utils/bolt11';

// "Please send 0.0025 BTC for a cup of coffee to the same peer, within one minute"
const SPEC_COFFEE =
  'lnbc2500u1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdq5xysxxatsyp3k7enxv4jsxqzpu9qrsgquk0rl77nj30yxdy8j9vdx85fkpmdla2087ne0xh8nhedh8w27kyke0lp53ut353s06fv3qfegext0eh0ymjpf39tuven09sam30g4vgpfna3rh';
// "Please make a donation of any amount using payment_hash 0001…0102"
const SPEC_DONATION =
  'lnbc1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdpl2pkx2ctnv5sxxmmwwd5kgetjypeh2ursdae8g6twvus8g6rfwvs8qun0dfjkxaq9qrsgq357wnc5r2ueh7ck6q93dj32dlqnls087fxdwk8qakdyafkq3yap9us6v52vjjsrvywa6rt52cm9r9zqt8r2t7mlcwspyetp5h2tztugp9lfyql';
const SPEC_MADE_AT = 1496314658;

describe('decodeBolt11', () => {
  it('reads amount, time and expiry from the specification’s example', () => {
    expect(decodeBolt11(SPEC_COFFEE)).toEqual({
      network: 'mainnet',
      amountMsat: BigInt(250_000_000),
      createdAt: SPEC_MADE_AT,
      expiresAt: SPEC_MADE_AT + 60,
    });
  });

  it('gives an invoice without an expiry field an hour, and no amount when it names none', () => {
    expect(decodeBolt11(SPEC_DONATION)).toEqual({
      network: 'mainnet',
      amountMsat: null,
      createdAt: SPEC_MADE_AT,
      expiresAt: SPEC_MADE_AT + 3600,
    });
  });

  it.each([
    ['milli', '1m', BigInt(100_000_000)],
    ['micro', '100u', BigInt(10_000_000)],
    ['nano', '1000n', BigInt(100_000)],
    ['pico', '10p', BigInt(1)],
    ['whole bitcoin', '1', BigInt(100_000_000_000)],
  ])('counts a %s amount in millisatoshi', (_label, amount, msat) => {
    expect(decodeBolt11(testInvoice({ amount }))?.amountMsat).toBe(msat);
  });

  it.each([
    ['a changed character (the checksum fails)', SPEC_COFFEE.replace('2500u', '9500u')],
    ['a cut-off invoice', SPEC_COFFEE.slice(0, 80)],
    ['a tenth of a millisatoshi', testInvoice({ amount: '15p' })],
    ['a Lightning address', 'lena@orangecat.ch'],
    ['an on-chain address', 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'],
    ['nothing', ''],
  ])('does not read %s', (_label, input) => {
    expect(decodeBolt11(input)).toBeNull();
  });
});

describe('checkInvoiceForPayment', () => {
  it('passes an invoice for exactly the agreed amount, as it will be sent', () => {
    const invoice = testInvoice({ sats: 20_000 });
    expect(checkInvoiceForPayment(`lightning:${invoice.toUpperCase()}`, 20_000)).toEqual({
      ok: true,
      invoice,
    });
  });

  it.each([
    ['more', 20_001],
    ['ten times as much', 200_000],
    ['less', 19_999],
  ])('refuses an invoice that asks for %s than was agreed', (_label, asked) => {
    expect(checkInvoiceForPayment(testInvoice({ sats: asked }), 20_000)).toEqual({
      ok: false,
      refusal: 'wrong_amount',
    });
  });

  it('refuses a difference of a single millisatoshi', () => {
    // 20 000 sat and one millisatoshi more: 200 000 010 pico-bitcoin.
    expect(checkInvoiceForPayment(testInvoice({ amount: '200000010p' }), 20_000)).toEqual({
      ok: false,
      refusal: 'wrong_amount',
    });
  });

  it('refuses an invoice that names no amount', () => {
    expect(checkInvoiceForPayment(testInvoice(), 20_000)).toEqual({
      ok: false,
      refusal: 'no_amount',
    });
  });

  it.each(['tb', 'bcrt', 'tbs'] as const)('refuses a %s invoice', network => {
    expect(checkInvoiceForPayment(testInvoice({ sats: 20_000, network }), 20_000)).toEqual({
      ok: false,
      refusal: 'wrong_network',
    });
  });

  it('refuses an expired invoice, by its own expiry or the default hour', () => {
    const now = new Date('2026-12-31T12:00:00Z');
    const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
    const check = (invoice: string) => checkInvoiceForPayment(invoice, 20_000, now);

    expect(
      check(testInvoice({ sats: 20_000, createdAt: minutesAgo(2), expirySeconds: 60 }))
    ).toEqual({ ok: false, refusal: 'expired' });
    expect(check(testInvoice({ sats: 20_000, createdAt: minutesAgo(61) }))).toEqual({
      ok: false,
      refusal: 'expired',
    });
    expect(check(testInvoice({ sats: 20_000, createdAt: minutesAgo(59) })).ok).toBe(true);
    expect(
      check(testInvoice({ sats: 20_000, createdAt: minutesAgo(61), expirySeconds: 7200 })).ok
    ).toBe(true);
  });

  it('refuses the specification’s example today: right amount, long expired', () => {
    expect(checkInvoiceForPayment(SPEC_COFFEE, 250_000)).toEqual({ ok: false, refusal: 'expired' });
    expect(
      checkInvoiceForPayment(SPEC_COFFEE, 250_000, new Date((SPEC_MADE_AT + 30) * 1000)).ok
    ).toBe(true);
  });

  it.each([0, -1, 0.5, Number.NaN])('refuses when the agreed amount is %s', expected => {
    expect(checkInvoiceForPayment(testInvoice({ sats: 20_000 }), expected)).toEqual({
      ok: false,
      refusal: 'wrong_amount',
    });
  });

  it('refuses what is not an invoice', () => {
    expect(checkInvoiceForPayment('lnbc100u1pabcdef', 10_000)).toEqual({
      ok: false,
      refusal: 'not_an_invoice',
    });
  });
});
