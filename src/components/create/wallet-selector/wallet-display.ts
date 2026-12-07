import { detectWalletType, type Wallet } from '@/types/wallet';
import { truncateAddress } from '@/utils/string';
import { destinationKey } from '@/lib/wallets/destinations';
import {
  WALLET_VISIBILITY_DEFAULT,
  WALLET_VISIBILITY_LEVELS,
  type WalletVisibility,
} from '@/config/wallet-visibility';

/**
 * How a wallet reads on a "Pay into" card: which rail the money arrives on,
 * where, and whether another of the person's wallets points at the same place.
 *
 * The card used to show a truncated label over a bare address. Two rows for
 * one Coinos account — "Coinos platform (fallback for broke…" and "Coinos
 * (NWC send + LN receive)", both orangecat@coinos.io — read as two wallets,
 * and nothing said they were the same account (2026-10-07).
 */
export type WalletRail = 'lightning' | 'onchain' | 'xpub';

export function walletRail(wallet: Pick<Wallet, 'address_or_xpub' | 'lightning_address'>): {
  rail: WalletRail;
  destination: string;
} {
  // Same order payments resolve in (walletResolutionService: NWC, then
  // Lightning, then on-chain): a wallet with both a Lightning address and an
  // on-chain address is paid over Lightning, so that is what the card says.
  if (wallet.lightning_address) {
    return { rail: 'lightning', destination: wallet.lightning_address };
  }
  if (wallet.address_or_xpub) {
    const xpub = detectWalletType(wallet.address_or_xpub) === 'xpub';
    return xpub
      ? { rail: 'xpub', destination: 'a new address for every payment' }
      : { rail: 'onchain', destination: truncateAddress(wallet.address_or_xpub) };
  }
  return { rail: 'lightning', destination: 'connected wallet' };
}

export const RAIL_LABEL: Record<WalletRail, string> = {
  lightning: 'Lightning',
  onchain: 'Bitcoin',
  xpub: 'Bitcoin',
};

/**
 * One card per place money lands. Two rows with the same Lightning address
 * are one destination to the person choosing (2026-12-07: the picker showed
 * orangecat@coinos.io twice). The card stands for the primary row, else the
 * oldest, so picking it links the row payments already resolve to.
 */
export interface Destination {
  wallet: Wallet;
  /** Every row receiving here, the representative included. */
  memberIds: string[];
}

export function oneCardPerDestination(wallets: Wallet[]): Destination[] {
  // Grouped by the same key the profile and wallets pages use, so the picker
  // and those pages agree on what "one destination" is.
  const groups = new Map<string, Wallet[]>();
  for (const w of wallets) {
    const key = destinationKey(w);
    groups.set(key, [...(groups.get(key) ?? []), w]);
  }
  return [...groups.values()].map(group => {
    const [wallet] = [...group].sort(
      (a, b) =>
        Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary)) ||
        String(a.created_at ?? '').localeCompare(String(b.created_at ?? ''))
    );
    return { wallet, memberIds: group.map(w => w.id) };
  });
}

/** Form-state key for the entity's SAVED wallet link (edit only); picking a card does not move it. */
export const LINKED_WALLET_FIELD = '_linked_wallet';

export interface LinkedWallet {
  walletId: string;
  visibility: WalletVisibility;
}

export function linkedWalletOf(formData: Record<string, unknown>): LinkedWallet | null {
  const raw = formData[LINKED_WALLET_FIELD] as Partial<LinkedWallet> | undefined;
  if (!raw?.walletId) {
    return null;
  }
  const visibility = (WALLET_VISIBILITY_LEVELS as readonly string[]).includes(
    raw.visibility as string
  )
    ? (raw.visibility as WalletVisibility)
    : WALLET_VISIBILITY_DEFAULT;
  return { walletId: raw.walletId, visibility };
}
