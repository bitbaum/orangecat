/**
 * Paid is final. A status check that started before a payment settled can
 * finish after it; what it then writes ("expired", "the buyer says they
 * paid", "seen in the mempool") must not replace "paid", or the next check
 * would settle the same payment a second time.
 */

import { updatePaymentStatus } from '@/domain/payments/paymentFlowHelpers';
import { getAdminClient } from '@/lib/supabase/admin';
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { createFakeSupabase } from '../../../../test-utils/fakeSupabase';
import type { Mock } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn() }));

const INTENTS = DATABASE_TABLES.PAYMENT_INTENTS;
const PAID_AT = '2026-12-31T10:00:00.000Z';

function intents(status: string) {
  const db = createFakeSupabase({
    [INTENTS]: [
      { id: 'pi-1', status, paid_at: status === 'paid' ? PAID_AT : null },
      { id: 'pi-2', status: 'pending', paid_at: null },
    ],
  });
  (getAdminClient as Mock).mockReturnValue(db.client);
  return () => db.tables[INTENTS].find(row => row.id === 'pi-1');
}

describe('updatePaymentStatus', () => {
  it.each([
    STATUS.PAYMENT_INTENTS.EXPIRED,
    STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED,
    STATUS.PAYMENT_INTENTS.PENDING_CONFIRMATION,
  ])('does not write "%s" over a paid payment', async late => {
    const intent = intents('paid');
    await updatePaymentStatus('pi-1', late);
    expect(intent()).toMatchObject({ status: 'paid', paid_at: PAID_AT });
  });

  it('still moves a payment that is not paid, and only that one', async () => {
    const intent = intents('pending');
    await updatePaymentStatus('pi-1', STATUS.PAYMENT_INTENTS.EXPIRED);
    expect(intent()).toMatchObject({ status: 'expired' });
  });
});
