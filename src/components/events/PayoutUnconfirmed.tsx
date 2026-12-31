'use client';

/**
 * A payment the wallet gave no answer for. It may have gone through, so it is
 * not offered again: the organizer looks in their wallet's history and says
 * which it was. "It arrived" records it as paid; "It did not arrive" lets it
 * be paid again.
 */

import { useState } from 'react';
import Button from '@/components/ui/Button';
import { API_ROUTES } from '@/config/api-routes';
import type { EventPayout } from '@/domain/events/payouts';

interface PayoutUnconfirmedProps {
  payoutId: string;
  message: string;
  onSettled: (payout: EventPayout, arrived: boolean) => void;
}

/** The payment a refused request points at, when it waits for the organizer's word. */
export function unconfirmedPayoutIn(json: unknown): { payoutId: string; message: string } | null {
  const error = (json as { error?: { message?: string; details?: { payout_id?: unknown } } })
    ?.error;
  const payoutId = error?.details?.payout_id;
  return typeof payoutId === 'string'
    ? { payoutId, message: error?.message || 'This payment could not be confirmed.' }
    : null;
}

export default function PayoutUnconfirmed({
  payoutId,
  message,
  onSettled,
}: PayoutUnconfirmedProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function settle(arrived: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(API_ROUTES.EVENTS.PAYOUT_OUTCOME(payoutId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ arrived }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error?.message || 'That could not be saved.');
      }
      onSettled(json.data.payout as EventPayout, arrived);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex w-full flex-col gap-2 rounded-md border border-default p-2" role="status">
      <p className="text-sm text-fg-secondary">{message}</p>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => settle(true)}>
        It arrived
      </Button>
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => settle(false)}>
        It did not arrive
      </Button>
      {error && <p className="text-sm text-status-negative">{error}</p>}
    </div>
  );
}
