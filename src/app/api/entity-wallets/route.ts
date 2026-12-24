import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiSuccess,
  apiError,
  apiCreated,
  apiBadRequest,
  apiRateLimited,
} from '@/lib/api/standardResponse';
import { DATABASE_TABLES, WALLET_CLIENT_COLUMNS } from '@/config/database-tables';
import { callRpc } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';
import { entityWalletLinkSchema } from '@/lib/validation/finance';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { ENTITY_TYPES, type EntityType } from '@/config/entity-registry';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/entity-wallets?entity_type=X&entity_id=Y  OR  ?wallet_id=X
export const GET = withAuth(async (request: AuthenticatedRequest) => {
  const { supabase } = request;
  const searchParams = request.nextUrl.searchParams;
  const entityType = searchParams.get('entity_type');
  const entityId = searchParams.get('entity_id');
  const walletId = searchParams.get('wallet_id');

  if (walletId) {
    if (!UUID_REGEX.test(walletId)) {
      return apiBadRequest('wallet_id must be a valid UUID');
    }
    // Get entities linked to a specific wallet
    const { data, error } = await supabase
      .from(DATABASE_TABLES.ENTITY_WALLETS)
      .select('*')
      .eq('wallet_id', walletId);

    if (error) {
      logger.error('Failed to fetch entity-wallets by wallet_id', {
        walletId,
        error: error.message,
      });
      return apiError('Failed to fetch linked entities', 'FETCH_ERROR', 500);
    }
    return apiSuccess(data || []);
  }

  if (!entityType || !entityId) {
    return apiBadRequest('entity_type and entity_id are required (or wallet_id)');
  }

  if (!UUID_REGEX.test(entityId)) {
    return apiBadRequest('entity_id must be a valid UUID');
  }

  if (!ENTITY_TYPES.includes(entityType as EntityType)) {
    return apiBadRequest(`entity_type must be one of: ${ENTITY_TYPES.join(', ')}`);
  }

  // Get wallets linked to a specific entity, with joined wallet data
  const { data, error } = await supabase
    .from(DATABASE_TABLES.ENTITY_WALLETS)
    // wallets(*) breaks under the column-grant lockdown (20260802120000): the
    // authenticated role holds only WALLET_CLIENT_COLUMNS, and a star-select
    // against a column-subset grant is 42501 — which made this endpoint error,
    // the edit form lose the existing link, and saves create duplicate
    // is_primary rows. Embed exactly the granted columns.
    .select(`*, wallet:${DATABASE_TABLES.WALLETS}(${WALLET_CLIENT_COLUMNS})`)
    .eq('entity_type', entityType)
    .eq('entity_id', entityId);

  if (error) {
    logger.error('Failed to fetch entity-wallets', { entityType, entityId, error: error.message });
    return apiError('Failed to fetch linked wallets', 'FETCH_ERROR', 500);
  }

  return apiSuccess(data || []);
});

// POST /api/entity-wallets - Create a wallet-entity link
export const POST = withAuth(async (request: AuthenticatedRequest) => {
  const { user, supabase } = request;

  // Rate limiting
  const rl = await rateLimitWriteAsync(user.id);
  if (!rl.success) {
    return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
  }

  // Zod validation
  const body = await request.json();
  const result = entityWalletLinkSchema.safeParse(body);

  if (!result.success) {
    return apiBadRequest('Validation failed', result.error.flatten());
  }

  const { wallet_id, entity_type, entity_id } = result.data;

  // Verify the user owns this wallet
  const { data: wallet, error: walletError } = await supabase
    .from(DATABASE_TABLES.WALLETS)
    .select('id, profile_id')
    .eq('id', wallet_id)
    .single();

  if (walletError || !wallet) {
    return apiError('Wallet not found', 'NOT_FOUND', 404);
  }

  if (wallet.profile_id !== user.id) {
    return apiError('You can only link your own wallets', 'FORBIDDEN', 403);
  }

  // The link decides where money for this thing goes, so the thing must be
  // theirs too. The row rule asks the same; this one answers in words.
  const { data: runsIt } = await callRpc(supabase, 'i_run_entity', {
    p_type: entity_type,
    p_entity_id: entity_id,
  });
  if (runsIt !== true) {
    return apiError('Only who runs this can choose which wallet is paid', 'FORBIDDEN', 403);
  }

  const { data, error } = await supabase
    .from(DATABASE_TABLES.ENTITY_WALLETS)
    .insert({
      wallet_id,
      entity_type,
      entity_id,
      is_primary: true,
      created_by: user.id,
    })
    .select()
    .single();

  if (error) {
    // Handle unique constraint violation
    if (error.code === '23505') {
      return apiError('This wallet is already linked to this entity', 'DUPLICATE', 409);
    }
    logger.error('Failed to create entity-wallet link', {
      wallet_id,
      entity_type,
      entity_id,
      error: error.message,
    });
    return apiError('Failed to link wallet', 'INSERT_ERROR', 500);
  }

  return apiCreated(data);
});
