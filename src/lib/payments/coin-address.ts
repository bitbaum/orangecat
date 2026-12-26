/**
 * Is this really an address of that coin? By its own checksum, never by shape:
 * money sent to a mistyped address is gone.
 */

import { keccak_256 } from '@noble/hashes/sha3.js';
import { bech32, bech32m } from 'bech32';
import bs58check from 'bs58check';
import { PAYMENT_HANDLE_MAX_LENGTH, type PaymentMethodId } from '@/config/payment-methods';

/** Unified (u1…), Sapling (zs1…) or transparent (t1…/t3…). Unified ones exceed bech32's usual 90. */
function zcash(address: string): string | null {
  try {
    if (/^t[13]/.test(address)) {
      const decoded = bs58check.decode(address);
      return decoded.length === 22 && decoded[0] === 0x1c ? address : null;
    }
    const [codec, prefix] = address.startsWith('zs1') ? [bech32, 'zs'] : [bech32m, 'u'];
    return codec.decode(address, PAYMENT_HANDLE_MAX_LENGTH).prefix === prefix ? address : null;
  } catch {
    return null;
  }
}

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** Monero's base58 works in blocks: this many characters stand for that many bytes. */
const BLOCK_BYTES: Record<number, number> = { 2: 1, 3: 2, 5: 3, 6: 4, 7: 5, 9: 6, 10: 7, 11: 8 };
/** Main network: standard, integrated and subaddress. */
const MONERO_NETWORK = [18, 19, 42];

function moneroBytes(address: string): Uint8Array | null {
  const bytes: number[] = [];
  for (let at = 0; at < address.length; at += 11) {
    const block = address.slice(at, at + 11);
    const size = BLOCK_BYTES[block.length];
    if (!size) {
      return null;
    }
    let value = 0n;
    for (const char of block) {
      const digit = BASE58.indexOf(char);
      if (digit < 0) {
        return null;
      }
      value = value * 58n + BigInt(digit);
    }
    if (value >= 1n << BigInt(8 * size)) {
      return null;
    }
    for (let shift = size - 1; shift >= 0; shift -= 1) {
      bytes.push(Number((value >> BigInt(8 * shift)) & 0xffn));
    }
  }
  return Uint8Array.from(bytes);
}

function monero(address: string): string | null {
  if (address.length !== 95 && address.length !== 106) {
    return null;
  }
  const bytes = moneroBytes(address);
  if (!bytes || !MONERO_NETWORK.includes(bytes[0])) {
    return null;
  }
  const sum = keccak_256(bytes.slice(0, -4));
  return bytes.slice(-4).every((byte, i) => byte === sum[i]) ? address : null;
}

/**
 * An Ethereum-style address carries its checksum in its capitals (EIP-55). One
 * written in a single case carries none, and is stored with it.
 */
function ethereum(address: string): string | null {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    return null;
  }
  const plain = address.slice(2).toLowerCase();
  const hash = keccak_256(new TextEncoder().encode(plain));
  const summed = `0x${[...plain]
    .map((char, i) => {
      const nibble = i % 2 === 0 ? hash[i >> 1] >> 4 : hash[i >> 1] & 0xf;
      return nibble >= 8 ? char.toUpperCase() : char;
    })
    .join('')}`;
  const written = address.slice(2);
  const singleCase = written === plain || written === plain.toUpperCase();
  return singleCase || address === summed ? summed : null;
}

const CHECKS: Partial<Record<PaymentMethodId, (address: string) => string | null>> = {
  zcash,
  monero,
  usdc: ethereum,
};

/** The address as it is stored, or null when its checksum does not hold. */
export function checkCoinAddress(method: PaymentMethodId, address: string): string | null {
  return CHECKS[method]?.(address) ?? null;
}
