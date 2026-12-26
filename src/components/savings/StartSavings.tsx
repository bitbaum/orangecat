'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { SumField } from '@/components/together/SumField';
import { API_ROUTES } from '@/config/api-routes';
import { SAVINGS } from '@/config/savings';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { useStep } from '@/hooks/useStep';

/** What it is, in the words of an example, and the two things there are to choose. */
export function StartSavings({
  groupSlug,
  first,
  onMade,
}: {
  groupSlug: string;
  first: boolean;
  onMade: () => Promise<void>;
}) {
  const { displayCurrency } = useDisplayCurrency();
  const { send, busy } = useStep(onMade);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [every, setEvery] = useState<'week' | 'month'>('month');

  if (!open) {
    return first ? (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Save together, one receives at a time</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-fg-secondary">
            Say ten of you each pay 100 a month. Every month another one of you receives 900 from
            the others. After ten months everybody has paid and received the same, and has had a
            large sum once. Whose turn is when is drawn by chance.
          </p>
          <Button className="min-h-11" onClick={() => setOpen(true)}>
            Set one up
          </Button>
        </CardContent>
      </Card>
    ) : (
      <Button variant="outline" className="min-h-11" onClick={() => setOpen(true)}>
        Set up another one
      </Button>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">New savings circle</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <SumField
          label="Each person pays"
          currency={displayCurrency}
          value={amount}
          onChange={setAmount}
        />
        <SegmentedControl
          label="How often"
          value={every}
          onChange={setEvery}
          items={[
            { value: 'week', label: 'Every week' },
            { value: 'month', label: 'Every month' },
          ]}
        />
        <p className="text-sm text-fg-secondary">
          You are in it from the start. It begins once at least {SAVINGS.MIN_PEOPLE} of you have
          joined and you say so.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            className="min-h-11"
            disabled={busy || !(Number(amount) > 0)}
            isLoading={busy}
            onClick={async () => {
              const made = await send(API_ROUTES.GROUPS.SAVINGS(groupSlug), {
                amount: Number(amount),
                currency: displayCurrency,
                every,
              });
              if (made) {
                setOpen(false);
                setAmount('');
              }
            }}
          >
            Set it up
          </Button>
          <Button
            variant="ghost"
            className="min-h-11"
            onClick={() => setOpen(false)}
            disabled={busy}
          >
            Not now
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
