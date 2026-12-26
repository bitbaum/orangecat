/**
 * The code a banking app scans to fill in a transfer.
 *
 * Two standards, chosen by the account:
 *   - Switzerland and Liechtenstein: the Swiss QR code (SIX, Implementation
 *     Guidelines QR-bill 2.4, chapter 4): francs or euros, and it needs the
 *     account holder's postal address.
 *   - every other IBAN: the European Payments Council's code, euros only, and
 *     the name is enough.
 *
 * Null when there is no code to make. The IBAN to copy is always there.
 */

import type { AccountHolder, PayAmount } from '@/config/payment-methods';

export interface BankCode {
  /** What goes into the QR code. */
  data: string;
  /** A Swiss code is marked with the Swiss cross in its middle. */
  swiss: boolean;
  /** The amount written into the code, which may be in another currency than asked. */
  amount: PayAmount | null;
}

const MESSAGE_MAX = 140;
/** Accounts that only take a payment with the biller's own reference number (QR-IBAN). */
const needsReference = (iban: string) => {
  const institution = Number(iban.slice(4, 9));
  return institution >= 30000 && institution <= 31999;
};
const isSwiss = (iban: string) => /^(CH|LI)/.test(iban);

/**
 * One line of a code. A line break in it would shift everything after it, and
 * banks take Latin letters only, so an emoji in a title goes.
 */
const line = (text: string | undefined, max: number) =>
  (text ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[^\u0020-\u007e\u00a0-\u017f\u0218-\u021b€]/g, '')
    .trim()
    .slice(0, max)
    .trim();

/** Which currencies the account's code can carry; the first is what others are turned into. */
export function bankCodeCurrencies(iban: string): readonly string[] {
  return isSwiss(iban) ? ['CHF', 'EUR'] : ['EUR'];
}

/** Whether the code needs the address as well as the name. */
export const bankCodeNeedsAddress = isSwiss;

export function bankCode(input: {
  iban: string;
  holder: AccountHolder | null;
  /** In one of bankCodeCurrencies; anything else is left out for the payer to type. */
  amount: PayAmount | null;
  message: string;
}): BankCode | null {
  const { iban, holder } = input;
  const name = line(holder?.name, 70);
  if (!name) {
    return null;
  }
  const currencies = bankCodeCurrencies(iban);
  const fits =
    input.amount &&
    currencies.includes(input.amount.currency) &&
    input.amount.value >= 0.01 &&
    input.amount.value <= 999_999_999.99;
  const amount = fits ? input.amount : null;
  const figure = amount ? amount.value.toFixed(2) : '';
  const message = line(input.message, MESSAGE_MAX);

  if (!isSwiss(iban)) {
    const lines = ['BCD', '002', '1', 'SCT', '', name, iban, figure && `EUR${figure}`, '', ''];
    return { data: [...lines, message].join('\n').trimEnd(), swiss: false, amount };
  }

  const postalCode = line(holder?.postalCode, 16);
  const town = line(holder?.town, 35);
  if (!postalCode || !town || needsReference(iban)) {
    return null;
  }
  // "Bahnhofstrasse 12a" is one field to a person and two to a bank.
  const street = line(holder?.street, 87);
  const [, road, number] = /^(.*\S)\s+(\d\S{0,15})$/.exec(street) ?? [null, street, ''];
  const none = (count: number) => Array.from({ length: count }, () => '');
  const lines = [
    ...['SPC', '0200', '1', iban],
    ...['S', name, line(road, 70), number, postalCode, town, iban.slice(0, 2)],
    ...none(7), // the final creditor: reserved, must stay empty
    ...[figure, amount?.currency ?? currencies[0]],
    ...none(7), // who pays: the banking app knows
    ...['NON', '', message, 'EPD'],
  ];
  return { data: lines.join('\n'), swiss: true, amount };
}
