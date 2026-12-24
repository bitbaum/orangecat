'use client';

import Link from '@/components/ui/Link';
import { Check } from 'lucide-react';
import { ShareLinkCard } from '@/components/share/ShareLinkCard';
import { SellerWalletBanner } from '@/components/payment/SellerWalletBanner';
import { useSellerPaymentMethods } from '@/hooks/useSellerPaymentMethods';
import type { RaiseFlow } from '@/hooks/useRaiseFlow';

/**
 * Step three: it is live — here is the link. Copy, share, or show the QR to
 * someone across the table. If money has nowhere to land yet, say so here,
 * at the moment it matters, with the one tap that fixes it.
 */
export function DoneStep({ flow }: { flow: RaiseFlow }) {
  const published = flow.published!;
  // A loan settles between people off-platform; the other two land in a wallet.
  const wallet = useSellerPaymentMethods(published.rail === 'lend' ? null : flow.userId);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div className="mx-auto max-w-xl text-center">
      <div className="oc-raise-done mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-accent-warm text-on-accent">
        <Check className="h-8 w-8" aria-hidden />
      </div>
      <h1 className="mt-6 text-4xl font-semibold tracking-display text-fg-primary">
        {published.live ? 'It’s live.' : 'Saved — one step left.'}
      </h1>
      <p className="mt-3 text-lg text-fg-secondary">
        {published.live
          ? `“${published.title}” is ready to share. Send the link to the people who would want to help.`
          : 'The page is saved as a draft, but going live did not go through. Open it and publish from there.'}
      </p>

      {published.rail !== 'lend' && !wallet.loading && !wallet.hasWallet && (
        <div className="mt-6 text-left">
          <SellerWalletBanner isOwner hasWallet={false} otherWays={wallet.otherWays} />
        </div>
      )}

      <div className="mt-8">
        <ShareLinkCard path={published.url} title={published.title} />
      </div>

      <div className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
        {canShare && (
          <Link
            href={published.url}
            className="min-h-11 py-3 text-fg-secondary hover:text-fg-primary"
          >
            Open the page
          </Link>
        )}
        <button
          type="button"
          onClick={flow.startOver}
          className="min-h-11 py-3 text-fg-secondary hover:text-fg-primary"
        >
          Raise for something else
        </button>
      </div>
    </div>
  );
}
