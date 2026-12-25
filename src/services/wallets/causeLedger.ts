/**
 * Where one cause's money went — even when its wallet also receives for others.
 *
 * One wallet for five causes is what most people want: one app, one backup.
 * The question a supporter of ONE of them asks is "will my payment go to this
 * cause, not to the owner's business that shares the wallet?". A wallet ledger
 * cannot answer it: it mixes every cause together. This one can, because each
 * payment is recorded against the entity it was made for (contributions →
 * payment_intents), and Bitcoin keeps coins at the address they arrived at:
 *
 *   - IN: every settled payment made for this entity, from our own records.
 *   - HELD or SPENT: for an on-chain payment that arrived at an address of its
 *     own (an extended-key wallet gives each payer a fresh one), the chain says
 *     whether those coins are still there, and if not, the transaction that
 *     spent them, with the owner's note on it. That is a proof, not a promise.
 *   - NOT TRACEABLE, said as such: Lightning payments (their spending is not on
 *     the chain) and payments to a plain address shared with other causes
 *     (once coins share an address, which cause's coins moved cannot be told).
 *
 * Published only when the entity's primary wallet link is `public`, the
 * owner's existing "Fully public" choice (config/wallet-visibility.ts). Server
 * only: the chain is read here, never from a visitor's browser.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase/admin';
import { getTableName, type EntityType } from '@/config/entity-registry';
import { DATABASE_TABLES } from '@/config/database-tables';
import { mempoolJson } from '@/lib/bitcoin/addressBalance';
import { explorerAddressUrl, explorerTxUrl } from '@/lib/bitcoin/explorer';
import { SCAN_BATCH } from '@/domain/wallets/xpubScan';
import { logger } from '@/utils/logger';

/** Newest payments shown; totals cover the same set. */
export const CAUSE_LEDGER_LIMIT = 50;

export type CoinState =
  /** Still at the address it arrived at. */
  | { kind: 'held' }
  /** Moved on by this transaction. */
  | {
      kind: 'spent';
      txid: string;
      spentAt: number | null;
      explorerUrl: string;
      note: string | null;
    }
  /** Lightning, or an address other causes share: spending cannot be told apart. */
  | { kind: 'untraceable'; reason: 'lightning' | 'shared_address' | 'direct' }
  /** The chain could not be read just now. */
  | { kind: 'unknown' };

export interface CauseLedgerEntry {
  amountBtc: number;
  paidAt: string | null;
  rail: 'onchain' | 'lightning' | 'direct';
  /** Where it arrived, for on-chain payments: checkable on any explorer. */
  addressUrl: string | null;
  coin: CoinState;
}

export interface CauseLedgerSharing {
  /** Other entities whose payments also land in this wallet. */
  otherEntities: number;
  /** The wallet is a person's own, so payments to them land here too. */
  alsoPersonal: boolean;
}

export interface CauseLedger {
  walletId: string;
  /** The wallet publishes its own full ledger too (its owner's switch). */
  walletLedgerPublic: boolean;
  sharing: CauseLedgerSharing;
  entries: CauseLedgerEntry[];
  totals: { receivedBtc: number; heldBtc: number; spentBtc: number; untracedBtc: number };
  /** Some on-chain payments could not be checked just now. */
  couldNotRead: boolean;
  /** At least one payment can be followed on the chain (held, spent or unread). */
  anyTraceable: boolean;
}

interface PrimaryLink {
  walletId: string;
  sharing: CauseLedgerSharing;
  walletLedgerPublic: boolean;
  staticAddress: string | null;
}

/**
 * The entity's public primary wallet, and who else it receives for.
 * Null when the owner has not made this fundraise fully public. DB only.
 */
async function readPublicPrimaryLink(
  db: SupabaseClient,
  entityType: EntityType,
  entityId: string
): Promise<PrimaryLink | null> {
  // The same primary link get_entity_funding_stats reads: is_primary, oldest first.
  const { data: link } = await db
    .from(DATABASE_TABLES.ENTITY_WALLETS)
    .select('wallet_id, visibility')
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .eq('is_primary', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  const primary = link as { wallet_id: string; visibility: string } | null;
  if (!primary || primary.visibility !== 'public') {
    return null;
  }

  const [{ data: walletRow }, { data: otherLinks }] = await Promise.all([
    db
      .from(getTableName('wallet'))
      .select('id, is_active, open_accounting, profile_id, wallet_type, address_or_xpub')
      .eq('id', primary.wallet_id)
      .maybeSingle(),
    db
      .from(DATABASE_TABLES.ENTITY_WALLETS)
      .select('entity_type, entity_id')
      .eq('wallet_id', primary.wallet_id),
  ]);
  const wallet = walletRow as {
    id: string;
    is_active: boolean | null;
    open_accounting: boolean | null;
    profile_id: string | null;
    wallet_type: string | null;
    address_or_xpub: string | null;
  } | null;
  if (!wallet?.is_active) {
    return null;
  }

  const others = (
    (otherLinks as Array<{ entity_type: string; entity_id: string }> | null) ?? []
  ).filter(l => !(l.entity_type === entityType && l.entity_id === entityId));

  return {
    walletId: wallet.id,
    walletLedgerPublic: wallet.open_accounting === true,
    sharing: { otherEntities: others.length, alsoPersonal: !!wallet.profile_id },
    staticAddress: wallet.wallet_type === 'address' ? wallet.address_or_xpub : null,
  };
}

/**
 * Whether a cause publishes its ledger, and how many payments it holds — for
 * the card on the entity's own page. DB only, so a page view costs no chain read.
 */
export async function readCauseLedgerSummary(
  entityType: EntityType,
  entityId: string
): Promise<{ payments: number; sharing: CauseLedgerSharing } | null> {
  try {
    const db = getAdminClient() as unknown as SupabaseClient;
    const link = await readPublicPrimaryLink(db, entityType, entityId);
    if (!link) {
      return null;
    }
    const { count } = await db
      .from(DATABASE_TABLES.CONTRIBUTIONS)
      .select('id, payment_intents!inner(status)', { count: 'exact', head: true })
      .eq('entity_type', entityType)
      .eq('entity_id', entityId)
      .eq('payment_intents.status', 'paid');
    return { payments: count ?? 0, sharing: link.sharing };
  } catch (err) {
    logger.warn('Could not read a cause ledger summary', {
      entityType,
      entityId,
      error: err instanceof Error ? err.message : 'unknown',
    });
    return null;
  }
}

interface PaidRow {
  amount_btc: number | string;
  payment_intents: {
    paid_at: string | null;
    payment_method: string;
    onchain_address: string | null;
  } | null;
}

interface MempoolTx {
  txid: string;
  vin?: { prevout?: { scriptpubkey_address?: string } }[];
  status?: { block_time?: number };
}

/** Every transaction that spent coins from one address, oldest first. */
async function spendsFrom(address: string): Promise<MempoolTx[]> {
  const txs = await mempoolJson<MempoolTx[]>(`/address/${encodeURIComponent(address)}/txs`);
  return txs
    .filter(tx => (tx.vin ?? []).some(i => i.prevout?.scriptpubkey_address === address))
    .sort(
      (a, b) =>
        (a.status?.block_time ?? Number.MAX_SAFE_INTEGER) -
        (b.status?.block_time ?? Number.MAX_SAFE_INTEGER)
    );
}

/** Slack for the clock: a payment is marked paid shortly after its block. */
const PAID_AT_SLACK_S = 3 * 60 * 60;

/**
 * The spend that moved THIS payment's coins: the first one after it arrived.
 * A spend from before the payment moved other coins that happened to sit at
 * the same address, and calling it this payment's would invent a story.
 */
function spendAfter(spends: MempoolTx[], paidAt: string | null): MempoolTx | null {
  const paid = paidAt ? Math.floor(new Date(paidAt).getTime() / 1000) - PAID_AT_SLACK_S : 0;
  return spends.find(tx => (tx.status?.block_time ?? Number.MAX_SAFE_INTEGER) >= paid) ?? null;
}

/** The full ledger for one entity, reading the chain. Null when not public. */
export async function readCauseLedger(
  entityType: EntityType,
  entityId: string
): Promise<CauseLedger | null> {
  const db = getAdminClient() as unknown as SupabaseClient;
  const link = await readPublicPrimaryLink(db, entityType, entityId);
  if (!link) {
    return null;
  }

  const { data } = await db
    .from(DATABASE_TABLES.CONTRIBUTIONS)
    .select('amount_btc, payment_intents!inner(paid_at, payment_method, onchain_address, status)')
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .eq('payment_intents.status', 'paid')
    .order('created_at', { ascending: false })
    .limit(CAUSE_LEDGER_LIMIT);
  const rows = (data as unknown as PaidRow[] | null) ?? [];

  // A plain address that other causes (or the owner personally) are also paid
  // at: coins there are one pile, so a spend cannot be attributed to a cause.
  const addressIsShared =
    link.staticAddress !== null && (link.sharing.otherEntities > 0 || link.sharing.alsoPersonal);

  // Read each traceable address once, a few at a time (see SCAN_BATCH).
  const traceable = [
    ...new Set(
      rows
        .map(r => r.payment_intents?.onchain_address ?? null)
        .filter((a): a is string => !!a && !(addressIsShared && a === link.staticAddress))
    ),
  ];
  const chain = new Map<string, MempoolTx[] | 'error'>();
  for (let i = 0; i < traceable.length; i += SCAN_BATCH) {
    await Promise.all(
      traceable.slice(i, i + SCAN_BATCH).map(async address => {
        try {
          chain.set(address, await spendsFrom(address));
        } catch (err) {
          chain.set(address, 'error');
          logger.warn('Cause ledger could not read an address', {
            entityType,
            entityId,
            error: err instanceof Error ? err.message : 'unknown',
          });
        }
      })
    );
  }

  // Each on-chain payment's own spend, worked out before notes are looked up.
  const spendOf = new Map<PaidRow, MempoolTx | null | 'error'>();
  for (const row of rows) {
    const address = row.payment_intents?.onchain_address;
    const read = address ? chain.get(address) : undefined;
    if (read !== undefined) {
      spendOf.set(
        row,
        read === 'error' ? 'error' : spendAfter(read, row.payment_intents?.paid_at ?? null)
      );
    }
  }
  const spendTxids = [...spendOf.values()]
    .filter((v): v is MempoolTx => !!v && v !== 'error')
    .map(tx => tx.txid);
  const notes = new Map<string, string>();
  if (spendTxids.length > 0) {
    const { data: noteRows } = await db
      .from(DATABASE_TABLES.WALLET_TRANSACTION_NOTES)
      .select('txid, note')
      .eq('wallet_id', link.walletId)
      .in('txid', spendTxids);
    for (const n of (noteRows as Array<{ txid: string; note: string }> | null) ?? []) {
      notes.set(n.txid, n.note);
    }
  }

  const entries: CauseLedgerEntry[] = rows.map(row => {
    const intent = row.payment_intents;
    const amountBtc = Number(row.amount_btc);
    const address = intent?.onchain_address ?? null;
    const method = intent?.payment_method;
    const rail = method === 'onchain' || method === 'direct' ? method : 'lightning';
    let coin: CoinState;
    if (rail === 'direct') {
      coin = { kind: 'untraceable', reason: 'direct' };
    } else if (rail === 'lightning' || !address) {
      coin = { kind: 'untraceable', reason: 'lightning' };
    } else if (addressIsShared && address === link.staticAddress) {
      coin = { kind: 'untraceable', reason: 'shared_address' };
    } else {
      const read = spendOf.get(row);
      coin =
        read === 'error' || read === undefined
          ? { kind: 'unknown' }
          : read === null
            ? { kind: 'held' }
            : {
                kind: 'spent',
                txid: read.txid,
                spentAt: read.status?.block_time ?? null,
                explorerUrl: explorerTxUrl(read.txid),
                note: notes.get(read.txid) ?? null,
              };
    }
    return {
      amountBtc,
      paidAt: intent?.paid_at ?? null,
      rail,
      addressUrl: rail === 'onchain' && address ? explorerAddressUrl(address) : null,
      coin,
    };
  });

  const sum = (pick: (e: CauseLedgerEntry) => boolean) =>
    entries.filter(pick).reduce((total, e) => total + e.amountBtc, 0);

  return {
    walletId: link.walletId,
    walletLedgerPublic: link.walletLedgerPublic,
    sharing: link.sharing,
    entries,
    totals: {
      receivedBtc: sum(() => true),
      heldBtc: sum(e => e.coin.kind === 'held'),
      spentBtc: sum(e => e.coin.kind === 'spent'),
      untracedBtc: sum(e => e.coin.kind === 'untraceable'),
    },
    couldNotRead: entries.some(e => e.coin.kind === 'unknown'),
    anyTraceable: entries.some(e => e.coin.kind !== 'untraceable'),
  };
}
