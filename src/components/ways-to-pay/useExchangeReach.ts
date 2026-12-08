'use client';

/**
 * Which ways to pay are already YOURS — observed, never declared.
 *
 * A rail is yours when it is on your pay page (the same list /receive reads);
 * Bitcoin and Lightning are yours when the payment path itself says you can be
 * paid (the can-receive check a payer's page runs), not when a wallet row
 * merely exists. Signed out, nothing is yours and nothing is asked.
 */

import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useSellerPaymentMethods } from '@/hooks/useSellerPaymentMethods';
import { fetchPaymentMethods } from '@/services/payment-methods/payment-methods-client';

export function useExchangeReach(): { signedIn: boolean; yours: ReadonlySet<string> } {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const bitcoin = useSellerPaymentMethods(userId);
  const [rails, setRails] = useState<string[]>([]);

  useEffect(() => {
    if (!userId) {
      setRails([]);
      return;
    }
    let cancelled = false;
    fetchPaymentMethods()
      .then(rows => !cancelled && setRails(rows.map(row => `rail:${row.method}`)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const yours = new Set(rails);
  if (bitcoin.hasWallet) {
    yours.add('bitcoin');
    yours.add('lightning');
  }
  return { signedIn: !!userId, yours };
}
