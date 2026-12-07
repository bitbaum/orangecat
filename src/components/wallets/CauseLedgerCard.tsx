import Link from '@/components/ui/Link';
import { ArrowRight, BookOpenCheck } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { sharedWalletSentence } from '@/config/cause-ledger';
import type { CauseLedgerSharing } from '@/services/wallets/causeLedger';

/**
 * "Where the money went", on the entity's own page — the record a reader
 * deciding whether to fund it can check. Shown only when its owner made the
 * fundraise fully public (services/wallets/causeLedger decides). It states the
 * wallet is shared when it is, here as well as on the ledger, because that is
 * exactly what a supporter of one cause among several wants to know first.
 */
export default function CauseLedgerCard({
  entityType,
  entityId,
  entityTitle,
  payments,
  sharing,
}: {
  entityType: string;
  entityId: string;
  entityTitle: string;
  payments: number;
  sharing: CauseLedgerSharing;
}) {
  const shared = sharedWalletSentence(sharing, entityTitle);
  return (
    <div className="rounded-lg border border-subtle bg-surface-base p-4">
      <div className="flex items-start gap-3">
        <div className="rounded-md border border-subtle bg-surface-page p-2">
          <BookOpenCheck className="h-5 w-5 text-fg-secondary" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-fg-primary">Where the money went</h3>
          <p className="mt-1 text-sm text-fg-secondary">
            {payments === 0
              ? 'Every payment made for this will be listed, with what happened to it, read from the blockchain.'
              : `${payments} ${payments === 1 ? 'payment' : 'payments'} made for this, and what happened to each, read from the blockchain.`}
          </p>
          {shared && <p className="mt-2 text-xs text-fg-tertiary">{shared}</p>}
        </div>
      </div>
      <Link
        href={ROUTES.LEDGERS.VIEW(entityType, entityId)}
        className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-md border border-subtle px-3 py-2 text-sm font-medium text-fg-primary transition-colors hover:border-strong hover:bg-surface-raised/40"
      >
        See where the money went
        <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
