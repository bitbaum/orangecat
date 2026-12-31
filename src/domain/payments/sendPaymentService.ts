/**
 * Sending money — the outbound half of the payment domain.
 *
 * Until now this logic existed only inside the Cat's `send_payment` tool
 * handler, so the ONLY way to pay someone on OrangeCat was to ask the Cat to do
 * it. Lifting it here gives the /send screen and the Cat one implementation,
 * and fixes two things the handler's inline version got wrong:
 *
 *  - it resolved recipients by reading `wallets.lightning_address` directly,
 *    which silently missed NWC-only recipients that the receive side handles
 *    fine. It now uses `resolveUserWallet`, the same resolution a payer gets
 *    anywhere else.
 *  - it could only pay a person. A pasted or scanned invoice — the common case
 *    when someone hands you a QR — had no path at all.
 *
 * Every outcome is a typed result rather than a thrown error, because the
 * caller has to tell "you have no wallet" (fixable by the user) apart from "the
 * payment failed" (not) and say so in words a person can act on.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { NWCClient } from '@/lib/nostr/nwc';
import { decrypt, isEncryptionConfigured } from '@/domain/payments/encryptionService';
import { generateInvoice } from '@/domain/payments/invoiceGenerationService';
import { resolveLnurlRecipient } from '@/domain/lightning-address/lnurl-service';
import { resolveUserWallet } from '@/domain/payments/walletResolutionService';
import { getAdminClient } from '@/lib/supabase/admin';
import { auditLog, AUDIT_ACTIONS } from '@/lib/api/auditLog';
import { DATABASE_TABLES } from '@/config/database-tables';
import { isPayableBolt11, normalizeBolt11, parseBolt11 } from '@/lib/bitcoin/bolt11';
import { assertPublicRelay } from '@/lib/security/public-relay';
import { checkInvoiceForPayment, type InvoiceRefusal } from '@/lib/bitcoin/bolt11-check';
import { bitcoinToSats } from '@/services/currency';
import type { ResolvedWallet } from '@/domain/payments/types';
import { logger } from '@/utils/logger';

export type SendFailureReason =
  | 'no_sender_wallet'
  | 'wallet_unreadable'
  /** The connection is saved and readable, and the wallet behind it is silent. */
  | 'wallet_not_answering'
  /** Our key is missing or rotated — nothing the payer can do about it. */
  | 'sending_unavailable'
  | 'recipient_not_found'
  | 'recipient_cannot_receive'
  /** Paying yourself moves nothing and reads as a failure — say what it is. */
  | 'self_send'
  | 'invalid_invoice'
  | 'invoice_failed'
  /** The invoice is not the one agreed: other amount, none, expired, or not mainnet. */
  | 'invoice_refused'
  /** The same request id came again with other details (sendOnce). */
  | 'request_repeated'
  /** The request could not be claimed, so nothing was sent (sendOnce). */
  | 'not_started'
  | 'payment_failed'
  /** No answer in time. The wallet may still be paying — never "failed". */
  | 'payment_unconfirmed';

export interface SendSuccess {
  ok: true;
  paymentHash: string;
  amountBtc: number | null;
  /** What the payer should see they paid — an address, a username, or 'invoice'. */
  destination: string;
}

export interface SendFailure {
  ok: false;
  reason: SendFailureReason;
  message: string;
}

export type SendResult = SendSuccess | SendFailure;

const fail = (reason: SendFailureReason, message: string): SendFailure => ({
  ok: false,
  reason,
  message,
});

/**
 * The sender's own NWC connection, decrypted.
 *
 * Read through the admin client on purpose: `nwc_connection_uri` has no
 * client-role column grant (it is write-only for anon/authenticated), so it is
 * unreadable by the user's own session. Scoping to the caller's `profile_id` is
 * what keeps that safe — never accept a profile id from request input here.
 */
export async function resolveSenderNwcUri(userId: string): Promise<string | SendFailure> {
  const { data } = await (getAdminClient() as unknown as SupabaseClient)
    .from(DATABASE_TABLES.WALLETS)
    .select('nwc_connection_uri')
    .eq('profile_id', userId)
    .eq('is_active', true)
    .not('nwc_connection_uri', 'is', null)
    .order('is_primary', { ascending: false })
    .limit(1);

  const encrypted = data?.[0]?.nwc_connection_uri as string | undefined;
  if (!encrypted) {
    return fail(
      'no_sender_wallet',
      'Connect a Lightning wallet before sending. Any NWC-compatible wallet works.'
    );
  }

  try {
    return decrypt(encrypted);
  } catch {
    // Two very different failures used to share one message. With no key
    // configured, "reconnect it" is advice that cannot work — reconnecting has
    // to encrypt, which needs the same key — so it sends the payer chasing a
    // problem that is ours. Say so, and make it loud in the logs, because
    // nothing else on the box reports it.
    if (!isEncryptionConfigured()) {
      logger.error(
        'PAYMENT_ENCRYPTION_KEY is missing or invalid — no user can send from a connected wallet',
        { userId },
        'Payments'
      );
      return fail(
        'sending_unavailable',
        'Sending is temporarily unavailable on our side. Your wallet is fine — please try again shortly.'
      );
    }
    return fail(
      'wallet_unreadable',
      'We could not read your wallet connection. Reconnect it and try again.'
    );
  }
}

/** How long a connected wallet gets to answer "are you there". */
const WALLET_PROBE_TIMEOUT_MS = 6_000;

/**
 * Is the wallet behind this connection actually answering?
 *
 * A saved connection that decrypts says nothing about the wallet at the other
 * end. Observed 2026-12-07 on a real account: the relay accepted the
 * connection, and `get_info`, `get_balance` and `make_invoice` each ran out
 * their thirty seconds unanswered — the connection had been revoked at the
 * wallet. The send screen still offered the form, and a payment was a
 * half-minute wait ending in "could not confirm".
 *
 * Any reply counts as alive, an error reply included: a wallet that refuses
 * `get_info` is still a wallet that is there. Only silence is a failure.
 */
export async function probeSenderWallet(nwcUri: string): Promise<SendFailure | null> {
  const client = new NWCClient(nwcUri, { timeoutMs: WALLET_PROBE_TIMEOUT_MS });
  try {
    await assertPublicRelay(nwcUri);
    await client.connect();
    await client.getInfo();
    return null;
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (!/timed out/i.test(message)) {
      return null;
    }
    return fail(
      'wallet_not_answering',
      'Your wallet connection is not answering, so nothing can be sent from it. Open your wallet, create a new connection and paste it on your wallets page.'
    );
  } finally {
    client.disconnect();
  }
}

const REFUSALS: Record<InvoiceRefusal, string> = {
  not_an_invoice: 'What came back is not a Lightning invoice, so nothing was sent.',
  wrong_network: 'That invoice is not for real Bitcoin, so nothing was sent.',
  no_amount: 'That invoice names no amount, so nothing was sent.',
  wrong_amount:
    'That invoice asks for a different amount than the one agreed, so nothing was sent.',
  expired: 'That invoice has expired, so nothing was sent. Start again for a new one.',
};

/**
 * Pay an invoice over the sender's NWC connection, and leave a trace that we
 * did. THE one place a connected wallet is asked to pay: every path that
 * spends (Send, a pay page, the Cat, crew fees, refunds) ends here, and
 * `__tests__/unit/payments/one-paying-path.test.ts` fails when a second call
 * to the wallet's pay function appears anywhere else.
 *
 * `amountBtc` is what the payer agreed to. The invoice is written by the other
 * side (the recipient's wallet or their Lightning address provider), so it is
 * read here first and paid only when it is a live mainnet invoice for exactly
 * that amount (lib/bitcoin/bolt11-check.ts). Spend caps and this audit row
 * count the agreed amount; without the check they could count one figure
 * while the wallet paid another.
 *
 * Until the trace, a successful send wrote nothing anywhere: our server moved a
 * user's money and could not later say that it had. The trace is an AUDIT row
 * of our action, not a ledger entry — the wallet's own history is the ledger
 * (open accounting reads the chain; a Lightning wallet keeps its own), and a
 * table of sends would be a second, incomplete copy of it that misses every
 * payment made from the wallet app directly.
 *
 * Written through the admin client because the Cat calls this too, where a
 * cookie session is not guaranteed and auditLog swallows its own failures. The
 * user id is the one the caller already authenticated; it never comes from input.
 */
export async function payOverNwc(
  userId: string,
  nwcUri: string,
  bolt11: string,
  amountBtc: number,
  destination: string
): Promise<SendResult> {
  // Resolved before any money moves: once the invoice is paid, nothing on the
  // way to returning success may throw, or a paid payment reads as failed.
  const auditClient = getAdminClient();
  const checked = checkInvoiceForPayment(bolt11, bitcoinToSats(amountBtc));
  if (!checked.ok) {
    logger.warn(
      'Invoice refused before paying',
      { refusal: checked.refusal, destination },
      'SendPayment'
    );
    await auditLog(
      {
        action: AUDIT_ACTIONS.PAYMENT_SEND_FAILED,
        userId,
        entityType: 'payment',
        metadata: { rail: 'lightning', amountBtc, destination, refused: checked.refusal },
        success: false,
        errorMessage: `invoice refused before paying: ${checked.refusal}`,
      },
      auditClient
    );
    return fail('invoice_refused', REFUSALS[checked.refusal]);
  }
  const client = new NWCClient(nwcUri);
  try {
    await assertPublicRelay(nwcUri);
    await client.connect();
    const result = await client.payInvoice(checked.invoice);
    await auditLog(
      {
        action: AUDIT_ACTIONS.PAYMENT_SENT,
        userId,
        entityType: 'payment',
        entityId: result.payment_hash,
        metadata: { rail: 'lightning', amountBtc, destination },
      },
      auditClient
    );
    return { ok: true, paymentHash: result.payment_hash, amountBtc, destination };
  } catch (error) {
    logger.warn('Lightning send failed', { error: String(error) }, 'SendPayment');
    // Only a plain "no" is a failure. A timeout is not one: the NWC request
    // gives up after 30s while the wallet and the network may still be paying;
    // calling that a failure sent people straight back to the filled-in form,
    // and a retry mints a NEW invoice — a second real payment (audit,
    // 2026-10-07). Neither is an answer we could not read. The record must not
    // say "failed" either, so it is classified before it is written.
    const unconfirmed = !isPlainNo(error);
    await auditLog(
      {
        action: unconfirmed
          ? AUDIT_ACTIONS.PAYMENT_SEND_UNCONFIRMED
          : AUDIT_ACTIONS.PAYMENT_SEND_FAILED,
        userId,
        entityType: 'payment',
        metadata: { rail: 'lightning', amountBtc, destination },
        success: unconfirmed ? null : false,
        errorMessage: String(error).slice(0, 500),
      },
      auditClient
    );
    if (unconfirmed) {
      return fail(
        'payment_unconfirmed',
        "We couldn't confirm this payment in time — it may still go through. Check your wallet's history before trying again."
      );
    }
    return fail(
      'payment_failed',
      'The payment did not go through. Check your wallet has enough balance and try again.'
    );
  } finally {
    client.disconnect();
  }
}

/**
 * Pay a BOLT11 invoice the user pasted or scanned.
 *
 * The amount is read from the invoice and returned so the caller can show what
 * was actually paid; zero-amount invoices are refused rather than paid blind,
 * since the sender never named a figure and neither did the invoice.
 */
export async function payInvoice(userId: string, rawInvoice: string): Promise<SendResult> {
  const bolt11 = normalizeBolt11(rawInvoice);
  const parsed = parseBolt11(bolt11);

  if (!parsed) {
    return fail('invalid_invoice', "That doesn't look like a Lightning invoice.");
  }
  if (!isPayableBolt11(bolt11)) {
    return fail('invalid_invoice', `That is a ${parsed.network} invoice, not a real-Bitcoin one.`);
  }
  if (parsed.amountBtc === null) {
    return fail(
      'invalid_invoice',
      "This invoice doesn't specify an amount. Ask for one with the amount included."
    );
  }

  const nwc = await resolveSenderNwcUri(userId);
  if (typeof nwc !== 'string') {
    return nwc;
  }
  return payOverNwc(userId, nwc, bolt11, parsed.amountBtc, 'invoice');
}

/**
 * Pay a person: an OrangeCat username, or any Lightning address.
 *
 * For a username we run the full receive-side resolution, so anyone who can be
 * paid through the platform at all can be paid here — including NWC-only
 * recipients, which the previous inline implementation silently could not reach.
 */
export async function sendToRecipient(
  userId: string,
  recipient: string,
  amountBtc: number,
  memo = 'Payment via OrangeCat'
): Promise<SendResult> {
  const trimmed = recipient.trim().replace(/^@/, '');
  if (!trimmed) {
    return fail('recipient_not_found', 'Enter a username or Lightning address.');
  }
  if (amountBtc <= 0) {
    return fail('invalid_invoice', 'Enter an amount greater than zero.');
  }

  const admin = getAdminClient() as unknown as SupabaseClient;
  let wallet: ResolvedWallet | null;

  if (trimmed.includes('@')) {
    wallet = { method: 'lightning_address', wallet_id: 'external', lightning_address: trimmed };
  } else {
    // Same handle lookup as the Lightning address, so a rename does not make
    // the old name unpayable, and `_` in a username is not a wildcard.
    const recipient = await resolveLnurlRecipient(trimmed);
    if (!recipient) {
      return fail('recipient_not_found', `We couldn't find @${trimmed} on OrangeCat.`);
    }
    if (recipient.userId === userId) {
      return fail('self_send', "That's you. Pick someone else to pay.");
    }

    wallet = await resolveUserWallet(admin, recipient.userId);
    if (!wallet) {
      return fail(
        'recipient_cannot_receive',
        `@${trimmed} can't receive Bitcoin payments right now.`
      );
    }
    if (wallet.method === 'onchain') {
      return fail(
        'recipient_cannot_receive',
        `@${trimmed} can only receive on-chain, which this screen can't send to yet.`
      );
    }
  }

  const nwc = await resolveSenderNwcUri(userId);
  if (typeof nwc !== 'string') {
    return nwc;
  }

  let invoice;
  try {
    invoice = await generateInvoice(wallet, amountBtc, memo);
  } catch (error) {
    logger.warn('Recipient invoice generation failed', { error: String(error) }, 'SendPayment');
    return fail('invoice_failed', `We couldn't get an invoice from ${trimmed}. Try again shortly.`);
  }

  if (!invoice.bolt11) {
    return fail('invoice_failed', `${trimmed} didn't return a payable invoice.`);
  }

  return payOverNwc(userId, nwc, invoice.bolt11, amountBtc, trimmed);
}

/**
 * Did the wallet, or the way to it, say a plain no?
 *
 * True only where no money can have moved: the relay was never reached, the
 * request was never published, or the wallet answered with a refusal
 * (lib/nostr/nwc: "NWC pay_invoice failed: <message> (<CODE>)"). A timeout, an
 * answer that could not be read, and the wallet's own "internal error" leave it
 * open, and what is open is never called failed.
 */
const OPEN_CODES = /\((INTERNAL|OTHER)\)$/;
function isPlainNo(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if (/timed out|timeout/i.test(message)) {
    return false;
  }
  if (message.startsWith('NWC pay_invoice failed:')) {
    return !OPEN_CODES.test(message);
  }
  return (
    message.startsWith('Failed to connect to NWC relay') ||
    message.startsWith('Failed to publish NWC request')
  );
}
