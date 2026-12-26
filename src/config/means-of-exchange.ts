/**
 * Means of exchange — every way people pay each other, as one catalogue:
 * what each is, who runs it, and where to start.
 *
 * Nothing here is a second list. Each family is DERIVED from the registry that
 * already owns its members:
 *   - Bitcoin and Lightning  → BITCOIN_RAIL (payment-methods.ts)
 *   - wallets                → WALLET_PROVIDERS (wallet-providers.ts)
 *   - apps and banks         → PAYMENT_METHODS (payment-methods.ts)
 *   - cash and gold          → the PAYMENT_METHODS rows paid in person
 *   - other coins            → the PAYMENT_METHODS rows that hold themselves
 *   - national currencies    → CURRENCY_CODES (currencies.ts)
 *   - barter                 → BARTER_COPY (barter.ts)
 * Adding a rail or a wallet to its registry adds it here; this file only
 * holds the words for each FAMILY and the central banks behind the currencies.
 *
 * Progressive disclosure, the shape of Loki's model catalogue: a family shows
 * a plain one-liner and its "start here" first; entries marked `lead` show up
 * front, the rest fold; each entry's depth (custody, what a payer learns,
 * currencies) opens only for whoever asks.
 */

import { BARTER_COPY } from '@/config/barter';
import { CURRENCY_CODES, CURRENCY_METADATA, type CurrencyCode } from '@/config/currencies';
import {
  BITCOIN_RAIL,
  PAYMENT_METHOD_IDS,
  PAYMENT_METHODS,
  PAYMENT_REGIONS,
  payerLearns,
  type PaymentMethodId,
  type PaymentMethodKind,
  type PaymentRegion,
} from '@/config/payment-methods';
import { ROUTES } from '@/config/routes';
import { WALLET_PROVIDERS, type WalletProvider } from '@/config/wallet-providers';

export const EXCHANGE_FAMILY_IDS = [
  'bitcoin',
  'wallets',
  'rails',
  'currencies',
  'in_person',
  'coins',
  'barter',
] as const;
export type ExchangeFamilyId = (typeof EXCHANGE_FAMILY_IDS)[number];

export interface ExchangeLink {
  label: string;
  href: string;
  external?: boolean;
}

export interface ExchangeEntry {
  /** Stable and unique across families: `rail:twint`, `wallet:primal`, `currency:CHF`. */
  id: string;
  family: ExchangeFamilyId;
  name: string;
  /** What it is, in one plain line. */
  oneLiner: string;
  /** Who runs it. */
  runBy: string;
  /** The one step that starts using it. */
  start: ExchangeLink;
  /** Facts for whoever opens it. */
  depth: ReadonlyArray<{ label: string; value: string }>;
  /** Shown up front; the rest fold under "More". */
  lead: boolean;
  /** Set for a rail a person can list on their pay page: what "Yours" is read from. */
  railId?: PaymentMethodId;
  /** For apps and banks: the region heading it folds under. */
  region?: PaymentRegion;
  /** Search words beyond the name: currencies, the operator, the region. */
  keywords: string;
}

export interface ExchangeFamily {
  id: ExchangeFamilyId;
  title: string;
  /** One plain sentence: what this family is. */
  oneLiner: string;
  /** The first step for someone who has none of these yet. */
  startHere: ExchangeLink;
  entries: readonly ExchangeEntry[];
}

const CUSTODY_WORDS = {
  self: 'You hold it. Nobody can freeze it.',
  provider: 'The provider holds it until you move it.',
  custodial: 'The provider holds it until you move it.',
} as const;

const currenciesOf = (kind: PaymentMethodKind) =>
  kind.currencies === 'any' ? 'Any currency' : kind.currencies.join(', ');

function railEntry(kind: PaymentMethodKind, family: ExchangeFamilyId): ExchangeEntry {
  return {
    id: `rail:${kind.id}`,
    family,
    name: kind.name,
    oneLiner: kind.about,
    runBy: kind.runBy,
    start: { label: 'Add it', href: ROUTES.RECEIVE_ADD(kind.id) },
    depth: [
      { label: 'Who runs it', value: kind.runBy },
      { label: 'Moves', value: currenciesOf(kind) },
      { label: 'A payer learns', value: payerLearns(kind.reveals, 'your address') },
      { label: 'Who holds the money', value: CUSTODY_WORDS[kind.custody] },
      ...(kind.site ? [{ label: 'Their site', value: kind.site }] : []),
      {
        label: 'On OrangeCat',
        value:
          kind.region === 'in_person'
            ? 'Handed over when you meet. The payer says so and you confirm it, and it counts like any payment.'
            : 'Paid in their own app, straight to you. OrangeCat cannot see it arrive, so you confirm it.',
      },
    ],
    // Worldwide and Europe up front (the platform prices in francs by default);
    // every other region folds under its own heading.
    lead: ['worldwide', 'europe', 'in_person'].includes(kind.region),
    railId: kind.id,
    region: kind.region,
    keywords: [currenciesOf(kind), kind.runBy, PAYMENT_REGIONS[kind.region]].join(' '),
  };
}

function walletEntry(wallet: WalletProvider): ExchangeEntry {
  return {
    id: `wallet:${wallet.id}`,
    family: 'wallets',
    name: wallet.name,
    oneLiner: wallet.oneLiner,
    runBy: wallet.name,
    start: { label: `Get ${wallet.name}`, href: wallet.website, external: true },
    depth: [
      { label: 'Who holds the money', value: CUSTODY_WORDS[wallet.custody] },
      { label: 'Runs on', value: wallet.platforms.join(', ') },
      { label: 'Lightning', value: wallet.lightning ? 'Yes' : 'No, on-chain only' },
      {
        label: 'Gives you a Lightning address',
        value: wallet.lightningAddress
          ? wallet.minutesToLightningAddress
            ? `Yes, in about ${wallet.minutesToLightningAddress} minute${wallet.minutesToLightningAddress === 1 ? '' : 's'}`
            : 'Yes'
          : 'No',
      },
    ],
    // The beginner path: a wallet that hands out an address is payable today.
    lead: wallet.lightningAddress,
    keywords: [wallet.formFactor, wallet.custody, ...wallet.platforms].join(' '),
  };
}

/** The bodies that issue the currencies OrangeCat prices in. */
const CENTRAL_BANKS: Record<Exclude<CurrencyCode, 'BTC'>, { runBy: string; site: string }> = {
  CHF: { runBy: 'Swiss National Bank', site: 'https://www.snb.ch' },
  EUR: { runBy: 'European Central Bank', site: 'https://www.ecb.europa.eu' },
  USD: { runBy: 'Federal Reserve', site: 'https://www.federalreserve.gov' },
  GBP: { runBy: 'Bank of England', site: 'https://www.bankofengland.co.uk' },
};

function currencyEntry(code: Exclude<CurrencyCode, 'BTC'>): ExchangeEntry {
  const bank = CENTRAL_BANKS[code];
  return {
    id: `currency:${code}`,
    family: 'currencies',
    name: CURRENCY_METADATA[code].label,
    oneLiner: `Price anything in ${code}. A payer can pay it by Bitcoin at the day's rate, or through an app or bank that moves ${code}.`,
    runBy: bank.runBy,
    start: { label: `Show prices in ${code}`, href: ROUTES.SETTINGS_PREFERENCES },
    depth: [
      { label: 'Issued by', value: bank.runBy },
      { label: 'Their site', value: bank.site },
      {
        label: 'On OrangeCat',
        value:
          'Prices and goals are set in it. When it is paid in Bitcoin, the amount is worked out at the rate of the moment.',
      },
    ],
    lead: true,
    keywords: `${code} ${bank.runBy}`,
  };
}

const railKinds = PAYMENT_METHOD_IDS.filter(id => id !== 'other').map(id => PAYMENT_METHODS[id]);

export const EXCHANGE_FAMILIES: readonly ExchangeFamily[] = [
  {
    id: 'bitcoin',
    title: 'Bitcoin and Lightning',
    oneLiner:
      'Money nobody issues and nobody can freeze. It goes from the payer’s wallet straight to yours.',
    startHere: { label: 'Set up getting paid', href: ROUTES.RECEIVE },
    entries: [
      {
        id: 'bitcoin',
        family: 'bitcoin',
        name: BITCOIN_RAIL.name,
        oneLiner:
          'Digital money with a fixed supply, sent person to person. Best for larger amounts and savings.',
        runBy: 'Nobody alone: an open network of computers anyone can run',
        start: { label: 'Connect a wallet', href: ROUTES.DASHBOARD.WALLETS_CREATE },
        depth: [
          { label: 'Who holds the money', value: CUSTODY_WORDS[BITCOIN_RAIL.custody] },
          { label: 'A payer learns', value: payerLearns(BITCOIN_RAIL.reveals, 'your address') },
          { label: 'Unit here', value: 'BTC' },
          { label: 'Learn it properly', value: ROUTES.STUDY_BITCOIN },
        ],
        lead: true,
        keywords: 'btc on-chain bitcoin.org',
      },
      {
        id: 'lightning',
        family: 'bitcoin',
        name: 'Lightning',
        oneLiner:
          'Bitcoin payments that settle in seconds, small amounts included. What your OrangeCat pay link uses.',
        runBy: 'Nobody alone: an open network of payment channels built on Bitcoin',
        start: { label: 'Get your pay link', href: ROUTES.RECEIVE },
        depth: [
          {
            label: 'Your address',
            value:
              '<username>@orangecat.ch forwards each payment to your own wallet. OrangeCat never holds it.',
          },
          { label: 'A payer learns', value: payerLearns(BITCOIN_RAIL.reveals, 'your address') },
          { label: 'Which wallet', value: ROUTES.BITCOIN_WALLET_GUIDE },
        ],
        lead: true,
        keywords: 'lightning address lnurl invoice fast',
      },
    ],
  },
  {
    id: 'wallets',
    title: 'Wallets',
    oneLiner:
      'An app that holds your Bitcoin. Some hold it for you at first; others leave the keys with you from day one.',
    startHere: { label: 'Which wallet to get', href: ROUTES.BITCOIN_WALLET_GUIDE },
    entries: Object.values(WALLET_PROVIDERS).map(walletEntry),
  },
  {
    id: 'rails',
    title: 'Apps and banks',
    oneLiner:
      'The ways people already pay in their own country. List yours, and nobody has to own Bitcoin to pay you.',
    startHere: { label: 'Add a way to be paid', href: ROUTES.RECEIVE },
    entries: railKinds.filter(kind => kind.custody === 'provider').map(k => railEntry(k, 'rails')),
  },
  {
    id: 'currencies',
    title: 'Currencies',
    oneLiner:
      'The money a country issues. Set your prices in it; it is paid in Bitcoin or through an app or a bank.',
    startHere: { label: 'Choose your currency', href: ROUTES.SETTINGS_PREFERENCES },
    entries: CURRENCY_CODES.filter((c): c is Exclude<CurrencyCode, 'BTC'> => c !== 'BTC').map(
      currencyEntry
    ),
  },
  {
    id: 'in_person',
    title: 'Cash and gold',
    oneLiner:
      'Value you can hold. It changes hands when you meet, and nobody stands between you. Cash is a promise from a central bank; gold is only itself.',
    startHere: { label: 'Say where people can pay you', href: ROUTES.RECEIVE },
    entries: railKinds
      .filter(kind => kind.region === 'in_person')
      .map(k => railEntry(k, 'in_person')),
  },
  {
    id: 'coins',
    title: 'Other digital coins',
    oneLiner:
      'Besides Bitcoin there are thousands of digital coins. Each has its own rules, and its own people who can change them. Ask who that is before you hold one.',
    startHere: { label: 'Add a coin address', href: ROUTES.RECEIVE },
    entries: railKinds
      .filter(kind => kind.custody === 'self' && kind.region !== 'in_person')
      .map(k => railEntry(k, 'coins')),
  },
  {
    id: 'barter',
    title: 'Barter',
    oneLiner:
      'No money at all: your work for their goods. Both of you agree, and each delivery is tracked like a payment.',
    startHere: { label: BARTER_COPY.newCta, href: ROUTES.BARTER_NEW },
    entries: [
      {
        id: 'barter',
        family: 'barter',
        name: BARTER_COPY.title,
        oneLiner:
          'A website for a winery, paid one bottle a month for three years. Written once, delivered and confirmed one by one.',
        runBy: 'The two of you. OrangeCat keeps the terms and the tally.',
        start: { label: BARTER_COPY.newCta, href: ROUTES.BARTER_NEW },
        depth: [
          {
            label: 'How it works',
            value:
              'You propose the terms; they agree. Then the giver marks each delivery and the receiver confirms it.',
          },
          { label: 'Who holds anything', value: 'Nobody. Nothing moves through OrangeCat.' },
          { label: 'Your barters', value: ROUTES.BARTER },
        ],
        lead: true,
        keywords: 'trade swap exchange in kind',
      },
    ],
  },
];

/** Every entry, family order then registry order. */
export const EXCHANGE_ENTRIES: readonly ExchangeEntry[] = EXCHANGE_FAMILIES.flatMap(f => f.entries);

export const WAYS_TO_PAY_COPY = {
  title: 'Every way to pay',
  lede: 'Money, apps, coins and plain trade: what each is, who runs it, and where to start. Open any row for the detail.',
  search: 'Search: Twint, CHF, Europe…',
  more: (n: number) => `${n} more`,
  less: 'Show fewer',
  yours: 'Yours',
  details: 'Details',
  none: 'Nothing matches that.',
} as const;
