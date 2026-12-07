'use client';

import Link from '@/components/ui/Link';
import { ArrowRight, Settings2, Star } from 'lucide-react';
import Button from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import { WALLET_CATEGORIES, type Wallet } from '@/types/wallet';
import { getWalletReceiveHandle } from '@/lib/wallet-receive-handle';
import { measuredBalanceBtc } from '@/lib/wallet-goal';
import { duplicatesOf } from '@/lib/wallets/destinations';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';

/**
 * The owner's own Wallets tab: what they have and where to change it.
 *
 * It used to be the visitor's tab, headed "Support This Profile", offering the
 * owner buttons to pay themselves and no way to edit (review 2026-12-07, O1).
 * Now: one "Manage" that goes where wallets are edited, each wallet with what
 * it holds when that was actually read, and a plain warning where two rows land
 * in the same place.
 */
export default function ProfileWalletsOwner({ wallets }: { wallets: Wallet[] }) {
  const { formatAmountBtc } = useDisplayCurrency();
  const duplicates = duplicatesOf(wallets);

  return (
    <div className="space-y-4" data-wallet-section>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-fg-primary">Your wallets</h3>
          <p className="mt-1 text-sm text-fg-secondary">
            Visitors see one Pay button; the money lands in these.
          </p>
        </div>
        <Button
          href={ROUTES.DASHBOARD.WALLETS}
          variant="outline"
          size="sm"
          className="min-h-11 flex-shrink-0"
        >
          <Settings2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Manage
        </Button>
      </div>

      <ul className="divide-y divide-default overflow-hidden rounded-lg border border-default">
        {wallets.map(wallet => {
          const handle = getWalletReceiveHandle(wallet);
          const onchain = handle.kind === 'onchain';
          const measured = onchain ? measuredBalanceBtc(wallet) : null;
          const same = duplicates.get(wallet.id) ?? [];
          return (
            <li key={wallet.id}>
              <Link
                href={ROUTES.WALLETS.VIEW(wallet.id)}
                className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-raised"
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate font-medium text-fg-primary">{wallet.label}</span>
                    {wallet.is_primary && (
                      <Star
                        className="h-3.5 w-3.5 flex-shrink-0 fill-fg-primary text-fg-primary"
                        aria-label="Primary"
                      />
                    )}
                  </span>
                  <span className="block text-xs text-fg-secondary">
                    {onchain ? 'Bitcoin' : 'Lightning'} ·{' '}
                    {WALLET_CATEGORIES[wallet.category]?.label ?? 'General'}
                  </span>
                  {same.length > 0 && (
                    <span className="block text-xs text-status-warning">
                      Same place as {same.map(s => `“${s.label}”`).join(', ')}. Merge it under
                      Manage.
                    </span>
                  )}
                </span>
                <span className="flex flex-shrink-0 items-center gap-2">
                  {onchain && (
                    <span
                      className={`text-sm tabular-nums ${measured === null ? 'text-fg-tertiary' : 'font-semibold text-bitcoin-text'}`}
                    >
                      {measured === null ? 'Not checked yet' : formatAmountBtc(measured)}
                    </span>
                  )}
                  <ArrowRight className="h-4 w-4 text-fg-tertiary" aria-hidden="true" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
