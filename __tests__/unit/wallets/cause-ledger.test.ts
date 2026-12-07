/**
 * One cause's money, out of a wallet that may receive for several.
 *
 * The question this answers is a supporter's: "my payment was for the cat
 * shelter — was it spent on the cat shelter?". Each case below is a state a
 * real payment can be in, and the page has to say which, never guess.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const mempool = vi.fn();
vi.mock('@/lib/bitcoin/addressBalance', () => ({ mempoolJson: (p: string) => mempool(p) }));

type Rows = Record<string, unknown>;
let link: Rows | null;
let wallet: Rows | null;
let allLinks: Rows[];
let paid: Rows[];
let notes: Rows[];

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => ({
    from: (table: string) => {
      const filters: Array<[string, unknown]> = [];
      const q: Record<string, unknown> = {};
      for (const m of ['select', 'order', 'limit', 'in']) {
        q[m] = () => q;
      }
      q.eq = (k: string, v: unknown) => {
        filters.push([k, v]);
        return q;
      };
      q.maybeSingle = () =>
        Promise.resolve({
          data: table === 'entity_wallets' ? link : wallet,
          error: null,
        });
      q.then = (resolve: (v: unknown) => unknown) =>
        resolve({
          data:
            table === 'entity_wallets'
              ? allLinks
              : table === 'contributions'
                ? paid
                : table === 'wallet_transaction_notes'
                  ? notes
                  : [],
          error: null,
          count: paid.length,
        });
      return q;
    },
  }),
}));

import { readCauseLedger } from '@/services/wallets/causeLedger';

const SHELTER = 'shelter-id';
const ADDR_A = 'bc1qaaaa';
const ADDR_B = 'bc1qbbbb';
const STATIC = 'bc1qstatic';

const payment = (amount: number, method: string, address: string | null) => ({
  amount_btc: amount,
  payment_intents: {
    paid_at: '2026-12-01T10:00:00Z',
    payment_method: method,
    onchain_address: address,
  },
});

beforeEach(() => {
  mempool.mockReset();
  link = { wallet_id: 'w1', visibility: 'public' };
  wallet = {
    id: 'w1',
    is_active: true,
    open_accounting: false,
    profile_id: 'owner',
    wallet_type: 'xpub',
    address_or_xpub: 'zpub…',
  };
  allLinks = [
    { entity_type: 'cause', entity_id: SHELTER },
    { entity_type: 'project', entity_id: 'business' },
  ];
  paid = [];
  notes = [];
});

describe('readCauseLedger', () => {
  it('publishes nothing unless the owner made it fully public', async () => {
    link = { wallet_id: 'w1', visibility: 'total' };
    expect(await readCauseLedger('cause', SHELTER)).toBeNull();
  });

  it('says the wallet is shared, and with whom', async () => {
    const ledger = await readCauseLedger('cause', SHELTER);
    expect(ledger?.sharing).toEqual({ otherEntities: 1, alsoPersonal: true });
  });

  it('follows each on-chain payment: held, or spent by a named transaction with its note', async () => {
    paid = [payment(0.001, 'onchain', ADDR_A), payment(0.002, 'onchain', ADDR_B)];
    notes = [{ txid: 'spend-tx', note: 'Vet bill for three cats' }];
    mempool.mockImplementation(async (path: string) =>
      path.includes(ADDR_A)
        ? [
            { txid: 'fund-a', vin: [{ prevout: { scriptpubkey_address: 'payer' } }] },
            {
              txid: 'spend-tx',
              vin: [{ prevout: { scriptpubkey_address: ADDR_A } }],
              status: { block_time: Date.parse('2026-12-03T00:00:00Z') / 1000 },
            },
          ]
        : [{ txid: 'fund-b', vin: [{ prevout: { scriptpubkey_address: 'payer' } }] }]
    );

    const ledger = await readCauseLedger('cause', SHELTER);

    expect(ledger?.entries[0].coin).toMatchObject({
      kind: 'spent',
      txid: 'spend-tx',
      note: 'Vet bill for three cats',
    });
    expect(ledger?.entries[1].coin).toEqual({ kind: 'held' });
    expect(ledger?.totals).toEqual({
      receivedBtc: 0.003,
      heldBtc: 0.002,
      spentBtc: 0.001,
      untracedBtc: 0,
    });
  });

  it('never credits a payment with a spend from before it arrived', async () => {
    paid = [payment(0.001, 'onchain', ADDR_A)]; // paid 2026-12-01
    mempool.mockResolvedValue([
      {
        txid: 'old-spend',
        vin: [{ prevout: { scriptpubkey_address: ADDR_A } }],
        status: { block_time: Date.parse('2026-08-16T00:00:00Z') / 1000 },
      },
    ]);
    const ledger = await readCauseLedger('cause', SHELTER);
    expect(ledger?.entries[0].coin).toEqual({ kind: 'held' });
  });

  it('picks the first spend after the payment, not the newest', async () => {
    paid = [payment(0.001, 'onchain', ADDR_A)];
    const at = (d: string) => Date.parse(d) / 1000;
    mempool.mockResolvedValue([
      {
        txid: 'later',
        vin: [{ prevout: { scriptpubkey_address: ADDR_A } }],
        status: { block_time: at('2026-12-20T00:00:00Z') },
      },
      {
        txid: 'first',
        vin: [{ prevout: { scriptpubkey_address: ADDR_A } }],
        status: { block_time: at('2026-12-05T00:00:00Z') },
      },
    ]);
    const ledger = await readCauseLedger('cause', SHELTER);
    expect(ledger?.entries[0].coin).toMatchObject({ kind: 'spent', txid: 'first' });
  });

  it('says Lightning spending cannot be shown, rather than calling it held', async () => {
    paid = [payment(0.0005, 'lightning_address', null)];
    const ledger = await readCauseLedger('cause', SHELTER);
    expect(ledger?.entries[0].coin).toEqual({ kind: 'untraceable', reason: 'lightning' });
    expect(ledger?.totals.untracedBtc).toBeCloseTo(0.0005);
    expect(mempool).not.toHaveBeenCalled();
  });

  it('will not attribute a spend from a plain address other causes share', async () => {
    wallet = { ...wallet, wallet_type: 'address', address_or_xpub: STATIC };
    paid = [payment(0.001, 'onchain', STATIC)];
    const ledger = await readCauseLedger('cause', SHELTER);
    expect(ledger?.entries[0].coin).toEqual({ kind: 'untraceable', reason: 'shared_address' });
    expect(mempool).not.toHaveBeenCalled();
  });

  it('does trace a plain address that receives for this cause alone', async () => {
    wallet = { ...wallet, wallet_type: 'address', address_or_xpub: STATIC, profile_id: null };
    allLinks = [{ entity_type: 'cause', entity_id: SHELTER }];
    paid = [payment(0.001, 'onchain', STATIC)];
    mempool.mockResolvedValue([{ txid: 'fund', vin: [] }]);
    const ledger = await readCauseLedger('cause', SHELTER);
    expect(ledger?.entries[0].coin).toEqual({ kind: 'held' });
  });

  it('says it could not look, instead of calling an unread payment held', async () => {
    paid = [payment(0.001, 'onchain', ADDR_A)];
    mempool.mockRejectedValue(new Error('RATE_LIMITED'));
    const ledger = await readCauseLedger('cause', SHELTER);
    expect(ledger?.entries[0].coin).toEqual({ kind: 'unknown' });
    expect(ledger?.couldNotRead).toBe(true);
    expect(ledger?.totals.heldBtc).toBe(0);
  });
});
