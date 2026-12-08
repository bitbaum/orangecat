'use client';

/**
 * One barter: the terms, who it is with, where it stands, and — once both
 * agreed — every delivery each side owes, with the step the reader can take.
 */

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { MoneyLoading } from '@/components/money/MoneyPage';
import { BarterFrame } from '@/components/barter/BarterFrame';
import { DeliveryList } from '@/components/barter/DeliveryList';
import { otherName, sideLine, sidesOf, statusLabel } from '@/components/barter/barter-words';
import { useRequireAuth } from '@/hooks/useAuth';
import {
  answerBarter,
  fetchBarter,
  stepDelivery,
  type BarterView,
} from '@/services/barter/barter-client';
import { BARTER_COPY, type BarterResponse, type DeliveryAction } from '@/config/barter';
import type { BarterDeliveryView } from '@/domain/barter/barterService';
import { ROUTES } from '@/config/routes';
import { haptic } from '@/lib/haptics';

export function BarterDetail({ id }: { id: string }) {
  const { user } = useRequireAuth();
  const [barter, setBarter] = useState<BarterView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetchBarter(id)
        .then(setBarter)
        .catch(e => setError(e instanceof Error ? e.message : 'Could not load that barter.')),
    [id]
  );

  useEffect(() => {
    if (user?.id) {
      void load();
    }
  }, [user?.id, load]);

  const run = async (key: string, work: () => Promise<void>) => {
    setBusy(key);
    try {
      await work();
      haptic('success');
      await load();
    } catch (e) {
      haptic('error');
      toast.error(e instanceof Error ? e.message : 'That did not go through.');
    } finally {
      setBusy(null);
    }
  };

  const respond = (action: BarterResponse) => run(action, () => answerBarter(id, action));
  const act = (row: BarterDeliveryView, action: DeliveryAction) =>
    run(row.id, () => stepDelivery(id, row.id, action));

  if (error) {
    return (
      <BarterFrame title={BARTER_COPY.title}>
        <p className="text-sm text-status-negative">{error}</p>
        <Button variant="outline" className="mt-4 w-full" href={ROUTES.BARTER}>
          {BARTER_COPY.title}
        </Button>
      </BarterFrame>
    );
  }
  if (!barter) {
    return (
      <BarterFrame title={BARTER_COPY.title}>
        <MoneyLoading />
      </BarterFrame>
    );
  }

  const name = otherName(barter);
  const { mine, theirs } = sidesOf(barter);
  const giving = barter.deliveries.filter(d => d.mine === 'give');
  const receiving = barter.deliveries.filter(d => d.mine === 'receive');

  return (
    <BarterFrame title={barter.terms.title} subtitle={`${name} · ${statusLabel(barter)}`}>
      <div className="space-y-6">
        <dl className="space-y-3 rounded-lg border border-subtle bg-surface-base p-4 text-sm">
          <div>
            <dt className="text-fg-secondary">{BARTER_COPY.sides.you}</dt>
            <dd className="mb-0 font-medium text-fg-primary">{sideLine(mine)}</dd>
          </div>
          <div>
            <dt className="text-fg-secondary">{BARTER_COPY.sides.them(name)}</dt>
            <dd className="mb-0 font-medium text-fg-primary">{sideLine(theirs)}</dd>
          </div>
          {barter.terms.note && (
            <p className="mb-0 whitespace-pre-line text-fg-secondary">{barter.terms.note}</p>
          )}
          {barter.deliveries.length > 0 && (
            <p className="mb-0 text-fg-secondary">
              {BARTER_COPY.progress(barter.confirmed, barter.deliveries.length)}
            </p>
          )}
        </dl>

        {barter.canRespond.length > 0 && (
          <div className="space-y-3">
            <p className="mb-0 text-sm text-fg-secondary">
              {barter.me === 'b'
                ? BARTER_COPY.proposedToYou(name)
                : BARTER_COPY.proposedByYou(name)}
            </p>
            <div className="grid grid-cols-2 gap-3">
              {barter.canRespond.includes('accept') && (
                <Button
                  variant="primary"
                  onClick={() => respond('accept')}
                  isLoading={busy === 'accept'}
                  disabled={busy !== null}
                >
                  {BARTER_COPY.actions.accept}
                </Button>
              )}
              {barter.canRespond
                .filter(a => a !== 'accept')
                .map(a => (
                  <Button
                    key={a}
                    variant="outline"
                    className={barter.canRespond.length === 1 ? 'col-span-2' : undefined}
                    onClick={() => respond(a)}
                    isLoading={busy === a}
                    disabled={busy !== null}
                  >
                    {BARTER_COPY.actions[a]}
                  </Button>
                ))}
            </div>
          </div>
        )}

        {giving.length > 0 && (
          <DeliveryList title={BARTER_COPY.sides.you} rows={giving} busyId={busy} onAct={act} />
        )}
        {receiving.length > 0 && (
          <DeliveryList
            title={BARTER_COPY.sides.them(name)}
            rows={receiving}
            busyId={busy}
            onAct={act}
          />
        )}

        <Button variant="ghost" className="w-full" href={ROUTES.BARTER}>
          {`All barters`}
        </Button>
      </div>
    </BarterFrame>
  );
}
