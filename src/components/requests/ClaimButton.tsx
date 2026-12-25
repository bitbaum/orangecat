'use client';

/**
 * "I've paid", for a request answered in an app we cannot see into. It moves
 * no money and marks nothing paid: the person who asked is told, and confirms.
 */

import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { PayClaimedStep } from '@/components/payment/PaySteps';
import { PAYMENT_FLOW_COPY } from '@/config/payment-flow';
import type { PaymentMethodId } from '@/config/payment-methods';
import { REQUEST_COPY } from '@/config/payment-requests';
import { claimRequest } from '@/services/payment-requests/request-client';

export function ClaimButton({
  requestId,
  method,
  askerName,
  children,
}: {
  requestId: string;
  method: PaymentMethodId;
  askerName: string;
  /** Where to pay. Gone once it is paid: a code left standing gets paid twice. */
  children?: ReactNode;
}) {
  const [state, setState] = useState<'idle' | 'saving' | 'claimed'>('idle');
  const [error, setError] = useState<string | null>(null);

  if (state === 'claimed') {
    return <PayClaimedStep body={REQUEST_COPY.claimSent(askerName)} />;
  }

  const claim = async () => {
    setState('saving');
    setError(null);
    try {
      await claimRequest(requestId, method);
      setState('claimed');
    } catch (e) {
      setState('idle');
      setError(e instanceof Error ? e.message : 'Could not record that. Try again.');
    }
  };

  return (
    <div className="space-y-4">
      {children}
      <Button
        variant="primary"
        className="w-full"
        onClick={() => void claim()}
        isLoading={state === 'saving'}
        disabled={state === 'saving'}
      >
        {PAYMENT_FLOW_COPY.iPaid}
      </Button>
      {error && <p className="mb-0 text-sm text-status-negative">{error}</p>}
      <p className="mb-0 text-center text-xs text-fg-tertiary">
        {REQUEST_COPY.claimHint(askerName)}
      </p>
    </div>
  );
}
