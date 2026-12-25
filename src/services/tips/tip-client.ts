/**
 * Browser client for the tipping endpoints. Type-only imports of the service
 * shapes (erased at compile — no server code pulled into the bundle).
 */

import { API_ROUTES } from '@/config/api-routes';
import { PUBLIC_API_BASE } from '@/config/public-api';
import { unwrapApiResponse } from '@/lib/api/client-response';
import type { TipInvoice, TipReceiveInfo, TipStatusResult } from '@/domain/tips/tip-service';

export type { TipInvoice, TipReceiveInfo, TipStatusResult } from '@/domain/tips/tip-service';

export async function fetchTipReceiveInfo(username: string): Promise<TipReceiveInfo> {
  const res = await fetch(
    `${API_ROUTES.TIPS.RECEIVE_INFO}?username=${encodeURIComponent(username)}`
  );
  return unwrapApiResponse<TipReceiveInfo>(res, 'Could not load tip info.');
}

export async function fetchTipInvoice(
  username: string,
  amountBtc: number,
  requestId?: string,
  onchain = false
): Promise<TipInvoice> {
  const res = await fetch(API_ROUTES.TIPS.INVOICE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username,
      amountBtc,
      ...(requestId ? { requestId } : {}),
      ...(onchain ? { onchain } : {}),
    }),
  });
  const { invoice } = await unwrapApiResponse<{ invoice: TipInvoice }>(
    res,
    'Could not create a payment request.'
  );
  return invoice;
}

/** Poll whether a tip has settled, using the intent id + bearer token. */
export async function fetchTipStatus(intentId: string, token: string): Promise<TipStatusResult> {
  const res = await fetch(API_ROUTES.TIPS.STATUS, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ intentId, token }),
  });
  return unwrapApiResponse<TipStatusResult>(res, 'Could not check tip status.');
}

/** "I've paid", for a wallet that cannot prove it. The recipient confirms. */
export async function claimTipPaid(intentId: string, token: string): Promise<void> {
  const res = await fetch(`${PUBLIC_API_BASE}/payments/public/${intentId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-payment-token': token },
    body: JSON.stringify({ action: 'acknowledge' }),
  });
  await unwrapApiResponse<unknown>(res, 'Could not record that you paid.');
}
