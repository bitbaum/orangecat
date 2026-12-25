'use client';

/**
 * Payments to you that nothing but you can confirm: made in Twint, PayPal, a
 * bank or another app, for a listing or to you directly, and Bitcoin to a wallet
 * that cannot prove it.
 */

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { API_ROUTES } from '@/config/api-routes';
import { PAYMENT_METHODS, PAYMENT_METHODS_COPY, isPaymentMethodId } from '@/config/payment-methods';
import { REQUEST_COPY } from '@/config/payment-requests';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { unwrapApiResponse } from '@/lib/api/client-response';
import { formatCurrency } from '@/services/currency';

interface Claim {
  id: string;
  amount_btc: number | string;
  description: string | null;
  guest_name: string | null;
  payer_name: string | null;
  direct_method: string | null;
  stated_amount: number | string | null;
  stated_currency: string | null;
}

function claimLine(claim: Claim): string {
  const app =
    claim.direct_method && isPaymentMethodId(claim.direct_method)
      ? PAYMENT_METHODS[claim.direct_method].name
      : PAYMENT_METHODS_COPY.bitcoinWay;
  const who = claim.payer_name ?? claim.guest_name ?? REQUEST_COPY.unknownParty;
  return REQUEST_COPY.claimLine(who, app, claim.description?.split(': ')[1] ?? null);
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

  const answer = async (id: string, arrived: boolean) => {
    setBusyId(id);
    try {
      const res = await fetch(API_ROUTES.PAYMENTS.BY_ID(id), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: arrived ? 'seller_confirm' : 'seller_deny' }),
      });
      await unwrapApiResponse<unknown>(res, 'Could not record that. Try again.');
      setClaims(rows => rows.filter(r => r.id !== id));
      if (!arrived) {
        toast.success(REQUEST_COPY.claimDenied);
      }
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
          <li key={claim.id} className="space-y-3 px-3 py-3">
            <div className="min-w-0">
              <p className="mb-0 font-medium text-fg-primary">
                {claim.stated_amount && claim.stated_currency
                  ? formatCurrency(Number(claim.stated_amount), claim.stated_currency)
                  : formatAmountBtc(Number(claim.amount_btc))}
              </p>
              <p className="mb-0 text-sm text-fg-secondary">{claimLine(claim)}</p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="primary"
                size="sm"
                isLoading={busyId === claim.id}
                onClick={() => void answer(claim.id, true)}
              >
                {REQUEST_COPY.arrived}
              </Button>
              {claim.direct_method && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busyId === claim.id}
                  onClick={() => void answer(claim.id, false)}
                >
                  {REQUEST_COPY.notArrived}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
