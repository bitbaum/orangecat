/**
 * Copy for "where should money land?" — shared by /receive and entity create.
 * Plain language. The classifier still accepts every rail; the words do not
 * quiz anyone on which rail they pasted.
 */

import { APP_NAME } from '@/config/brand';
import { OTHER_WAYS_IN_WORDS } from '@/config/payment-methods';

/** Said wherever a wallet is asked for: a wallet is for Bitcoin, and not the only way. */
export const OTHER_WAYS_LINE = `To be paid by ${OTHER_WAYS_IN_WORDS}, add it under Money, Receive.`;

export const PAY_DESTINATION_COPY = {
  whyToggle: 'Why do I need this?',
  whyBody: `${APP_NAME} does not hold your money, so it has to know where Bitcoin for you goes. Paste what your own Bitcoin app shows when you tap Receive. ${OTHER_WAYS_LINE}`,
  payInto: 'Pay into',
  straightToWallet: 'Payments go straight to the wallet you pick. OrangeCat never holds the money.',
  differentDestination: 'Use a different destination',
  back: 'Back',
  onchainHint: 'Payments here use regular Bitcoin. They work, and they are not instant.',
} as const;
