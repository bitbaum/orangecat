'use client';

import { useState } from 'react';
import { Users } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useTogether } from '@/hooks/useTogether';
import { toDraft } from '@/components/money/amount-draft';
import { TOGETHER } from '@/config/together';
import { suggestedTarget } from '@/lib/together';
import { SumField } from './SumField';

const DAY_MS = 24 * 60 * 60 * 1000;

/** A day as the date field holds it, in the reader's own time zone. */
function dayFromNow(days: number): string {
  const day = new Date(Date.now() + days * DAY_MS);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}

/** The owner's way in: how much, and by when. */
export function StartTogether({
  projectId,
  goal,
  currency,
  again = false,
}: {
  projectId: string;
  goal: number | null;
  currency: string;
  again?: boolean;
}) {
  const { run, busy } = useTogether(projectId);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(() => (goal ? toDraft(suggestedTarget(goal), 8) : ''));
  const [day, setDay] = useState(() => dayFromNow(TOGETHER.DEFAULT_OPEN_DAYS));

  if (!open) {
    return (
      <div className="rounded-lg border border-default bg-surface-base p-4">
        <div className="flex items-start gap-3">
          <Users className="mt-0.5 h-5 w-5 shrink-0 text-fg-secondary" aria-hidden="true" />
          <div className="space-y-3">
            <div>
              <p className="font-medium text-fg-primary">Fund it together</p>
              <p className="mt-1 text-sm text-fg-secondary">
                People say they’re in, and pay only once enough others are too. If not enough join,
                nobody pays.
              </p>
            </div>
            <Button variant="outline" className="min-h-11" onClick={() => setOpen(true)}>
              {again ? 'Try again' : 'Set it up'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const amount = Number(target);
  return (
    <form
      className="space-y-4 rounded-lg border border-default bg-surface-base p-4"
      onSubmit={e => {
        e.preventDefault();
        // The whole day counts: it closes when that day ends where the owner is.
        void run({
          do: 'start',
          target: amount,
          closesAt: new Date(`${day}T23:59:59`).toISOString(),
        });
      }}
    >
      <p className="font-medium text-fg-primary">Fund it together</p>
      <SumField
        label="Go ahead once this much is promised"
        currency={currency}
        value={target}
        onChange={setTarget}
        description="Ask for a little more than you need. A few people may not pay in the end."
      />
      <Input
        type="date"
        label="Open until"
        value={day}
        min={dayFromNow(1)}
        max={dayFromNow(TOGETHER.MAX_OPEN_MS / DAY_MS - 1)}
        onChange={e => setDay(e.target.value)}
        required
      />
      <p className="text-sm text-fg-secondary">
        While it is open, people cannot pay on this page, only say that they’re in. The money goes
        straight to you afterwards.
      </p>
      <div className="flex gap-2">
        <Button type="submit" className="min-h-11 flex-1" disabled={!(amount > 0) || !day || busy}>
          Start
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
