/**
 * EntityCauseLedger — the server half of CauseLedgerCard for entity detail
 * configs: resolves whether this entity publishes where its money went and
 * renders the link, or nothing. Sits beside EntityLedgerTotal, which shows how
 * much came in; this leads to what happened to it, payment by payment, even
 * when the wallet also receives for other things.
 */

import CauseLedgerCard from '@/components/wallets/CauseLedgerCard';
import { readCauseLedgerSummary } from '@/services/wallets/causeLedger';
import type { EntityType } from '@/config/entity-registry';

export default async function EntityCauseLedger({
  entityType,
  entityId,
  entityTitle,
}: {
  entityType: EntityType;
  entityId: string;
  entityTitle: string;
}) {
  const summary = await readCauseLedgerSummary(entityType, entityId);
  return summary ? (
    <CauseLedgerCard
      entityType={entityType}
      entityId={entityId}
      entityTitle={entityTitle}
      payments={summary.payments}
      sharing={summary.sharing}
    />
  ) : null;
}
