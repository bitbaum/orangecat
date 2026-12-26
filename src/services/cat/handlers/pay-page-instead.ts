import { SITE_URL } from '@/config/brand';
import { buildPayUrl } from '@/config/pay';
import type { SendFailureReason } from '@/domain/payments/sendPaymentService';

/** The Bitcoin wallet was the obstacle and nothing left it, so any other way still works. */
const PAYABLE_ANOTHER_WAY: readonly SendFailureReason[] = [
  'no_sender_wallet',
  'wallet_unreadable',
  'wallet_not_answering',
  'sending_unavailable',
  'recipient_cannot_receive',
  'invoice_failed',
];

/**
 * "Pay Anna 20" should end on something payable. Her pay page takes the amount
 * and opens the easiest way the payer has; '' when there is no page to send
 * them to, or when money may already have moved.
 */
export function payPageInstead(
  reason: SendFailureReason,
  recipient: string,
  amountBtc: number,
  memo: unknown
): string {
  const username = recipient.trim().replace(/^@/, '');
  if (!PAYABLE_ANOTHER_WAY.includes(reason) || username.includes('@')) {
    return '';
  }
  const url = buildPayUrl(SITE_URL, username, {
    amountBtc,
    note: typeof memo === 'string' ? memo : undefined,
  });
  return ` Nothing was sent. They can still be paid another way, with the amount filled in: ${url}`;
}
