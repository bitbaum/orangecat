import Link from '@/components/ui/Link';
import { ArrowRight, BookOpenCheck, Bitcoin } from 'lucide-react';
import Button from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import { WALLET_CATEGORIES, type Wallet } from '@/types/wallet';
import { uniqueDestinations } from '@/lib/wallets/destinations';

/**
 * A visitor's Wallets tab: how to pay this person, then what they are raising
 * for.
 *
 * It used to be one card per wallet row, each with its own QR code and its own
 * orange "Send with Wallet" button, the same Lightning address twice, internal
 * labels, and the primary wallet with no way to pay at all (review 2026-12-07,
 * V1). The Pay flow already picks Lightning or a fresh Bitcoin address, so it
 * is the one action here; each wallet becomes a row that says what it is for
 * and leads to its own page (its pay panel, and its ledger when published).
 */
export default function ProfileWalletsVisitor({
  wallets,
  ownerName,
  payHref,
}: {
  wallets: Wallet[];
  ownerName: string;
  payHref: string | null;
}) {
  const rows = uniqueDestinations(wallets);

  return (
    <div className="space-y-4" data-wallet-section>
      {payHref && (
        <div className="oc-surface p-5">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-fg-primary">
            <Bitcoin className="h-5 w-5 text-bitcoinOrange" aria-hidden="true" />
            Pay {ownerName}
          </h3>
          <p className="mt-1 text-sm text-fg-secondary">
            In Bitcoin, straight to their own wallet. OrangeCat never holds the money.
          </p>
          <Button
            href={payHref}
            className="mt-4 min-h-11 w-full bg-bitcoinOrange text-on-accent hover:bg-bitcoinOrange/90"
          >
            Pay {ownerName}
          </Button>
        </div>
      )}

      {rows.length > 0 && (
        <section aria-labelledby="wallet-funds-heading">
          <h3
            id="wallet-funds-heading"
            className="mb-2 text-xs font-medium uppercase tracking-caps text-fg-secondary"
          >
            {rows.length === 1 ? 'Their wallet' : 'Their wallets'}
          </h3>
          <ul className="divide-y divide-default overflow-hidden rounded-lg border border-default">
            {rows.map(wallet => (
              <li key={wallet.id}>
                <Link
                  href={ROUTES.WALLETS.VIEW(wallet.id)}
                  className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-raised"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-fg-primary">
                      {wallet.label}
                    </span>
                    <span className="flex items-center gap-1.5 text-xs text-fg-secondary">
                      {WALLET_CATEGORIES[wallet.category]?.label ?? 'General'}
                      {wallet.open_accounting && (
                        <>
                          <span aria-hidden="true">·</span>
                          <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Balance and transactions
                        </>
                      )}
                    </span>
                  </span>
                  <ArrowRight
                    className="h-4 w-4 flex-shrink-0 text-fg-tertiary"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
