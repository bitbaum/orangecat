'use client';

/**
 * Bitcoin payments to you that your wallet cannot prove, waiting for your word.
 * A listing shows its own; a payment to a person has no page, so it is here.
 */

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { API_ROUTES } from '@/config/api-routes';
import { REQUEST_COPY } from '@/config/payment-requests';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { unwrapApiResponse } from '@/lib/api/client-response';

interface Claim {
  id: string;
  amount_btc: number | string;
  description: string | null;
}

export function ClaimsToConfirm({ onConfirmed }: { onConfirmed: () => void }) {
  const { formatAmountBtc } = useDisplayCurrency();
  const [claims, setClaims] = useState<Claim[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch(API_ROUTES.PAYMENTS.RECIPIENT_CONFIRMATIONS)
      .then(res => unwrapApiResponse<Claim[]>(res, ''))
      .then(rows => live && setClaims(rows))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (claims.length === 0) {
    return null;
  }

  const confirm = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(API_ROUTES.PAYMENTS.BY_ID(id), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'seller_confirm' }),
      });
      await unwrapApiResponse<unknown>(res, 'Could not record that. Try again.');
      setClaims(rows => rows.filter(r => r.id !== id));
      onConfirmed();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not record that. Try again.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="mt-8">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-caps text-fg-tertiary">
        {REQUEST_COPY.claimsTitle}
      </h2>
      <ul className="divide-y divide-subtle rounded-lg border border-subtle">
        {claims.map(claim => (
          <li key={claim.id} className="flex items-center justify-between gap-3 px-3 py-3">
            <div className="min-w-0">
              <p className="mb-0 font-medium text-fg-primary">
                {formatAmountBtc(Number(claim.amount_btc))}
              </p>
              <p className="mb-0 text-sm text-fg-secondary">
                {claim.description?.split(': ')[1] ?? REQUEST_COPY.claimsHint}
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              className="shrink-0"
              isLoading={busyId === claim.id}
              onClick={() => void confirm(claim.id)}
            >
              {REQUEST_COPY.arrived}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
