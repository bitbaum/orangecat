/**
 * A send happens once per request id.
 *
 * The Send screen gives every payment it is about to make an id and repeats
 * that id when it repeats the request: a second tap, a retry after a dropped
 * connection, a request a proxy sent again. The id is claimed in the database
 * before the wallet is asked, and the answer is kept under it, so a repeat
 * gets the first answer instead of a second payment.
 *
 * What a repeat can never do is pay again:
 *   - answered before, whatever the answer: the same answer comes back;
 *   - still being sent, or the first request died on the way: "not confirmed";
 *   - the claim cannot be made or read: nothing is sent.
 * A new payment is a new id.
 */

import {
  claimIdempotencyKeyStrict,
  completeIdempotencyResult,
  hashRequestBody,
} from '@/services/idempotency/idempotencyResults';
import { API_ROUTES } from '@/config/api-routes';
import type { SendFailure, SendResult } from '@/domain/payments/sendPaymentService';

/** The path the claims of this effect are filed under. */
const EFFECT_PATH = API_ROUTES.SEND;

/** What a request id may look like: a UUID fits. */
const REQUEST_ID = /^[A-Za-z0-9_-]{16,128}$/;
export const isSendRequestId = (value: unknown): value is string =>
  typeof value === 'string' && REQUEST_ID.test(value);

const refuse = (reason: SendFailure['reason'], message: string): SendFailure => ({
  ok: false,
  reason,
  message,
});

const NOT_CONFIRMED =
  "This payment was already sent off and could not be confirmed. Check your wallet's history before trying again.";

const isSendResult = (value: unknown): value is SendResult =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { ok?: unknown }).ok === 'boolean';

export async function sendOnce(
  userId: string,
  requestId: string,
  body: unknown,
  send: () => Promise<SendResult>
): Promise<SendResult> {
  const claim = await claimIdempotencyKeyStrict({
    userId,
    key: requestId,
    method: 'POST',
    path: EFFECT_PATH,
    bodyHash: hashRequestBody(body),
  });

  switch (claim.kind) {
    case 'replay':
      return isSendResult(claim.hit.responseBody)
        ? claim.hit.responseBody
        : refuse('payment_unconfirmed', NOT_CONFIRMED);
    case 'wait':
      return refuse('payment_unconfirmed', NOT_CONFIRMED);
    case 'body_mismatch':
      return refuse(
        'request_repeated',
        "An earlier attempt with other details may still be on its way. Check your wallet's history, then send again."
      );
    case 'unavailable':
      return refuse(
        'not_started',
        'The payment could not be started. Nothing was sent; try again.'
      );
    case 'won': {
      // If this throws, the claim stays as it is: the wallet may have been
      // asked, so a repeat must hear "not confirmed", never pay again.
      const result = await send();
      await completeIdempotencyResult({
        userId,
        key: requestId,
        path: EFFECT_PATH,
        responseStatus: result.ok ? 200 : 400,
        responseBody: result,
      });
      return result;
    }
  }
}
