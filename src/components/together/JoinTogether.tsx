'use client';

/**
 * "I'm in, if enough others are": a promise, not a payment. Nobody has to be
 * the first to pay, and nobody pays for something that then does not happen.
 */

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/hooks/useAuth';
import { useTogether } from '@/hooks/useTogether';
import { toDraft } from '@/components/money/amount-draft';
import { ROUTES } from '@/config/routes';
import { CURRENCY_METADATA, type CurrencyCode } from '@/config/currencies';
import type { TogetherView } from '@/config/together';
import { mostOnePerson, suggestedSums } from '@/lib/together';
import { formatCurrency } from '@/services/currency';
import { SumField } from './SumField';

/** Carries the chosen sum through sign-in and back. */
const SUM_PARAM = 'in';

export function JoinTogether({
  view,
  projectId,
  payee,
  onShare,
}: {
  view: TogetherView;
  projectId: string;
  payee: string;
  onShare: () => void;
}) {
  const { isAuthenticated } = useAuth();
  const { run, busy } = useTogether(projectId);
  const [changing, setChanging] = useState(false);
  const sums = suggestedSums(view.target);
  const decimals = CURRENCY_METADATA[view.currency as CurrencyCode]?.precision ?? 2;
  const [draft, setDraft] = useState(() => toDraft(view.mine?.amount ?? sums[0], decimals));

  useEffect(() => {
    const carried = Number(new URLSearchParams(window.location.search).get(SUM_PARAM));
    if (carried > 0) {
      setDraft(toDraft(carried, decimals));
    }
  }, [decimals]);

  const money = (amount: number) => formatCurrency(amount, view.currency);
  const amount = Number(draft);
  const most = mostOnePerson(view.target);
  const tooMuch = amount > most;
  const ready = amount > 0 && !tooMuch;

  if (view.mine?.state === 'in' && !changing) {
    return (
      <div className="space-y-3">
        <p className="font-medium text-fg-primary">You’re in with {money(view.mine.amount)}.</p>
        <p className="text-sm text-fg-secondary">
          Nothing to pay yet. We’ll tell you when enough people are in.
        </p>
        <Button className="w-full min-h-11" onClick={onShare}>
          Ask somebody else to join
        </Button>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="min-h-11 flex-1"
            onClick={() => setChanging(true)}
            disabled={busy}
          >
            Change the sum
          </Button>
          <Button
            variant="ghost"
            className="min-h-11 flex-1"
            onClick={() => void run({ do: 'leave' })}
            disabled={busy}
          >
            I’m out
          </Button>
        </div>
      </div>
    );
  }

  const back = `${ROUTES.PROJECTS.VIEW(projectId)}?${SUM_PARAM}=${amount}#pay`;
  const join = async () => {
    if (await run({ do: 'join', amount })) {
      setChanging(false);
    }
  };

  return (
    <form
      className="space-y-3"
      onSubmit={e => {
        e.preventDefault();
        if (ready && isAuthenticated) {
          void join();
        }
      }}
    >
      <div className="flex gap-2">
        {sums.map(sum => (
          <Button
            key={sum}
            type="button"
            variant={amount === sum ? 'primary' : 'outline'}
            aria-pressed={amount === sum}
            className="min-h-11 flex-1 px-2"
            onClick={() => setDraft(toDraft(sum, decimals))}
          >
            {toDraft(sum, decimals)}
          </Button>
        ))}
      </div>
      <SumField
        label="Your part"
        currency={view.currency}
        value={draft}
        onChange={setDraft}
        error={
          tooMuch
            ? `One person can promise at most ${money(most)}, so that it always takes more than one.`
            : undefined
        }
      />
      {isAuthenticated ? (
        <Button type="submit" className="w-full min-h-11" size="lg" disabled={!ready || busy}>
          {ready ? `I’m in with ${money(amount)}` : 'I’m in'}
        </Button>
      ) : (
        // An address is what makes a promise worth something: without one there
        // is nobody to tell that it is time to pay.
        <Button
          className="w-full min-h-11"
          size="lg"
          disabled={!ready}
          href={ready ? `${ROUTES.AUTH}?mode=login&from=${encodeURIComponent(back)}` : undefined}
        >
          {ready ? `I’m in with ${money(amount)}` : 'I’m in'}
        </Button>
      )}
      <p className="text-xs text-fg-secondary">
        {!isAuthenticated && 'You sign in first, so that we can tell you when it is time to pay. '}
        Only {payee} sees your name and your sum. You can step back until enough people are in.
      </p>
    </form>
  );
}
