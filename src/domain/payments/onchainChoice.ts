/**
 * The same person, paid on-chain although they take Lightning.
 *
 * Lightning is offered first because it settles in seconds. A large amount can
 * be more than a Lightning wallet may send or receive at once, and some payers
 * only hold coins on-chain, so the payer may ask for the address instead.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { routedWalletId } from '@/domain/money-routes/service';
import { logger } from '@/utils/logger';
import type { ResolvedWallet } from './types';
import { onchainResolution, pickOnchainWallet } from './walletResolutionService';

/** Below this the network fee eats too much of the payment to suggest it. */
const ONCHAIN_WORTH_IT_BTC = 0.0001;

/** Null when there is nothing to offer. Never throws: it is a choice, not the payment. */
export async function resolveOnchainInstead(
  admin: SupabaseClient,
  userId: string,
  amountBtc: number
): Promise<ResolvedWallet | null> {
  if (amountBtc < ONCHAIN_WORTH_IT_BTC) {
    return null;
  }
  try {
    const { data } = await admin
      .from(DATABASE_TABLES.WALLETS)
      .select('id, address_or_xpub, wallet_type')
      .eq('profile_id', userId)
      .eq('is_active', true)
      .order('is_primary', { ascending: false })
      .order('created_at', { ascending: true });
    const wallets = (data ?? []) as Array<{
      id: string;
      address_or_xpub: string | null;
      wallet_type: string | null;
    }>;
    // The owner's own rule for where money goes holds here too.
    const routed = await routedWalletId(
      admin,
      userId,
      wallets.map(w => w.id)
    );
    const wallet = pickOnchainWallet(routed ? wallets.filter(w => w.id === routed) : wallets);
    return wallet ? onchainResolution(wallet.id, wallet.address_or_xpub) : null;
  } catch (error) {
    logger.warn('on-chain choice lookup failed', { error: String(error) }, 'Payments');
    return null;
  }
}
