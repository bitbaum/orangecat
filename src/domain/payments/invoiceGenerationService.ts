/**
 * Invoice Generation Service
 *
 * Creates invoices using the resolved payment method:
 * - NWC: make_invoice via Nostr Wallet Connect
 * - Lightning Address: LNURL-pay protocol
 * - On-chain: BIP21 URI
 */

import { NWCClient, parseNWCUri } from '@/lib/nostr/nwc';

/** How long an invoice request waits for the wallet's relay. */
export const NWC_INVOICE_TIMEOUT_MS = 12_000;

function nwcLud16(uri: string | null | undefined): string | null {
  if (!uri) {
    return null;
  }
  try {
    return parseNWCUri(uri).lud16 ?? null;
  } catch {
    return null;
  }
}
import { materializeOnchainAddress } from './onchainAddressMaterialization';
import type { ResolvedWallet, WalletPaymentMethod } from './types';
import { logger } from '@/utils/logger';
import { bitcoinToSats } from '@/services/currency';
import { checkInvoiceForPayment } from '@/lib/bitcoin/bolt11-check';
import { getPublicJson } from '@/lib/security/public-json';
import { assertPublicRelay } from '@/lib/security/public-relay';

/**
 * The invoice came from the recipient's side. It is handed to a payer only
 * when it asks for the amount that was requested (LUD-06 asks the same of any
 * wallet); the paying path checks once more before it pays (payOverNwc).
 */
function assertInvoiceAsksFor(bolt11: unknown, amountSats: number, from: string): string {
  const checked =
    typeof bolt11 === 'string'
      ? checkInvoiceForPayment(bolt11, amountSats)
      : ({ ok: false, refusal: 'not_an_invoice' } as const);
  if (!checked.ok) {
    throw new Error(`${from} returned an invoice that cannot be used (${checked.refusal})`);
  }
  return bolt11 as string;
}

interface RailInvoice {
  /** BOLT11 invoice string (Lightning) or null (on-chain) */
  bolt11: string | null;
  /** Payment hash for NWC lookups */
  payment_hash: string | null;
  /** On-chain BTC address */
  onchain_address: string | null;
  /** LUD-21 verify URL (lightning_address only, when the provider supports it) */
  lnurl_verify_url: string | null;
  /** QR code data (bolt11 uppercased, or bitcoin: URI) */
  qr_data: string;
  /** When the invoice expires (ISO string) */
  expires_at: string | null;
}

const LIGHTNING_INVOICE_EXPIRY_SECS = 3600; // 1 hour

/**
 * An invoice plus the rail that actually minted it — which is NOT always the
 * wallet's resolved method. A send-only NWC connection falls back to the
 * wallet's lightning address below; the intent must then be recorded as
 * `lightning_address`, or no status check matches it (the NWC check needs a
 * payment_hash, which an LNURL invoice does not carry) and a PAID payment is
 * written EXPIRED an hour later. Store `invoice.method`, never `wallet.method`.
 */
export interface GeneratedInvoice extends RailInvoice {
  method: WalletPaymentMethod;
}

/**
 * Generate an invoice for a payment using the resolved wallet.
 */
export async function generateInvoice(
  wallet: ResolvedWallet,
  amountBtc: number,
  description: string
): Promise<GeneratedInvoice> {
  return mintInvoice(wallet, amountBtc, description);
}

async function mintInvoice(
  wallet: ResolvedWallet,
  amountBtc: number,
  description: string
): Promise<GeneratedInvoice> {
  switch (wallet.method) {
    case 'nwc':
      try {
        return {
          ...(await generateNWCInvoice(wallet.nwc_uri!, amountBtc, description)),
          method: 'nwc',
        };
      } catch (error) {
        // An NWC connection can be authorised for one direction only. Coinos
        // issues send-only connections (`pay_invoice` without `make_invoice`),
        // and NWC outranks every other rail — so connecting one to enable
        // payouts made this throw and took the owner's ENTIRE receiving path
        // down with it. Observed in production 2026-09-07: every invoice on
        // catomean@orangecat.ch failed with "Could not create an invoice right
        // now" until the connection was pulled back out.
        //
        // A rail that cannot mint an invoice is not a receiving rail. Fall
        // through to one that is, rather than failing the payment.
        // The connection string often names its own lightning address
        // (`lud16`), so a wallet saved without one still has somewhere to fall.
        const fallbackAddress = wallet.lightning_address || nwcLud16(wallet.nwc_uri);
        if (!fallbackAddress) {
          throw error;
        }
        logger.warn(
          'NWC cannot mint invoices (likely a send-only connection); receiving via the lightning address instead',
          { walletId: wallet.wallet_id, error }
        );
        return {
          ...(await generateLightningAddressInvoice(fallbackAddress, amountBtc, description)),
          method: 'lightning_address',
        };
      }

    case 'lightning_address':
      return {
        ...(await generateLightningAddressInvoice(
          wallet.lightning_address!,
          amountBtc,
          description
        )),
        method: 'lightning_address',
      };

    case 'onchain': {
      // A wallet configured with an xpub has no address yet — derive a fresh,
      // never-reused one here, at the single point every invoice passes
      // through. Uniqueness per invoice is what makes on-chain settlement
      // detection sound.
      const materialized = await materializeOnchainAddress(wallet);
      return {
        ...(await generateOnchainInvoice(materialized.onchain_address!, amountBtc, description)),
        method: 'onchain',
      };
    }

    default:
      throw new Error(`Unsupported payment method: ${wallet.method}`);
  }
}

/**
 * NWC: Create invoice via Nostr Wallet Connect relay
 */
async function generateNWCInvoice(
  nwcUri: string,
  amountBtc: number,
  description: string
): Promise<RailInvoice> {
  // Minting runs inside the payer's HTTP request: give the relay a bounded
  // time, leaving room for the lightning-address fallback before the proxy
  // times out.
  const client = new NWCClient(nwcUri, { timeoutMs: NWC_INVOICE_TIMEOUT_MS });
  // NWC protocol uses sats
  const amountSats = bitcoinToSats(amountBtc);

  try {
    await assertPublicRelay(nwcUri);
    await client.connect();
    const invoice = await client.makeInvoice(
      amountSats,
      description,
      LIGHTNING_INVOICE_EXPIRY_SECS
    );

    const bolt11 = assertInvoiceAsksFor(invoice.invoice, amountSats, 'NWC make_invoice');

    const expiresAt = new Date(Date.now() + LIGHTNING_INVOICE_EXPIRY_SECS * 1000).toISOString();

    return {
      bolt11,
      payment_hash: invoice.payment_hash,
      onchain_address: null,
      lnurl_verify_url: null,
      qr_data: bolt11.toUpperCase(), // Uppercase for QR efficiency
      expires_at: expiresAt,
    };
  } catch (error) {
    logger.error('NWC invoice generation failed', { error });
    throw new Error('Failed to generate Lightning invoice via NWC');
  } finally {
    client.disconnect();
  }
}

/**
 * Lightning Address: Fetch invoice via LNURL-pay protocol
 */
async function generateLightningAddressInvoice(
  lightningAddress: string,
  amountBtc: number,
  description: string
): Promise<RailInvoice> {
  // Step 1: Resolve Lightning Address to LNURL-pay endpoint
  // Lightning address format: user@domain.com -> https://domain.com/.well-known/lnurlp/user
  const [user, domain] = lightningAddress.split('@');
  if (!user || !domain) {
    throw new Error(`Invalid Lightning Address: ${lightningAddress}`);
  }

  const lnurlpUrl = `https://${domain}/.well-known/lnurlp/${user}`;

  // Step 2: Fetch LNURL-pay metadata. The host is the recipient's choice, and
  // so is the callback it names below: both are asked through getPublicJson
  // (public addresses only, a time limit).
  const metaResponse = await getPublicJson(lnurlpUrl);
  if (!metaResponse.ok) {
    throw new Error(`LNURL-pay endpoint returned ${metaResponse.status}`);
  }

  const meta = (metaResponse.body ?? {}) as {
    tag?: unknown;
    callback?: unknown;
    minSendable?: unknown;
    maxSendable?: unknown;
    commentAllowed?: unknown;
  };

  if (meta.tag !== 'payRequest' || typeof meta.callback !== 'string') {
    throw new Error('LNURL endpoint is not a pay request');
  }

  // LNURL-pay protocol uses millisatoshis
  const amountSats = bitcoinToSats(amountBtc);
  const amountMsats = amountSats * 1000;
  const minSendable = Number(meta.minSendable);
  const maxSendable = Number(meta.maxSendable);

  // Validate amount is within bounds
  if (amountMsats < minSendable || amountMsats > maxSendable) {
    throw new Error(
      `Amount ${amountSats} sat is outside allowed range: ${minSendable / 1000}-${maxSendable / 1000} sat`
    );
  }

  // Step 3: Request invoice from callback URL
  let callbackUrl: URL;
  try {
    callbackUrl = new URL(meta.callback);
  } catch {
    throw new Error('LNURL endpoint is not a pay request');
  }
  callbackUrl.searchParams.set('amount', amountMsats.toString());
  if (description) {
    // LUD-12: the provider says how long a comment it takes and refuses a
    // longer one. A request's note can make the description long.
    const commentMax = Number(meta.commentAllowed);
    callbackUrl.searchParams.set(
      'comment',
      commentMax > 0 ? description.slice(0, commentMax) : description
    );
  }

  const invoiceResponse = await getPublicJson(callbackUrl.toString());
  if (!invoiceResponse.ok) {
    throw new Error(`LNURL callback returned ${invoiceResponse.status}`);
  }

  const invoiceData = (invoiceResponse.body ?? {}) as { pr?: unknown; verify?: unknown };

  if (!invoiceData.pr) {
    throw new Error('LNURL callback did not return a payment request');
  }
  const bolt11 = assertInvoiceAsksFor(invoiceData.pr, amountSats, 'LNURL callback');

  // LUD-21: providers like Alby and Coinos return a `verify` URL alongside the
  // invoice. Polling it lets us detect settlement trustlessly — without it the
  // flow degrades to buyer-confirmed ("I've paid").
  const verifyUrl =
    typeof invoiceData.verify === 'string' && invoiceData.verify.startsWith('https://')
      ? invoiceData.verify
      : null;

  return {
    bolt11,
    payment_hash: null, // LNURL-pay doesn't always return payment_hash directly
    onchain_address: null,
    lnurl_verify_url: verifyUrl,
    qr_data: bolt11.toUpperCase(),
    expires_at: new Date(Date.now() + LIGHTNING_INVOICE_EXPIRY_SECS * 1000).toISOString(),
  };
}

/**
 * BIP21 format: bitcoin:<address>?amount=<btc>&label=<description>. Exported so
 * an open on-chain request can be shown again exactly as it was minted.
 */
export function onchainPaymentUri(address: string, amountBtc: number, description: string): string {
  const params = new URLSearchParams();
  params.set('amount', amountBtc.toFixed(8));
  if (description) {
    params.set('label', description);
  }
  return `bitcoin:${address}?${params.toString()}`;
}

/**
 * On-chain: Generate BIP21 URI for QR code
 */
async function generateOnchainInvoice(
  address: string,
  amountBtc: number,
  description: string
): Promise<RailInvoice> {
  const bip21Uri = onchainPaymentUri(address, amountBtc, description);

  return {
    bolt11: null,
    payment_hash: null,
    onchain_address: address,
    lnurl_verify_url: null,
    qr_data: bip21Uri,
    // On-chain payments don't expire — address is valid forever
    expires_at: null,
  };
}
