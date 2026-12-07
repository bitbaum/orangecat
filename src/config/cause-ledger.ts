/**
 * Words for one cause's ledger, when its wallet is shared — one place, because
 * the ledger page, the card on the cause's own page and the wallet picker all
 * have to say the same thing about the same situation.
 */

import type { CauseLedgerSharing } from '@/services/wallets/causeLedger';

/**
 * Said when the wallet receives for more than this cause; null when it does not.
 * Stated, not hidden: a supporter who finds out later that the wallet is shared
 * trusts the page less than one who was told.
 */
export function sharedWalletSentence(sharing: CauseLedgerSharing, title: string): string | null {
  const parts: string[] = [];
  if (sharing.otherEntities > 0) {
    parts.push(
      sharing.otherEntities === 1 ? 'one other page' : `${sharing.otherEntities} other pages`
    );
  }
  if (sharing.alsoPersonal) {
    parts.push('its owner personally');
  }
  if (parts.length === 0) {
    return null;
  }
  return `This wallet also receives for ${parts.join(' and ')}. Payments made for ${title} are recorded apart from the rest and listed here.`;
}

/** What the wallet picker says when a wallet already receives for other pages. */
export const SHARED_WALLET_PICKER_COPY = {
  /** A plain address: payments are told apart, spending cannot be. */
  address: (count: number) =>
    `This wallet already receives for ${count} other ${count === 1 ? 'page' : 'pages'}. Each page still lists its own payments, but they all land at one address, so nobody can see which page's money was spent on what — and anyone can link these pages on the blockchain. To show where each page's money went, add a separate account in your wallet app (same backup phrase, its own key) and paste that key here.`,
  /** An extended key: every payment has its own address, so spending is traceable per page. */
  key: (count: number) =>
    `Also receives for ${count} other ${count === 1 ? 'page' : 'pages'}. That works: each payment gets its own address, so this page's ledger shows exactly what came in for it, what is still held and what was spent.`,
  /** Lightning: payments are told apart; spending is off-chain. */
  lightning: (count: number) =>
    `Also linked to ${count} other ${count === 1 ? 'page' : 'pages'}. Each page lists its own payments, but Lightning spending is not on the blockchain, so the ledger cannot show where the money went. Visitors can see these pages share a Lightning address.`,
} as const;
