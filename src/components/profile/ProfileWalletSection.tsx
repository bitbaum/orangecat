'use client';

import { Bitcoin } from 'lucide-react';
import Button from '@/components/ui/Button';
import { type Wallet } from '@/types/wallet';
import BitcoinDonationCard from '@/components/bitcoin/BitcoinDonationCard';
import BitcoinWalletStatsCompact from '@/components/bitcoin/BitcoinWalletStatsCompact';
import { WalletsSkeleton } from '@/components/profile/ProfileSkeleton';
import { showsLegacyReceive } from '@/lib/wallets/shownReceiveMethods';
import { ROUTES } from '@/config/routes';
import ProfileWalletsOwner from '@/components/profile/ProfileWalletsOwner';
import ProfileWalletsVisitor from '@/components/profile/ProfileWalletsVisitor';

interface ProfileWalletSectionProps {
  wallets: Wallet[];
  loading: boolean;
  isOwnProfile: boolean;
  legacyBitcoinAddress?: string | null;
  legacyLightningAddress?: string | null;
  legacyBalance?: number | null;
  /** Who a visitor is paying, for "Pay <name>". */
  ownerName?: string;
  /** The person's pay page; null when they have no username to pay. */
  payHref?: string | null;
}

/**
 * ProfileWalletSection Component
 *
 * Displays wallet cards for accepting Bitcoin funding.
 * Supports both new multi-wallet system and legacy single address.
 */
export default function ProfileWalletSection({
  wallets,
  loading,
  isOwnProfile,
  legacyBitcoinAddress,
  legacyLightningAddress,
  legacyBalance,
  ownerName = 'them',
  payHref = null,
}: ProfileWalletSectionProps) {
  // Show loading skeleton
  if (loading) {
    return <WalletsSkeleton />;
  }

  // Owner and visitor see different things: the owner manages, the visitor pays.
  if (wallets.length > 0) {
    return isOwnProfile ? (
      <ProfileWalletsOwner wallets={wallets} />
    ) : (
      <ProfileWalletsVisitor wallets={wallets} ownerName={ownerName} payHref={payHref} />
    );
  }

  // Show empty state for own profile
  if (wallets.length === 0 && isOwnProfile) {
    return (
      <div className="oc-surface p-6">
        <div className="text-center text-fg-secondary py-8">
          <Bitcoin className="w-12 h-12 mx-auto mb-3 text-fg-tertiary dark:text-fg-secondary" />
          <h3 className="text-lg font-semibold text-fg-primary mb-2">Accept Bitcoin Funding</h3>
          <p className="text-sm mb-4">
            Add Bitcoin wallets to start receiving funding from supporters
          </p>
          <Button variant="outline" href={ROUTES.DASHBOARD.WALLETS} className="min-h-11">
            <Bitcoin className="w-4 h-4 mr-2" />
            Add a wallet
          </Button>
        </div>
      </div>
    );
  }

  // Show legacy Bitcoin address if no new wallets but has legacy addresses
  if (showsLegacyReceive(wallets.length) && (legacyBitcoinAddress || legacyLightningAddress)) {
    return (
      <div className="space-y-4">
        <BitcoinDonationCard
          bitcoinAddress={legacyBitcoinAddress || undefined}
          lightningAddress={legacyLightningAddress || undefined}
          balance={legacyBalance || undefined}
        />
        {legacyBitcoinAddress && <BitcoinWalletStatsCompact address={legacyBitcoinAddress} />}
      </div>
    );
  }

  // No wallets and not own profile - show nothing
  return (
    <div className="oc-surface p-6 text-center text-fg-secondary">
      <Bitcoin className="w-10 h-10 mx-auto mb-3 text-fg-tertiary dark:text-fg-secondary" />
      <h3 className="text-lg font-semibold text-fg-primary mb-1">No wallets shared yet</h3>
      <p className="text-sm text-fg-secondary">
        This profile has not added any wallets you can send to yet.
      </p>
    </div>
  );
}
