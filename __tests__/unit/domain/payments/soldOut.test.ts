/**
 * A product with none left is not sold. Stock is lowered after a payment
 * settles and stops at zero, so the refusal has to come before an invoice is
 * made, on every way of starting a purchase: signed in, without an account,
 * and "I paid another way".
 */

import { productIsSoldOut } from '@/domain/payments/stock';
import { initiatePayment } from '@/domain/payments/paymentInitiation';
import { GuestPurchaseError, initiateGuestPurchase } from '@/domain/payments/guestPurchase';
import { DirectPaymentError, reportDirectPayment } from '@/domain/payments/directPayments';
import { mapKnownPaymentError } from '@/domain/payments/knownPaymentErrors';
import { generateInvoice } from '@/domain/payments/invoiceGenerationService';
import { getSellerUserId } from '@/domain/payments/walletResolutionService';
import { getAdminClient } from '@/lib/supabase/admin';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { createFakeSupabase } from '../../../../test-utils/fakeSupabase';
import type { Mock } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn() }));
vi.mock('@/domain/payments/invoiceGenerationService', () => ({ generateInvoice: vi.fn() }));
vi.mock('@/domain/payments/walletResolutionService', () => ({
  getSellerUserId: vi.fn(),
  resolveSellerWallet: vi.fn(),
  resolveUserWallet: vi.fn(),
}));
vi.mock('@/lib/email/send-seller-notification', () => ({
  sendSellerPaymentNotification: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/services/notifications/dispatcher', () => ({
  NotificationDispatcher: { dispatch: vi.fn().mockResolvedValue(undefined) },
}));

const PRODUCTS = ENTITY_REGISTRY.product.tableName;

function shop(inventoryCount: number | null | undefined) {
  const db = createFakeSupabase({
    [PRODUCTS]: [
      { id: 'p1', title: 'Print', price: 20, currency: 'CHF', inventory_count: inventoryCount },
    ],
  });
  (getAdminClient as Mock).mockReturnValue(db.client);
  return db;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('productIsSoldOut', () => {
  it('is true only for a counted stock at zero', async () => {
    shop(0);
    await expect(productIsSoldOut('product', 'p1')).resolves.toBe(true);
  });

  it.each([
    ['some left', 3],
    ['one left', 1],
    ['not counted (-1)', -1],
    ['not counted (empty)', null],
  ])('is false with %s', async (_label, count) => {
    shop(count);
    await expect(productIsSoldOut('product', 'p1')).resolves.toBe(false);
  });

  it('is false for a product that is not there, and asks nothing for other things', async () => {
    shop(0);
    await expect(productIsSoldOut('product', 'missing')).resolves.toBe(false);
    (getAdminClient as Mock).mockClear();
    await expect(productIsSoldOut('project', 'p1')).resolves.toBe(false);
    await expect(productIsSoldOut('event', 'p1')).resolves.toBe(false);
    expect(getAdminClient).not.toHaveBeenCalled();
  });
});

describe('a sold-out product is refused before any invoice', () => {
  const nothingStarted = () => {
    expect(generateInvoice).not.toHaveBeenCalled();
    expect(getSellerUserId).not.toHaveBeenCalled();
  };

  it('for a signed-in buyer', async () => {
    const db = shop(0);
    await expect(
      initiatePayment(db.client, 'buyer', { entity_type: 'product', entity_id: 'p1' })
    ).rejects.toThrow('This product is sold out');
    nothingStarted();
    expect(db.inserts).toEqual([]);
    // …and the payment routes say so, instead of a general failure.
    expect(mapKnownPaymentError('This product is sold out')).toBe('This product is sold out.');
  });

  it('for a buyer without an account', async () => {
    const db = shop(0);
    const refused = await initiateGuestPurchase(db.client, {
      entityType: 'product',
      entityId: 'p1',
      name: 'Lena',
    }).catch(e => e);
    expect(refused).toBeInstanceOf(GuestPurchaseError);
    expect(refused).toMatchObject({ status: 409, message: 'This product is sold out' });
    nothingStarted();
    expect(db.inserts).toEqual([]);
  });

  it('for someone who says they paid another way', async () => {
    const db = shop(0);
    const refused = await reportDirectPayment(
      db.client,
      { to: { entityType: 'product', entityId: 'p1' }, wayId: 'way-1', payerId: 'buyer' },
      vi.fn() as never
    ).catch(e => e);
    expect(refused).toBeInstanceOf(DirectPaymentError);
    expect(refused).toMatchObject({ status: 409, message: 'This product is sold out' });
    nothingStarted();
    expect(db.inserts).toEqual([]);
  });

  it('lets a product with stock through to the seller checks', async () => {
    const db = shop(2);
    (getSellerUserId as Mock).mockResolvedValue(null);
    await expect(
      initiatePayment(db.client, 'buyer', { entity_type: 'product', entity_id: 'p1' })
    ).rejects.toThrow('Entity owner not found');
  });
});
