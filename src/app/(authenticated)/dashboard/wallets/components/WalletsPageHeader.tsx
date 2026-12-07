/**
 * Wallets Page Header
 *
 * Header component for the wallets page.
 *
 * Created: 2025-01-30
 * Last Modified: 2025-01-30
 */

'use client';

import { PageHeading } from '@/components/layout/PageHeading';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { MoneyTabs } from '@/components/money/MoneyTabs';

export function WalletsPageHeader({ hasWallets = false }: { hasWallets?: boolean }) {
  return (
    <div className="mb-6 lg:mb-8">
      <Breadcrumb items={[{ label: 'Wallets' }]} className="mb-4" />
      <PageHeading>Wallets</PageHeading>
      {/* One Money hub: Receive, Send, Request, Wallets and History switch here. */}
      <MoneyTabs className="mt-4 mb-4 max-w-xl" />
      {/* Two audiences, two lines. The first-time line ("Add a wallet to start
          receiving") was also shown to people with wallets, who already
          receive and came to see where their money is. */}
      {hasWallets ? (
        <p className="text-sm lg:text-base text-fg-secondary mb-3 lg:mb-4 max-w-2xl">
          What each wallet holds, and which payments to you land in it.
        </p>
      ) : (
        <>
          <p className="hidden lg:block text-fg-secondary mb-4 max-w-2xl">
            Wallets are how you get paid on OrangeCat. Add one to switch on your Lightning address,
            and create separate wallets when you want to track a specific need — rent, food, medical
            costs, or a one‑time savings goal.
          </p>
          <p className="lg:hidden text-sm text-fg-secondary mb-3">
            Add a wallet to start receiving Bitcoin
          </p>
        </>
      )}

      {/* The "About Bitcoin Wallets" banner that used to sit here repeated the
          description above it and the sidebar explainer beside it — three
          explainers before the first control. Removed; the two that remain do
          different jobs (framing, then field-level guidance). */}
    </div>
  );
}
