/**
 * SellerWalletBanner — Prompts sellers to connect their wallet
 *
 * Shown on entity detail pages when the seller hasn't connected a wallet.
 * Only visible to the entity owner.
 */

'use client';

import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Wallet, AlertCircle } from 'lucide-react';
import { ROUTES } from '@/config/routes';

interface SellerWalletBannerProps {
  /** Whether the current user owns this entity */
  isOwner: boolean;
  /** Whether the seller has a wallet connected */
  hasWallet: boolean;
  /** How many other ways to be paid (Twint, PayPal…) payers see on this page. */
  otherWays?: number;
}

export function SellerWalletBanner({ isOwner, hasWallet, otherWays = 0 }: SellerWalletBannerProps) {
  // Only show to the entity owner when they don't have a wallet
  if (!isOwner || hasWallet) {
    return null;
  }

  // Already payable another way: this is an offer, not a warning.
  if (otherWays > 0) {
    return (
      <Alert>
        <Wallet className="h-4 w-4 text-fg-secondary" />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium text-fg-primary">People can pay you here</p>
            <p className="text-sm text-fg-secondary">
              They see the {otherWays === 1 ? 'way' : `${otherWays} ways`} you listed. Add a Bitcoin
              wallet and payments are also confirmed for you here.
            </p>
          </div>
          <Button size="sm" variant="outline" href={ROUTES.RECEIVE} className="min-h-11 shrink-0">
            Add Bitcoin
          </Button>
        </div>
      </Alert>
    );
  }

  return (
    <Alert className="border-status-warning/20 bg-status-warning-subtle">
      <AlertCircle className="h-4 w-4 text-status-warning" />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-medium text-status-warning">Nobody can pay you here yet</p>
          <p className="text-sm text-status-warning">
            Add Twint, PayPal, a bank account or a Bitcoin wallet. It takes a minute.
          </p>
        </div>
        <Button size="sm" href={ROUTES.RECEIVE} className="min-h-11 shrink-0">
          <Wallet className="mr-2 h-4 w-4" />
          Choose how to be paid
        </Button>
      </div>
    </Alert>
  );
}
