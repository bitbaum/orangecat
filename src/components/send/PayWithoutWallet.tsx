'use client';

/**
 * Send, for someone with no wallet connected. They can still pay a person: the
 * person's own page takes Twint, PayPal, a bank or any Bitcoin wallet. This
 * screen used to stop at "Connect a wallet", which nobody with Twint needs.
 */

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import Link from '@/components/ui/Link';
import { MoneyActionBar } from '@/components/money/MoneyActionBar';
import { RecipientStatus } from '@/components/send/RecipientStatus';
import { SendDestinationField } from '@/components/send/SendDestinationField';
import { useRecipientCheck } from '@/components/send/useRecipientCheck';
import { usePeopleFinder } from '@/hooks/usePeopleFinder';
import { buildPayUrl, payLinkOrigin } from '@/config/pay';
import { ROUTES } from '@/config/routes';
import { SEND_COPY } from '@/config/send';
import { classifyDestination } from '@/lib/payments/send-destination';

const HAS_A_PAY_PAGE = new Set(['ok', 'other_ways', 'onchain_only']);

export function PayWithoutWallet() {
  const [raw, setRaw] = useState('');
  const [picked, setPicked] = useState(false);
  const destination = classifyDestination(raw);
  const handle = destination.kind === 'username' ? destination.username : '';
  const check = useRecipientCheck(handle);
  const { people } = usePeopleFinder(
    raw,
    !picked && (destination.kind === 'empty' || destination.kind === 'username')
  );
  const listAnswers =
    !picked && people.length > 0 && (check.state === 'checking' || check.state === 'not_found');
  const ready = HAS_A_PAY_PAGE.has(check.state);
  // An address or an invoice is paid by a wallet and by nothing else.
  const needsWallet = destination.kind === 'address' || destination.kind === 'invoice';
  const href =
    destination.kind === 'username'
      ? buildPayUrl(payLinkOrigin(), handle, {
          amountBtc: destination.amountBtc,
          note: destination.note,
        })
      : undefined;

  return (
    <div className="space-y-4">
      <SendDestinationField
        value={raw}
        onChange={next => {
          setRaw(next);
          setPicked(false);
        }}
        people={people}
        onPick={name => {
          setRaw(name);
          setPicked(true);
        }}
      />
      {needsWallet ? (
        <p className="mb-0 text-sm text-fg-secondary">{SEND_COPY.addressNeedsWallet}</p>
      ) : (
        !listAnswers &&
        check.state !== 'onchain_only' && <RecipientStatus check={check} handle={handle} />
      )}
      <MoneyActionBar>
        {ready && href ? (
          <Button variant="primary" className="w-full" href={href}>
            {SEND_COPY.chooseHow}
          </Button>
        ) : (
          <Button variant="primary" className="w-full" disabled>
            {SEND_COPY.chooseHow}
          </Button>
        )}
      </MoneyActionBar>
      <p className="mb-0 text-center text-sm text-fg-tertiary">
        {SEND_COPY.connectHint}{' '}
        <Link
          href={ROUTES.DASHBOARD.WALLETS_FOR_SEND}
          className="text-fg-primary underline underline-offset-2"
        >
          {SEND_COPY.noWalletCta}
        </Link>
      </p>
    </div>
  );
}
