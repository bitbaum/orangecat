/**
 * Browser client for person-to-person payment requests.
 */

import { API_ROUTES } from '@/config/api-routes';
import { unwrapApiResponse } from '@/lib/api/client-response';
import type { PaymentMethodId } from '@/config/payment-methods';
import type { PaymentRequestRow } from '@/domain/payments/paymentRequestService';

export type { PaymentRequestRow };

export async function fetchPaymentRequests(): Promise<{
  incoming: PaymentRequestRow[];
  outgoing: PaymentRequestRow[];
}> {
  const res = await fetch(API_ROUTES.PAYMENT_REQUESTS.BASE);
  return unwrapApiResponse<{ incoming: PaymentRequestRow[]; outgoing: PaymentRequestRow[] }>(
    res,
    'Could not load your requests.'
  );
}

export async function createRequest(
  payerUsername: string,
  amountBtc: number,
  note?: string,
  /** Set when the amount was typed in a currency: the request is held in it. */
  ask?: { amount: number; currency: string } | null
): Promise<PaymentRequestRow> {
  const res = await fetch(API_ROUTES.PAYMENT_REQUESTS.BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      payer_username: payerUsername,
      amount_btc: amountBtc,
      ...(ask ? { ask } : {}),
      ...(note ? { note } : {}),
      // The form says it above the button (REQUEST_COPY.shares).
      shares_details: true,
    }),
  });
  const { request } = await unwrapApiResponse<{ request: PaymentRequestRow }>(
    res,
    'Could not create that request.'
  );
  return request;
}

async function patchRequest(id: string, body: Record<string, string>): Promise<void> {
  const res = await fetch(API_ROUTES.PAYMENT_REQUESTS.BY_ID(id), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  await unwrapApiResponse<unknown>(res, 'Could not update that request.');
}

export const closeRequest = (id: string, status: 'cancelled' | 'declined') =>
  patchRequest(id, { status });

/** "I paid it", in an app OrangeCat cannot see into. The asker confirms. */
export const claimRequest = (id: string, method: PaymentMethodId) =>
  patchRequest(id, { action: 'claim', method });

export const answerClaim = (id: string, arrived: boolean) =>
  patchRequest(id, { action: arrived ? 'arrived' : 'not_arrived' });
