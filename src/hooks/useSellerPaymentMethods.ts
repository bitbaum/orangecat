/**
 * useSellerPaymentMethods — can this seller be paid?
 *
 * Used to show/disable the PaymentButton on entity pages. Asks the server
 * (GET /api/payments/can-receive), which answers via the SAME wallet
 * resolution the payment flow runs — the UI can never claim a capability the
 * payment path doesn't have. Never reads wallet rows from the browser:
 * wallet rows are owner-readable only, and another user's wallet details
 * (xpub, addresses) must not reach the client.
 */

'use client';

import { API_ROUTES } from '@/config/api-routes';
import { useState, useEffect } from 'react';

interface SellerPaymentInfo {
  /** A Bitcoin payment can reach them. */
  hasWallet: boolean;
  /** How many other ways to be paid (Twint, PayPal…) their page shows. */
  otherWays: number;
  loading: boolean;
}

const NONE = { hasWallet: false, otherWays: 0 };

export function useSellerPaymentMethods(sellerProfileId: string | null): SellerPaymentInfo {
  const [info, setInfo] = useState<SellerPaymentInfo>({ ...NONE, loading: true });

  useEffect(() => {
    if (!sellerProfileId) {
      setInfo({ ...NONE, loading: false });
      return;
    }

    let cancelled = false;
    // A new profile is unknown until asked: never answer for it with the
    // previous one's verdict (or the "no wallet" given while there was none).
    setInfo({ ...NONE, loading: true });

    async function check() {
      try {
        const res = await fetch(
          `${API_ROUTES.PAYMENTS.CAN_RECEIVE}?profile_id=${encodeURIComponent(sellerProfileId!)}`
        );
        const body = res.ok ? await res.json() : null;
        if (!cancelled) {
          setInfo({
            hasWallet: !!body?.data?.canReceive,
            otherWays: Number(body?.data?.otherWays) || 0,
            loading: false,
          });
        }
      } catch {
        // Conservative default: claiming a working payment rail we could not
        // verify is the failure mode to avoid.
        if (!cancelled) {
          setInfo({ ...NONE, loading: false });
        }
      }
    }

    check();
    return () => {
      cancelled = true;
    };
  }, [sellerProfileId]);

  return info;
}
