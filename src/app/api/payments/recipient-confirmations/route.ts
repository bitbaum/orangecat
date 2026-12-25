import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiBadRequest, apiForbidden, apiSuccess } from '@/lib/api/standardResponse';
import { isValidEntityType } from '@/config/entity-registry';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSellerUserId } from '@/domain/payments';
import { payerLabel } from '@/domain/payments/payerLabel';
import { getAdminClient } from '@/lib/supabase/admin';
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';

const COLUMNS =
  'id, amount_btc, description, created_at, guest_name, buyer_id, direct_method, stated_amount, stated_currency';

/** Who says they paid. Someone with an account told this person so, by name. */
async function withPayerNames<T extends { buyer_id: string | null; direct_method: string | null }>(
  rows: T[]
) {
  const admin = getAdminClient() as unknown as SupabaseClient;
  return Promise.all(
    rows.map(async ({ buyer_id, ...row }) => ({
      ...row,
      payer_name: buyer_id && row.direct_method ? await payerLabel(admin, buyer_id) : null,
    }))
  );
}

export const GET = withAuth(async (request: AuthenticatedRequest) => {
  // No listing named: everything answered in one place, which is payments to the
  // person (they have no page) and every payment made in another app.
  if (!request.nextUrl.searchParams.has('entity_type')) {
    const { data, error } = await request.supabase
      .from(DATABASE_TABLES.PAYMENT_INTENTS)
      .select(COLUMNS)
      .eq('seller_id', request.user.id)
      .or('entity_id.is.null,payment_method.eq.direct')
      .eq('status', STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) {
      throw error;
    }
    return apiSuccess(await withPayerNames(data ?? []), { cache: 'NONE' });
  }
  const entityType = request.nextUrl.searchParams.get('entity_type');
  const entityId = request.nextUrl.searchParams.get('entity_id');
  if (!entityType || !isValidEntityType(entityType) || !entityId) {
    return apiBadRequest('Invalid entity');
  }
  const sellerId = await getSellerUserId(request.supabase, entityType, entityId);
  if (sellerId !== request.user.id) {
    return apiForbidden('Only the recipient can review confirmations');
  }

  const { data, error } = await request.supabase
    .from(DATABASE_TABLES.PAYMENT_INTENTS)
    .select(COLUMNS)
    .eq('seller_id', request.user.id)
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .neq('payment_method', 'direct')
    .eq('status', STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) {
    throw error;
  }
  return apiSuccess(data ?? [], { cache: 'NONE' });
});
