/**
 * One Bitcoin transaction settles one order.
 *
 * A seller's on-chain address is often the same for every order. The chain
 * shows every transaction to it, so two open orders for the same amount both
 * see the first payment. Each order takes its transaction by writing the id on
 * its own row; the table allows an (address, transaction) pair once.
 */

import { checkOnchainPaymentStatus } from '@/domain/payments/paymentStatusService';
import { getAdminClient } from '@/lib/supabase/admin';
import { DATABASE_TABLES } from '@/config/database-tables';
import { createFakeSupabase, type Row } from '../../../../test-utils/fakeSupabase';
import type { Mock } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn() }));

const INTENTS = DATABASE_TABLES.PAYMENT_INTENTS;
const ADDRESS = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
const TIP = 900_000;
const CREATED = '2026-12-31T10:00:00.000Z';

const order = (id: string, amountBtc = 0.0001) => ({
  id,
  onchain_address: ADDRESS,
  amount_btc: amountBtc,
  created_at: CREATED,
  onchain_txid: null as string | null,
});
/** A transaction paying `sats` to the address: confirmed in the tip block, or still in the mempool. */
const tx = (txid: string, sats: number, confirmed = true) => ({
  txid,
  status: confirmed
    ? { confirmed: true, block_height: TIP, block_time: Date.parse(CREATED) / 1000 + 600 }
    : { confirmed: false },
  vout: [{ scriptpubkey_address: ADDRESS, value: sats }],
});

let db: ReturnType<typeof createFakeSupabase>;
let selectError: Record<string, unknown>;
let chain: Array<ReturnType<typeof tx>>;

function start(orders: Row[]) {
  selectError = {};
  db = createFakeSupabase(
    { [INTENTS]: orders },
    {
      // The migration's unique index.
      unique: {
        [INTENTS]: (a: Row, b: Row) =>
          a.onchain_txid !== null &&
          a.onchain_txid !== undefined &&
          a.onchain_txid === b.onchain_txid &&
          a.onchain_address === b.onchain_address,
      },
      selectError,
    }
  );
  (getAdminClient as Mock).mockImplementation(() => db.client);
}
const row = (id: string) => db.tables[INTENTS].find(r => r.id === id) as Row;
/** Ask the way the status check does: with the row as it was read. */
const check = (id: string) => checkOnchainPaymentStatus({ ...row(id) } as never);

beforeEach(() => {
  chain = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: unknown) =>
      String(url).endsWith('/blocks/tip/height')
        ? { ok: true, text: async () => String(TIP) }
        : { ok: true, json: async () => chain }
    )
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('one transaction, one order', () => {
  it('settles one of two orders for the same amount when one payment arrived', async () => {
    start([order('a'), order('b')]);
    chain = [tx('t1', 10_000)];

    await expect(check('a')).resolves.toBe('confirmed');
    await expect(check('b')).resolves.toBe('not_found');
    // Asked again, the order that has it still has it; the other still has none.
    await expect(check('a')).resolves.toBe('confirmed');
    await expect(check('b')).resolves.toBe('not_found');
    expect(row('a').onchain_txid).toBe('t1');
    expect(row('b').onchain_txid).toBeNull();
  });

  it('settles one of them when both are checked in the same moment', async () => {
    start([order('a'), order('b')]);
    chain = [tx('t1', 10_000)];

    const answers = await Promise.all([check('a'), check('b')]);

    expect(answers.filter(a => a === 'confirmed')).toHaveLength(1);
    expect(answers.filter(a => a === 'not_found')).toHaveLength(1);
  });

  it('settles both when two payments arrived', async () => {
    start([order('a'), order('b')]);
    chain = [tx('t1', 10_000), tx('t2', 10_000)];

    await expect(check('a')).resolves.toBe('confirmed');
    await expect(check('b')).resolves.toBe('confirmed');
    expect([row('a').onchain_txid, row('b').onchain_txid].sort()).toEqual(['t1', 't2']);
  });

  it('gives each order the payment for its own amount, whichever is listed first', async () => {
    start([order('small', 0.0001), order('large', 0.0005)]);
    chain = [tx('five', 50_000), tx('one', 10_000)];

    await expect(check('small')).resolves.toBe('confirmed');
    await expect(check('large')).resolves.toBe('confirmed');
    expect(row('small').onchain_txid).toBe('one');
    expect(row('large').onchain_txid).toBe('five');
  });

  it('keeps the transaction it saw in the mempool until it confirms', async () => {
    start([order('a'), order('b')]);
    chain = [tx('t1', 10_000, false)];

    await expect(check('a')).resolves.toBe('in_mempool');
    await expect(check('b')).resolves.toBe('not_found');

    chain = [tx('t1', 10_000)];
    await expect(check('a')).resolves.toBe('confirmed');
    await expect(check('b')).resolves.toBe('not_found');
  });

  it('moves to the replacement when the transaction it took is gone', async () => {
    start([order('a')]);
    chain = [tx('t1', 10_000, false)];
    await check('a');

    chain = [tx('t1-higher-fee', 10_000)];
    await expect(check('a')).resolves.toBe('confirmed');
    expect(row('a').onchain_txid).toBe('t1-higher-fee');
  });

  it('settles nothing when it cannot read which transactions are taken', async () => {
    start([order('a')]);
    chain = [tx('t1', 10_000)];
    selectError[INTENTS] = { message: 'connection lost' };

    await expect(check('a')).resolves.toBe('not_found');
    expect(row('a').onchain_txid).toBeNull();
  });

  it('still takes no payment smaller than the order', async () => {
    start([order('a')]);
    chain = [tx('t1', 9_999)];
    await expect(check('a')).resolves.toBe('not_found');
  });
});
