'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BITCOIN_WAY, bestWay } from '@/lib/payments/best-way';
import { deviceZone, recall, remember } from '@/lib/payments/payer-memory';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';

/**
 * The way to pay that is open: the best guess for this payer until they choose
 * another, which is then remembered. A payment they already reported here and
 * that still waits is opened before anything else.
 */
export function useWayToPay({
  bitcoin,
  methods,
  findWaiting,
}: {
  bitcoin: boolean;
  methods: PublicPaymentMethod[];
  /** The way of a payment still waiting on this device. Read once, after the first paint. */
  findWaiting?: () => string | null;
}): [string | null, (way: string) => void] {
  // The server knows neither the device's memory nor its place, so the first
  // paint uses steps alone and the effect below corrects it.
  const [way, setWay] = useState<string | null>(() => bestWay(bitcoin, methods));
  const chosen = useRef(false);

  useEffect(() => {
    if (chosen.current) {
      return;
    }
    const place = { last: recall('way'), zone: deviceZone() };
    setWay(findWaiting?.() ?? bestWay(bitcoin, methods, place));
    // The guess is made once per set of ways, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bitcoin, methods]);

  const choose = useCallback(
    (next: string) => {
      chosen.current = true;
      setWay(next);
      const kind =
        next === BITCOIN_WAY ? BITCOIN_WAY : methods.find(row => row.id === next)?.method;
      if (kind) {
        remember('way', kind);
      }
    },
    [methods]
  );

  return [way, choose];
}
