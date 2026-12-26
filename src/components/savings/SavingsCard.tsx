'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { API_ROUTES } from '@/config/api-routes';
import type { SavingsStep, SavingsView } from '@/config/savings';
import { useAuth } from '@/hooks/useAuth';
import { useStep } from '@/hooks/useStep';
import { formatCurrency } from '@/services/currency/formatting';
import { GatheringCircle } from './GatheringCircle';
import { SavingsTurns } from './SavingsTurns';

const STATE_WORDS = {
  gathering: 'Not started yet',
  running: 'Running',
  done: 'Finished: everybody has had their turn',
  stopped: 'Stopped',
} as const;

export function SavingsCard({
  circle,
  onChanged,
}: {
  circle: SavingsView;
  onChanged: () => Promise<void>;
}) {
  const { user } = useAuth();
  const { send, busy } = useStep(onChanged);
  const [stopping, setStopping] = useState(false);
  const step = (body: SavingsStep) => send(API_ROUTES.GROUPS.SAVINGS_BY_ID(circle.id), body);
  const running = circle.state === 'running';

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          {formatCurrency(circle.amount, circle.currency)} every {circle.every}
        </CardTitle>
        <p className="mb-0 text-sm text-fg-secondary">
          {STATE_WORDS[circle.state]} · {circle.people.length}{' '}
          {circle.people.length === 1 ? 'person' : 'people'}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {circle.state === 'gathering' && (
          <GatheringCircle circle={circle} onStep={step} busy={busy} />
        )}
        {circle.turns.length > 0 && (
          <SavingsTurns circle={circle} myId={user?.id ?? null} onStep={step} busy={busy} />
        )}
        {circle.mine && (running || circle.state === 'gathering') && (
          <Button
            variant="ghost"
            className="min-h-11"
            onClick={() => setStopping(true)}
            disabled={busy}
          >
            Stop it
          </Button>
        )}
      </CardContent>
      <ConfirmDialog
        isOpen={stopping}
        onClose={() => setStopping(false)}
        isLoading={busy}
        title="Stop this savings circle?"
        description={
          running
            ? 'Those who have not had their turn yet will not get one. Agree first how those who have pay the others back. Everybody is told. This cannot be undone.'
            : 'Everybody who joined is told. This cannot be undone.'
        }
        confirmLabel="Stop it"
        onConfirm={async () => {
          await step({ do: 'stop' });
          setStopping(false);
        }}
      />
    </Card>
  );
}
