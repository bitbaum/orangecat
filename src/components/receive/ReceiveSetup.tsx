'use client';

import { useRouter } from 'next/navigation';
import { ChevronRight, Landmark } from 'lucide-react';
import { WalletPasteField } from '@/components/create/wallet-selector/WalletPasteField';
import { MoneyPage, MoneyPrompt } from '@/components/money/MoneyPage';
import { RECEIVE_COPY } from '@/config/receive';
import { ROUTES } from '@/config/routes';

interface ReceiveSetupProps {
  profileId: string | undefined;
  onConnected: () => void;
  /** The other door in: list a Twint, PayPal or bank instead of a Bitcoin wallet. */
  onAddOtherWay?: () => void;
}

/**
 * First way to be paid, on the page whose job is getting paid.
 * Skip leaves the rest of OrangeCat usable. Nothing here is required to look around.
 *
 * Two equal doors, the familiar one first. Most people arriving here have
 * never held Bitcoin (newcomer walk, 2026-12-24): the page used to ask only
 * for a Bitcoin wallet and kept Twint, PayPal and a bank account behind one
 * small link under the form, so the fastest way to be paid was the hardest
 * to find.
 */
export function ReceiveSetup({ profileId, onConnected, onAddOtherWay }: ReceiveSetupProps) {
  const router = useRouter();

  // The same frame as the code it becomes: title and tabs stay put, the
  // question is the content's heading, and the form sits on the page itself.
  return (
    <MoneyPage title={RECEIVE_COPY.title} subtitle={RECEIVE_COPY.subtitle}>
      <MoneyPrompt heading={RECEIVE_COPY.noWalletTitle} body={RECEIVE_COPY.noWalletBody}>
        {onAddOtherWay && (
          <button
            type="button"
            onClick={onAddOtherWay}
            className="flex min-h-16 w-full items-center gap-3 rounded-lg border border-default bg-surface-base px-4 py-3 text-left transition-colors hover:border-strong hover:bg-surface-raised"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-raised text-fg-primary">
              <Landmark className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-fg-primary">
                {RECEIVE_COPY.otherWaysTitle}
              </span>
              <span className="block text-sm text-fg-secondary">{RECEIVE_COPY.otherWaysBody}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-fg-tertiary" aria-hidden />
          </button>
        )}
        <div className="space-y-1 pt-2">
          <h3 className="mb-0 text-base font-semibold text-fg-primary">
            {RECEIVE_COPY.bitcoinTitle}
          </h3>
          <p className="mb-0 text-sm text-fg-secondary">{RECEIVE_COPY.bitcoinBody}</p>
        </div>
        <WalletPasteField
          profileId={profileId}
          defaultLabel="Main"
          hideIntro
          bare
          submitLabel={RECEIVE_COPY.saveWallet}
          cancelLabel={RECEIVE_COPY.notNow}
          onCancel={() => router.push(ROUTES.DASHBOARD.CAT)}
          onSaved={onConnected}
        />
      </MoneyPrompt>
    </MoneyPage>
  );
}
