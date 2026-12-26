'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import type { SavingsPaymentState, SavingsStep, SavingsTurn, SavingsView } from '@/config/savings';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { formatCurrency } from '@/services/currency/formatting';

const PAYMENT_WORDS: Record<SavingsPaymentState, string> = {
  waiting: 'Not paid yet',
  late: 'Late',
  said: 'Says paid',
  received: 'Received',
};

interface TurnsProps {
  circle: SavingsView;
  myId: string | null;
  onStep: (step: SavingsStep) => Promise<unknown>;
  busy: boolean;
}

/** Everything the reader still has to pay, then the turn that is on, then the whole order. */
export function SavingsTurns({ circle, myId, onStep, busy }: TurnsProps) {
  const { formatDate } = useDisplayDate();
  const [all, setAll] = useState(false);
  const now = circle.now ?? 0;
  const mineIn = (t: SavingsTurn) => t.payments.find(p => p.person.userId === myId);
  const owed = circle.turns.filter(t => {
    const mine = mineIn(t);
    return t.turn <= now && (mine?.state === 'waiting' || mine?.state === 'late');
  });
  // The turn that is on, and any earlier one somebody still owes.
  const shown = circle.turns.filter(
    t => all || t.turn === now || (t.turn < now && t.payments.some(p => p.state !== 'received'))
  );

  return (
    <div className="space-y-4">
      {owed.map(t => (
        <PayNow key={t.turn} circle={circle} turn={t} onStep={onStep} busy={busy} />
      ))}
      <ol className="space-y-4">
        {shown.map(t => (
          <li key={t.turn} className="space-y-1 border-t border-subtle pt-3">
            <p className="text-sm font-medium text-fg-primary">
              {t.turn}. {t.to.userId === myId ? 'Your turn' : t.to.name} · {formatDate(t.on)}
            </p>
            {t.turn <= now && (
              <ul className="divide-y divide-subtle">
                {t.payments.map(({ person, state }) => (
                  <li
                    key={person.userId}
                    className="flex min-h-11 items-center justify-between gap-3 text-sm"
                  >
                    <span className="min-w-0 truncate text-fg-primary">
                      {person.userId === myId ? 'You' : person.name}
                    </span>
                    {t.to.userId === myId && state !== 'received' ? (
                      <Button
                        variant="outline"
                        className="min-h-11 shrink-0"
                        disabled={busy}
                        onClick={() =>
                          onStep({ do: 'received', turn: t.turn, user_id: person.userId })
                        }
                      >
                        {state === 'said' ? 'Says paid. Received?' : 'Received'}
                      </Button>
                    ) : (
                      <span
                        className={
                          state === 'late'
                            ? 'shrink-0 text-status-negative'
                            : 'shrink-0 text-fg-secondary'
                        }
                      >
                        {PAYMENT_WORDS[state]}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      {circle.turns.length > shown.length || all ? (
        <Button variant="ghost" className="min-h-11" onClick={() => setAll(!all)}>
          {all ? 'Show less' : `Show all ${circle.turns.length} turns`}
        </Button>
      ) : null}
    </div>
  );
}

function PayNow({ circle, turn, onStep, busy }: Omit<TurnsProps, 'myId'> & { turn: SavingsTurn }) {
  const { formatDate } = useDisplayDate();
  const sum = formatCurrency(circle.amount, circle.currency);
  return (
    <div className="space-y-3 rounded-lg border border-default bg-surface-raised p-4">
      <p className="font-medium text-fg-primary">
        Pay {turn.to.name} {sum}
      </p>
      <p className="text-sm text-fg-secondary">Their turn: {formatDate(turn.on)}</p>
      <div className="flex flex-wrap gap-2">
        {turn.to.username && (
          <Button href={ROUTES.PAY(turn.to.username)} className="min-h-11">
            See how to pay
          </Button>
        )}
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => onStep({ do: 'paid', turn: turn.turn })}
          disabled={busy}
        >
          I have paid
        </Button>
      </div>
    </div>
  );
}
