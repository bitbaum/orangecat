/**
 * Well-formed BOLT11 invoices for tests: right prefix, timestamp, expiry and
 * checksum, with a signature of zeros. Nothing here could be paid; it is what
 * the amount check reads (src/lib/bitcoin/bolt11-check.ts).
 */
import { bech32 } from 'bech32';

interface TestInvoice {
  /** Whole satoshis asked for. Leave out, with `amount`, for an invoice that names none. */
  sats?: number;
  /** The amount field as written, for cases satoshis cannot say ("15p", "1m"). */
  amount?: string;
  /** `bc` mainnet, `tb` testnet, `bcrt` regtest, `tbs` signet. */
  network?: 'bc' | 'tb' | 'bcrt' | 'tbs';
  /** When it was made. Default: now. */
  createdAt?: Date;
  /** Seconds it lives. Left out, the invoice carries no expiry field (an hour). */
  expirySeconds?: number;
}

const words = (value: number, count: number): number[] => {
  const out: number[] = [];
  let rest = value;
  for (let i = 0; i < count; i++) {
    out.unshift(rest % 32);
    rest = Math.floor(rest / 32);
  }
  return out;
};

export function testInvoice({
  sats,
  amount,
  network = 'bc',
  createdAt = new Date(),
  expirySeconds,
}: TestInvoice = {}): string {
  const field = amount ?? (sats === undefined ? '' : `${sats * 10}n`);
  const expiry = expirySeconds === undefined ? [] : [6, 0, 4, ...words(expirySeconds, 4)];
  return bech32.encode(
    `ln${network}${field}`,
    [...words(Math.floor(createdAt.getTime() / 1000), 7), ...expiry, ...new Array(104).fill(0)],
    4096
  );
}
