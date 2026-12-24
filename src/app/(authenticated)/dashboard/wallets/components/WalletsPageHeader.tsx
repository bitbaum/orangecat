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
import { OTHER_WAYS_LINE } from '@/config/pay-destination';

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
            A wallet is where Bitcoin paid to you lands. Add one to switch on your Lightning
            address, or several to keep rent, food or a savings goal apart. {OTHER_WAYS_LINE}
          </p>
          <p className="lg:hidden text-sm text-fg-secondary mb-3">
            Add a wallet to be paid in Bitcoin. {OTHER_WAYS_LINE}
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
