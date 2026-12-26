/**
 * A payment made in another app leaves the same record as any other.
 *
 * Walked on orangecat.ch with two accounts (2026-12-25): a buyer could pay a
 * listing with Twint and nothing was written down, so the seller had no order
 * and a project's total did not move. The payer's word now opens the record;
 * only the person paid can settle it.
 */
const getSellerUserId = vi.fn();
const dispatch = vi.fn();

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn() }));
vi.mock('@/lib/email/send-seller-notification', () => ({ sendSellerPaymentNotification: vi.fn() }));
vi.mock('@/services/plans/deliveries', () => ({
  startPaidPlan: vi.fn(),
  boughtPlan: async () => null,
}));
vi.mock('@/services/loki/entitlement-notify', () => ({
  notifyLokiProjectFunding: async () => undefined,
}));
vi.mock('@/services/supporter/grant', () => ({ grantSupporterPlan: async () => undefined }));
vi.mock('@/services/webhooks/paymentSettledWebhook', () => ({
  enqueuePaymentSettledWebhook: async () => 0,
}));
vi.mock('@/services/notifications/dispatcher', () => ({
  NotificationDispatcher: { dispatch: async (n: unknown) => dispatch(n) },
}));
vi.mock('@/domain/payments/walletResolutionService', () => ({
  getSellerUserId: (...a: unknown[]) => getSellerUserId(...a),
}));
vi.mock('@/services/currency/rates.server', () => ({
  convertToBtcOrNull: async (n: number) => n / 50_000,
  ratesAtReceiptOrNull: async () => ({ CHF: 50_000 }),
}));

import type { Mock } from 'vitest';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { sellerConfirmPayment, sellerDenyPayment } from '@/domain/payments/paymentFlowService';
import { reportDirectPayment, type DirectPaymentInput } from '@/domain/payments/directPayments';
import { getAdminClient } from '@/lib/supabase/admin';
import { createFakeSupabase } from '../../../../test-utils/fakeSupabase';

const SELLER = 'anna';
const BUYER = 'ben';
const product = { id: 'p1', title: 'Pizza', price: 5, currency: 'CHF', tags: [] };

function world(published = true) {
  const tables = {
    [ENTITY_REGISTRY.product.tableName]: [product],
    [ENTITY_REGISTRY.project.tableName]: [{ id: 'j1', title: 'Roof' }],
    [ENTITY_REGISTRY.service.tableName]: [{ id: 's1', title: 'Massage' }],
    [DATABASE_TABLES.PAYMENT_METHODS]: [
      { id: 'w1', profile_id: SELLER, method: 'twint', handle: '+4179', is_active: true },
      { id: 'w2', profile_id: 'mallory', method: 'paypal', handle: 'm', is_active: true },
    ],
    [DATABASE_TABLES.PROFILES]: [{ id: BUYER, username: 'ben', name: 'Ben' }],
    [DATABASE_TABLES.PAYMENT_INTENTS]: [],
    [DATABASE_TABLES.ORDERS]: [],
    [DATABASE_TABLES.CONTRIBUTIONS]: [],
  };
  const admin = createFakeSupabase(tables, { rpc: { decrement_inventory: { data: null } } });
  (getAdminClient as Mock).mockReturnValue(admin.client);
  const viewer = createFakeSupabase(published ? tables : {});
  return { admin, viewer };
}
type World = ReturnType<typeof world>;

const yes = async () => true;
const say = (w: World, over: Partial<DirectPaymentInput> = {}, guard = yes) =>
  reportDirectPayment(
    w.viewer.client,
    { to: { entityType: 'product', entityId: 'p1' }, wayId: 'w1', payerId: BUYER, ...over },
    guard
  );
const rows = (w: World, table: string) => w.admin.tables[table];

beforeEach(() => {
  vi.clearAllMocks();
  getSellerUserId.mockResolvedValue(SELLER);
});

describe('saying "I’ve paid" for a listing', () => {
  it('writes an unpaid order at the listing’s own price, and asks the seller', async () => {
    const w = world();
    // The amount in the call is not what a priced listing costs.
    await say(w, { amount: { value: 1, currency: 'CHF' } });
    expect(rows(w, DATABASE_TABLES.PAYMENT_INTENTS)[0]).toMatchObject({
      status: 'buyer_confirmed',
      payment_method: 'direct',
      direct_method: 'twint',
      stated_amount: 5,
      stated_currency: 'CHF',
      seller_id: SELLER,
      buyer_id: BUYER,
    });
    expect(rows(w, DATABASE_TABLES.ORDERS)[0]).toMatchObject({ status: 'pending_payment' });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0][0]).toMatchObject({ userId: SELLER });
    expect(dispatch.mock.calls[0][0].message).toMatch(/^ben says/);
    expect(dispatch.mock.calls[0][0].message).toContain('Twint');
  });

  it('a second tap makes no second order', async () => {
    const w = world();
    await say(w);
    await say(w);
    expect(rows(w, DATABASE_TABLES.ORDERS)).toHaveLength(1);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('support of a project becomes a contribution', async () => {
    const w = world();
    await say(w, {
      to: { entityType: 'project', entityId: 'j1' },
      amount: { value: 20, currency: 'CHF' },
    });
    expect(rows(w, DATABASE_TABLES.CONTRIBUTIONS)).toHaveLength(1);
    expect(rows(w, DATABASE_TABLES.ORDERS)).toHaveLength(0);
  });

  it.each([
    ['a listing the payer cannot see', false, {}],
    ['somebody else’s way to be paid', true, { wayId: 'w2' }],
    ['the owner paying themselves', true, { payerId: SELLER }],
    ['a buyer without account or name', true, { payerId: null }],
    ['a service, which is booked first', true, { to: { entityType: 'service', entityId: 's1' } }],
    ['support with no amount', true, { to: { entityType: 'project', entityId: 'j1' } }],
  ] as const)('refuses %s and writes nothing', async (_, published, over) => {
    const w = world(published);
    await expect(say(w, over as Partial<DirectPaymentInput>)).rejects.toThrow();
    expect(rows(w, DATABASE_TABLES.PAYMENT_INTENTS)).toHaveLength(0);
  });

  it('stops a flood of claims at one recipient', async () => {
    const w = world();
    await expect(say(w, {}, async () => false)).rejects.toThrow(/Too many/);
    expect(rows(w, DATABASE_TABLES.PAYMENT_INTENTS)).toHaveLength(0);
  });
});

describe('the seller’s answer', () => {
  it('"It arrived" pays the order and tells the buyer', async () => {
    const w = world();
    const { payment_intent: pi } = await say(w);
    await sellerConfirmPayment(w.admin.client, pi.id, SELLER);
    expect(rows(w, DATABASE_TABLES.PAYMENT_INTENTS)[0].status).toBe('paid');
    expect(rows(w, DATABASE_TABLES.ORDERS)[0].status).toBe('paid');
    expect(dispatch.mock.calls.some(([n]) => n.userId === BUYER && /got your/.test(n.title))).toBe(
      true
    );
  });

  it('"Not yet" leaves the order unpaid, and the buyer can report again', async () => {
    const w = world();
    const { payment_intent: pi } = await say(w);
    await sellerDenyPayment(pi.id, SELLER);
    expect(rows(w, DATABASE_TABLES.PAYMENT_INTENTS)[0].status).toBe('failed');
    expect(rows(w, DATABASE_TABLES.ORDERS)[0].status).toBe('pending_payment');
    await say(w);
    expect(rows(w, DATABASE_TABLES.PAYMENT_INTENTS)).toHaveLength(2);
  });

  it('nobody but the seller can give it', async () => {
    const w = world();
    const { payment_intent: pi } = await say(w);
    await expect(sellerConfirmPayment(w.admin.client, pi.id, BUYER)).rejects.toThrow();
    await expect(sellerDenyPayment(pi.id, BUYER)).rejects.toThrow();
    expect(rows(w, DATABASE_TABLES.PAYMENT_INTENTS)[0].status).toBe('buyer_confirmed');
  });
});
