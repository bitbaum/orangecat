/**
 * On-chain transaction history for a wallet.
 *
 * "Show what the transactions are" needs more than a tx list: a transaction
 * that merely TOUCHES one of your addresses tells you nothing. What matters is
 * the NET movement for this wallet — outputs paid to it minus inputs spent from
 * it — which is the number a person reads as "I received 60,580 sats" or "I
 * sent 0.002 BTC".
 *
 * Server-side only. mempool.space must never be called from the browser: that
 * hands every visitor's IP and the owner's addresses to a third party. The same
 * lesson is already written into services/currency/rateSource.server.ts.
 */

import { SCAN_BATCH, scanUsedAddresses } from '@/domain/wallets/xpubScan';
import { satsToBitcoin } from '@/services/currency';
import { fetchAddressStats, mempoolJson } from '@/lib/bitcoin/addressBalance';
import { logger } from '@/utils/logger';
import { explorerTxUrl } from '@/lib/bitcoin/explorer';

/** Most recent transactions returned to the caller. */
const MAX_TRANSACTIONS = 25;

export interface OnchainTransaction {
  txid: string;
  /**
   * Net movement for THIS wallet, in BTC. Positive = received, negative = sent.
   * Not the transaction's total value, which would be meaningless here.
   */
  netBtc: number;
  direction: 'in' | 'out';
  confirmed: boolean;
  /** Unix seconds; null while unconfirmed. */
  blockTime: number | null;
  /** mempool.space link, so the owner can verify independently. */
  explorerUrl: string;
}

/** What the chain says about a wallet, read in one pass. */
export interface WalletChainView {
  /** What the wallet holds right now, confirmed plus unconfirmed. */
  balanceBtc: number;
  /** Newest first, at most MAX_TRANSACTIONS. */
  transactions: OnchainTransaction[];
}

interface MempoolVout {
  scriptpubkey_address?: string;
  value?: number;
}
interface MempoolTx {
  txid: string;
  vin?: { prevout?: MempoolVout }[];
  vout?: MempoolVout[];
  status?: { confirmed?: boolean; block_time?: number };
}

/**
 * The addresses this wallet actually uses, each with what it holds.
 *
 * A plain address is itself. An extended key is scanned the same way a wallet
 * app does it (both chains, gap limit), because mempool.space has no xpub
 * endpoint at all — see xpubScan.ts. Unconfirmed activity counts as use: a
 * payment still in the mempool is exactly the one an owner is waiting to see.
 */
async function walletAddresses(
  walletType: string,
  addressOrXpub: string
): Promise<{ address: string; balanceSats: number }[]> {
  if (walletType !== 'xpub') {
    const { balanceSats } = await fetchAddressStats(addressOrXpub);
    return [{ address: addressOrXpub, balanceSats }];
  }

  const used = await scanUsedAddresses(addressOrXpub, async address => {
    const { balanceSats, txCount } = await fetchAddressStats(address);
    return { used: txCount > 0, value: balanceSats };
  });
  return used.map(a => ({ address: a.address, balanceSats: a.value }));
}

/** Net sats this transaction moved for the given address set. */
function netSatsFor(tx: MempoolTx, owned: Set<string>): number {
  const received = (tx.vout ?? [])
    .filter(o => o.scriptpubkey_address && owned.has(o.scriptpubkey_address))
    .reduce((sum, o) => sum + (o.value ?? 0), 0);
  const spent = (tx.vin ?? [])
    .map(i => i.prevout)
    .filter((o): o is MempoolVout => Boolean(o?.scriptpubkey_address))
    .filter(o => owned.has(o.scriptpubkey_address!))
    .reduce((sum, o) => sum + (o.value ?? 0), 0);
  return received - spent;
}

/**
 * A wallet's balance and recent transactions, read from the chain together.
 *
 * Together, because they were read apart and disagreed: the balance was a
 * number stored at the last manual refresh, the list was live, so a wallet
 * that had since been emptied showed its old balance above the transaction
 * that emptied it.
 *
 * Throws on transport failure rather than returning an empty view — "no
 * transactions" and "we could not look" must not render identically, which is
 * the mistake that made every xpub balance read 0.
 */
export async function readWalletChain(
  walletType: string,
  addressOrXpub: string
): Promise<WalletChainView> {
  const addresses = await walletAddresses(walletType, addressOrXpub);
  const balanceSats = addresses.reduce((sum, a) => sum + a.balanceSats, 0);
  const owned = new Set(addresses.map(a => a.address));
  const seen = new Map<string, OnchainTransaction>();

  // A few addresses at a time, for the reason SCAN_BATCH gives; netted in
  // address order afterwards, so the result does not depend on which came back
  // first.
  const histories: MempoolTx[][] = [];
  for (let i = 0; i < addresses.length; i += SCAN_BATCH) {
    const batch = addresses.slice(i, i + SCAN_BATCH);
    histories.push(
      ...(await Promise.all(
        batch.map(({ address }) =>
          mempoolJson<MempoolTx[]>(`/address/${encodeURIComponent(address)}/txs`)
        )
      ))
    );
  }

  for (const txs of histories) {
    for (const tx of txs) {
      // A transaction can touch several of our addresses; net it once.
      if (seen.has(tx.txid)) {
        continue;
      }
      const netSats = netSatsFor(tx, owned);
      seen.set(tx.txid, {
        txid: tx.txid,
        netBtc: satsToBitcoin(netSats),
        direction: netSats >= 0 ? 'in' : 'out',
        confirmed: tx.status?.confirmed ?? false,
        blockTime: tx.status?.block_time ?? null,
        explorerUrl: explorerTxUrl(tx.txid),
      });
    }
  }

  const all = [...seen.values()].sort(
    // Unconfirmed first (blockTime null), then newest.
    (a, b) => (b.blockTime ?? Number.MAX_SAFE_INTEGER) - (a.blockTime ?? Number.MAX_SAFE_INTEGER)
  );

  logger.info('Read wallet from the chain', {
    walletType,
    addressCount: addresses.length,
    txCount: all.length,
  });

  return {
    balanceBtc: satsToBitcoin(Math.max(0, balanceSats)),
    transactions: all.slice(0, MAX_TRANSACTIONS),
  };
}

/** The transactions alone, for callers that have no use for the balance. */
export async function fetchWalletTransactions(
  walletType: string,
  addressOrXpub: string
): Promise<OnchainTransaction[]> {
  return (await readWalletChain(walletType, addressOrXpub)).transactions;
}
