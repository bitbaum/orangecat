/**
 * The check an invoice passes before a connected wallet pays it.
 *
 * `bolt11.ts` reads the prefix so a person can be shown a figure. This reads
 * the whole invoice (bech32, checksum included) and answers one question:
 * is this a live mainnet invoice for exactly the amount that was agreed?
 *
 * The invoice a wallet is asked to pay is written by the other side: the
 * recipient's wallet or their Lightning address provider. What it asks for
 * is therefore compared with what the payer was shown, to the millisatoshi,
 * before anything is sent. An invoice with no amount is refused too: the
 * wallet would be left to decide the figure.
 *
 * The signature is not verified here. The paying wallet does that; a forged
 * signature is its refusal to make, an inflated amount is ours.
 */

import { bech32 } from 'bech32';
import { normalizeBolt11, type Bolt11Network } from './bolt11';

/** Longest invoice read. Real ones stay under 1500 characters. */
const MAX_LENGTH = 4096;
const TIMESTAMP_WORDS = 7;
const SIGNATURE_WORDS = 104;
/** Tagged field `x`: seconds until the invoice expires. */
const TAG_EXPIRY = 6;
/** BOLT11: an invoice without an expiry field lives for an hour. */
const DEFAULT_EXPIRY_SECONDS = 3600;
const MSAT_PER_SAT = BigInt(1000);

/** Order matters: `lnbcrt` before `lnbc`, `lntbs` before `lntb`. */
const NETWORKS: ReadonlyArray<[string, Bolt11Network]> = [
  ['lnbcrt', 'regtest'],
  ['lntbs', 'signet'],
  ['lnbc', 'mainnet'],
  ['lntb', 'testnet'],
];

/** Millisatoshi per unit of each BOLT11 multiplier; `p` is a tenth of one. */
const MSAT_PER_UNIT: Record<string, bigint> = {
  '': BigInt(100_000_000_000),
  m: BigInt(100_000_000),
  u: BigInt(100_000),
  n: BigInt(100),
};

export interface DecodedBolt11 {
  network: Bolt11Network;
  /** Null for an invoice that names no amount. */
  amountMsat: bigint | null;
  /** Unix seconds. */
  createdAt: number;
  /** Unix seconds. */
  expiresAt: number;
}

function amountOf(field: string): bigint | null | undefined {
  if (field === '') {
    return null;
  }
  const match = /^(\d+)([munp]?)$/.exec(field);
  if (!match) {
    return undefined;
  }
  const digits = BigInt(match[1]);
  if (match[2] === 'p') {
    // A pico-bitcoin is a tenth of a millisatoshi: only whole ones exist.
    return digits % BigInt(10) === BigInt(0) ? digits / BigInt(10) : undefined;
  }
  return digits * MSAT_PER_UNIT[match[2]];
}

const numberOf = (words: number[]) => words.reduce((sum, word) => sum * 32 + word, 0);

/** Seconds of life from the tagged fields, or undefined when they do not parse. */
function expiryOf(fields: number[]): number | undefined {
  let expiry = DEFAULT_EXPIRY_SECONDS;
  let at = 0;
  while (at < fields.length) {
    if (at + 3 > fields.length) {
      return undefined;
    }
    const length = fields[at + 1] * 32 + fields[at + 2];
    const end = at + 3 + length;
    if (end > fields.length) {
      return undefined;
    }
    if (fields[at] === TAG_EXPIRY) {
      expiry = numberOf(fields.slice(at + 3, end));
    }
    at = end;
  }
  return expiry;
}

/** Read an invoice whole. Null when it is not a well-formed BOLT11 invoice. */
export function decodeBolt11(input: string): DecodedBolt11 | null {
  const invoice = normalizeBolt11(input);
  const decoded = invoice.length <= MAX_LENGTH ? bech32.decodeUnsafe(invoice, MAX_LENGTH) : null;
  if (!decoded || decoded.words.length < TIMESTAMP_WORDS + SIGNATURE_WORDS) {
    return null;
  }
  const hit = NETWORKS.find(([prefix]) => decoded.prefix.startsWith(prefix));
  if (!hit) {
    return null;
  }
  const amountMsat = amountOf(decoded.prefix.slice(hit[0].length));
  if (amountMsat === undefined) {
    return null;
  }
  const createdAt = numberOf(decoded.words.slice(0, TIMESTAMP_WORDS));
  const expiry = expiryOf(
    decoded.words.slice(TIMESTAMP_WORDS, decoded.words.length - SIGNATURE_WORDS)
  );
  if (expiry === undefined) {
    return null;
  }
  return { network: hit[1], amountMsat, createdAt, expiresAt: createdAt + expiry };
}

export type InvoiceRefusal =
  'not_an_invoice' | 'wrong_network' | 'no_amount' | 'wrong_amount' | 'expired';

export type InvoiceCheck = { ok: true; invoice: string } | { ok: false; refusal: InvoiceRefusal };

/**
 * May a wallet pay this invoice for `expectedSats`? Only when it is a mainnet
 * invoice that has not expired and asks for exactly that many satoshis.
 */
export function checkInvoiceForPayment(
  input: string,
  expectedSats: number,
  now: Date = new Date()
): InvoiceCheck {
  const invoice = normalizeBolt11(input);
  const decoded = decodeBolt11(invoice);
  if (!decoded) {
    return { ok: false, refusal: 'not_an_invoice' };
  }
  if (decoded.network !== 'mainnet') {
    return { ok: false, refusal: 'wrong_network' };
  }
  if (decoded.amountMsat === null) {
    return { ok: false, refusal: 'no_amount' };
  }
  if (
    !Number.isSafeInteger(expectedSats) ||
    expectedSats <= 0 ||
    decoded.amountMsat !== BigInt(expectedSats) * MSAT_PER_SAT
  ) {
    return { ok: false, refusal: 'wrong_amount' };
  }
  if (decoded.expiresAt * 1000 <= now.getTime()) {
    return { ok: false, refusal: 'expired' };
  }
  return { ok: true, invoice };
}
