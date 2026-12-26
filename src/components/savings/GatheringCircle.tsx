'use client';

import { APP_LOCALE } from '@/utils/locale';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SAVINGS, type SavingsStep, type SavingsView } from '@/config/savings';
import { formatCurrency } from '@/services/currency/formatting';

const LIST = new Intl.ListFormat(APP_LOCALE, { type: 'conjunction' });

/** Before it starts: who is in, joining, and for whoever made it, the first day. */
export function GatheringCircle({
  circle,
  onStep,
  busy,
}: {
  circle: SavingsView;
  onStep: (step: SavingsStep) => Promise<unknown>;
  busy: boolean;
}) {
  const [firstOn, setFirstOn] = useState('');
  const missing = SAVINGS.MIN_PEOPLE - circle.people.length;
  const sum = formatCurrency(circle.amount, circle.currency);

  return (
    <div className="space-y-4">
      <p className="text-sm text-fg-primary">
        {LIST.format(circle.people.map(p => p.name))}
        {circle.people.length === 1 ? ' is in.' : ' are in.'}
      </p>
      {!circle.joined && (
        <>
          <p className="text-sm text-fg-secondary">
            You pay {sum} every {circle.every} until everybody has had a turn, also after your own.
            You pay each other directly. If somebody has had their turn and stops paying, we cannot
            get the money back, so join only with people you know and trust.
          </p>
          <Button className="min-h-11" onClick={() => onStep({ do: 'join' })} disabled={busy}>
            I’m in with {sum} every {circle.every}
          </Button>
        </>
      )}
      {circle.joined && !circle.mine && (
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => onStep({ do: 'leave' })}
          disabled={busy}
        >
          Step out again
        </Button>
      )}
      {circle.mine &&
        (missing > 0 ? (
          <p className="text-sm text-fg-secondary">
            {missing === 1 ? 'One more person has' : `${missing} more people have`} to join before
            you can start. They find this on the group’s page, under Savings.
          </p>
        ) : (
          <div className="space-y-3">
            <Input
              type="date"
              label="First turn on"
              description="When you start, the turns are drawn by chance. Nobody can join after that."
              value={firstOn}
              onChange={e => setFirstOn(e.target.value)}
            />
            <Button
              className="min-h-11"
              onClick={() => onStep({ do: 'start', first_on: firstOn })}
              disabled={busy || !firstOn}
            >
              Draw the turns and start
            </Button>
          </div>
        ))}
    </div>
  );
}
