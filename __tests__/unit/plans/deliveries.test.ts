/**
 * A paid plan is started in its app, once, and sent again until it is.
 * The two apps and the database are stand-ins here; the receipt is signed and
 * checked for real.
 */
import { generateKeyPairSync } from 'node:crypto';
import { createLocalJWKSet, jwtVerify } from 'jose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { heidiPassTags } from '@/config/heidi-passes';
import { passTags } from '@/config/loki-passes';
import { PLAN_SELLER_USER_ID } from '@/config/plan-products';
import type { PaymentIntent } from '@/domain/payments/types';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]> }));

/** As much of a query builder as this service uses. */
function from(name: string) {
  const rows = () => (db.tables[name] ??= []);
  const tests: ((row: Row) => boolean)[] = [];
  let act: () => Row[] = () => rows().filter(row => tests.every(t => t(row)));
  const query = {
    select: () => query,
    order: () => query,
    limit: () => query,
    eq: (k: string, v: unknown) => (tests.push(r => r[k] === v), query),
    is: (k: string, v: unknown) => (tests.push(r => (r[k] ?? null) === v), query),
    not: (k: string) => (tests.push(r => (r[k] ?? null) !== null), query),
    in: (k: string, v: unknown[]) => (tests.push(r => v.includes(r[k])), query),
    gte: (k: string, v: string) => (tests.push(r => String(r[k]) >= v), query),
    lte: (k: string, v: string) => (tests.push(r => String(r[k]) <= v), query),
    update: (patch: Row) => {
      const find = act;
      act = () => find().map(row => Object.assign(row, patch));
      return query;
    },
    upsert: (row: Row) => {
      act = () => {
        const old = rows().find(r => r.payment_intent_id === row.payment_intent_id);
        return old
          ? [Object.assign(old, row)]
          : (rows().push({ attempts: 0, paid_at: null, delivered_at: null, ...row }), [row]);
      };
      return query;
    },
    maybeSingle: async () => ({ data: act().map(r => ({ ...r }))[0] ?? null, error: null }),
    then: (done: (v: unknown) => unknown) =>
      Promise.resolve({ data: act().map(r => ({ ...r })), error: null }).then(done),
  };
  return query;
}
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => ({ from }) }));
vi.mock('@/domain/actors', () => ({ getUserActorId: async () => 'actor-of-buyer' }));
const loki = vi.hoisted(() => vi.fn());
vi.mock('@/services/loki/signed-post', () => ({ postSignedToLoki: loki }));
const tell = vi.hoisted(() => vi.fn());
vi.mock('@/services/notifications/dispatcher', () => ({
  NotificationDispatcher: { dispatch: tell },
}));

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.OAUTH_JWT_PRIVATE_KEY = Buffer.from(
  privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
).toString('base64');
process.env.OAUTH_JWT_KID = 'test-key';

import { planPurchase } from '@/domain/payments/planPurchase';
import { getPublicJwks, verifyAccessToken } from '@/lib/oauth/keys';
import { runPlanDeliveries, startPaidPlan, waitAfter } from '@/services/plans/deliveries';

const STRANGER = '22222222-2222-4222-8222-222222222222';
const COOKIE = 'plan_order=heidi.plus-month.hp_order12345.prod-heidi';
const heidi = vi.fn();

const payment = (over: Partial<PaymentIntent> = {}): PaymentIntent =>
  ({
    id: 'pay-1',
    seller_id: PLAN_SELLER_USER_ID,
    buyer_id: 'buyer',
    entity_type: 'product',
    entity_id: 'prod-heidi',
    intent_kind: 'purchase',
    amount_btc: 0.0001,
    status: 'paid',
    paid_at: new Date().toISOString(),
    ...over,
  }) as unknown as PaymentIntent;

const deliveries = () => db.tables.plan_deliveries ?? [];
const receipts = () =>
  heidi.mock.calls.map(([, init]) => JSON.parse((init as { body: string }).body).receipt as string);
/** The wait is over. */
const later = () => deliveries().forEach(d => (d.next_attempt_at = new Date(0).toISOString()));

beforeEach(() => {
  db.tables = {
    user_products: [
      { id: 'prod-heidi', tags: heidiPassTags('plus-month', 30), price: 9, currency: 'CHF' },
      { id: 'prod-loki', tags: passTags('pro', 30), price: 40, currency: 'CHF' },
      { id: 'prod-soap', tags: ['soap'], price: 5, currency: 'CHF' },
    ],
  };
  tell.mockReset();
  loki.mockReset().mockResolvedValue({ ok: true, status: 200, body: '' });
  heidi.mockReset().mockImplementation(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', heidi);
});

const buyHeidi = async (pi = payment()) => {
  const plan = await planPurchase('product', 'prod-heidi', PLAN_SELLER_USER_ID, COOKIE);
  await plan!.note(pi.id);
  return pi;
};

describe('buying a Heidi plan', () => {
  it('is refused before any payment when nobody was chosen in Heidi', async () => {
    for (const cookies of [null, '', 'plan_order=heidi.max-year.hp_order12345.prod-heidi']) {
      await expect(
        planPurchase('product', 'prod-heidi', PLAN_SELLER_USER_ID, cookies)
      ).rejects.toThrow('Choose this plan in Heidi first');
    }
    expect(deliveries()).toEqual([]);
  });

  it('starts nothing until it is paid, then hands Heidi a receipt it can check', async () => {
    const pi = await buyHeidi();
    await runPlanDeliveries();
    expect(heidi).not.toHaveBeenCalled();

    await startPaidPlan(pi);
    expect(heidi.mock.calls[0][0]).toBe('https://fragheidi.ch/api/pay/orangecat/receipt');
    const [token] = receipts();
    const { payload, protectedHeader } = await jwtVerify(
      token,
      createLocalJWKSet(await getPublicJwks()),
      {
        issuer: 'https://orangecat.ch/receipts',
        audience: 'https://fragheidi.ch',
        typ: 'purchase+jwt',
      }
    );
    expect(protectedHeader).toMatchObject({ alg: 'RS256', kid: 'test-key' });
    expect(payload).toMatchObject({
      jti: 'pay-1',
      order: 'hp_order12345',
      plan: 'plus-month',
      days: 30,
      price: 9,
      currency: 'CHF',
    });
    expect(payload.exp! - payload.iat!).toBe(600);
    // Nothing about who paid leaves with it, and it signs nobody in.
    expect(payload.sub).toBeUndefined();
    expect(await verifyAccessToken(token)).toBeNull();
    expect(deliveries()[0].delivered_at).toBeTruthy();
  });

  it('is sent once, however often the payment is looked at', async () => {
    const pi = await buyHeidi();
    db.tables.payment_intents = [pi as unknown as Row];
    await Promise.all([startPaidPlan(pi), startPaidPlan(pi)]);
    later();
    await runPlanDeliveries();
    expect(heidi).toHaveBeenCalledTimes(1);
  });

  it('is sent again until Heidi says yes, and the seller hears of it once', async () => {
    const pi = await buyHeidi();
    db.tables.payment_intents = [pi as unknown as Row];
    heidi.mockRejectedValue(new Error('down'));
    await startPaidPlan(pi);
    await runPlanDeliveries();
    expect(heidi).toHaveBeenCalledTimes(1); // not before its time
    for (let i = 0; i < 6; i++) {
      later();
      await runPlanDeliveries();
    }
    expect(heidi).toHaveBeenCalledTimes(7);
    expect(tell).toHaveBeenCalledTimes(1);
    expect(deliveries()[0].last_error).toContain('down');

    heidi.mockImplementation(async () => new Response('{}', { status: 200 }));
    later();
    expect(await runPlanDeliveries()).toEqual({ due: 1, done: 1 });
    expect(await runPlanDeliveries()).toEqual({ due: 0, done: 0 });
  });

  it('is found by the worker when settling was cut off', async () => {
    db.tables.payment_intents = [(await buyHeidi()) as unknown as Row];
    await runPlanDeliveries();
    expect(heidi).toHaveBeenCalledTimes(1);
  });
});

describe('who may start a plan', () => {
  it('a product of another account is an ordinary product', async () => {
    for (const entity_id of ['prod-heidi', 'prod-loki']) {
      expect(await planPurchase('product', entity_id, STRANGER, COOKIE)).toBeNull();
      await startPaidPlan(payment({ entity_id, seller_id: STRANGER }));
    }
    expect(heidi).not.toHaveBeenCalled();
    expect(loki).not.toHaveBeenCalled();
    expect(deliveries()).toEqual([]);
  });

  it('an ordinary product and a gift start nothing', async () => {
    await startPaidPlan(payment({ entity_id: 'prod-soap' }));
    await startPaidPlan(payment({ entity_id: 'prod-loki', intent_kind: 'support' }));
    expect(loki).not.toHaveBeenCalled();
  });

  it('a Loki plan needs no order and is granted to the buyer', async () => {
    const plan = await planPurchase('product', 'prod-loki', PLAN_SELLER_USER_ID, null);
    await plan!.note('pay-2');
    await startPaidPlan(payment({ id: 'pay-2', entity_id: 'prod-loki' }));
    expect(loki.mock.calls[0][1]).toEqual({
      actorId: 'actor-of-buyer',
      plan: 'pro',
      periodDays: 30,
      externalId: 'pay-2',
      amountBtc: '0.0001',
    });
  });
});

it('waits longer after each try, never more than an hour', () => {
  expect([1, 2, 3, 4, 5, 6, 50].map(n => waitAfter(n) / 60_000)).toEqual([1, 1, 2, 5, 15, 60, 60]);
});
