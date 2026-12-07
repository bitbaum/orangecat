/**
 * EntityFunding — a fund's progress, with "raised" taken from what was paid.
 *
 * The progress card read a stored total (`total_raised`, `funding_raised_btc`)
 * that nothing ever updates, so every public cause said "Be the first to back
 * this" directly above its own ledger total of real, settled payments. The
 * settled contributions ledger (get_entity_funding_stats) is the only source
 * that moves when someone pays, so it decides here whenever the owner has made
 * the total public.
 *
 * A goal in a fiat currency is compared with the BTC raised at today's rate;
 * with no rate we can stand behind, the BTC total is shown on its own rather
 * than a progress bar built on a guess. A private fundraise publishes nothing
 * new: it keeps the stored figures, as before.
 */

import FundingProgress from '@/components/public/FundingProgress';
import EntityLedgerTotal from '@/components/public/EntityLedgerTotal';
import { createServerClient } from '@/lib/supabase/server';
import { getEntityFundingStats } from '@/services/wallets/funding-stats';
import { ratesAtReceiptOrNull } from '@/services/currency/rates.server';
import type { EntityType } from '@/config/entity-registry';

interface EntityFundingProps {
  entityType: EntityType;
  entityId: string;
  goal: number;
  currency: string;
  /** The stored figure, used only when the owner keeps the total private. */
  storedRaised: number;
}

export default async function EntityFunding({
  entityType,
  entityId,
  goal,
  currency,
  storedRaised,
}: EntityFundingProps) {
  const supabase = await createServerClient();
  const stats = await getEntityFundingStats(supabase, entityType, entityId);

  if (!stats) {
    return <FundingProgress raised={storedRaised} goal={goal} currency={currency} />;
  }

  const code = currency.toUpperCase();
  if (code === 'BTC') {
    return (
      <FundingProgress
        raised={stats.totalBtc}
        goal={goal}
        currency="BTC"
        supportersCount={stats.contributorCount}
      />
    );
  }

  const rate = goal > 0 ? (await ratesAtReceiptOrNull())?.[code] : undefined;
  if (rate) {
    return (
      <FundingProgress
        raised={stats.totalBtc * rate}
        goal={goal}
        currency={code}
        supportersCount={stats.contributorCount}
      />
    );
  }

  // No fiat goal to measure against, or no trustworthy rate: the BTC total,
  // from the ledger, on its own.
  return stats.contributorCount > 0 || goal <= 0 ? (
    <EntityLedgerTotal entityType={entityType} entityId={entityId} />
  ) : (
    <FundingProgress raised={0} goal={goal} currency={code} />
  );
}
