/**
 * Ways to be paid — SSOT for every rail money can reach a person through.
 *
 * Money is a transferable record of energy spent; a rail is a door that
 * record moves through. Every door differs on exactly three axes, and those
 * axes are what this registry encodes (docs/architecture/MONEY_RAILS.md):
 *
 *   identity — what the payer learns about you at the moment of paying.
 *              Fiat rails are identity-bound by law: the payer's app shows
 *              your registered name, and many need your phone number. Bitcoin
 *              and Zcash show a handle and nothing else.
 *   custody  — who holds the money the moment it lands: you, or a provider.
 *   reach    — where in the world people use it, and what it moves.
 *
 * Bitcoin stays the native rail (wallets, invoices, settlement watched by the
 * system) and is described here as BITCOIN_RAIL so the Receive list can state
 * its axes in the same words as every other row. The rest are handles: the
 * pay page shows each with the one action its service has — a link that opens
 * the app with the amount filled in, or the handle to copy — and they settle
 * OUTSIDE OrangeCat. Nothing here is ever marked paid.
 *
 * Pseudonymous by default (AGENTS.md → "Principles"): listing a fiat rail is the
 * opt-in to real identity, so the sheet says what a payer learns before Save,
 * and every row can be `on_request` — shown on the page by name only, the
 * handle shared in a message when the owner decides.
 *
 * Adding a rail is one entry here. The sheet, the public rows, the API's
 * accepted ids and the normaliser all read this list.
 */

export const PAYMENT_METHOD_IDS = [
  // Worldwide
  'paypal',
  'revolut',
  'wise',
  'bank',
  'zcash',
  'monero',
  'usdc',
  'other',
  // In person
  'cash',
  'gold',
  // Europe
  'twint',
  'bizum',
  'wero',
  'tikkie',
  'swish',
  'mobilepay',
  // Americas
  'cashapp',
  'venmo',
  'zelle',
  'interac',
  'pix',
  // Asia & Pacific
  'upi',
  'alipay',
  'wechat',
  'paynow',
  // Africa
  'mpesa',
] as const;

export type PaymentMethodId = (typeof PAYMENT_METHOD_IDS)[number];

export const PAYMENT_REGIONS = {
  worldwide: 'Worldwide',
  in_person: 'In person',
  europe: 'Europe',
  americas: 'Americas',
  asia_pacific: 'Asia & Pacific',
  africa: 'Africa',
} as const;
export type PaymentRegion = keyof typeof PAYMENT_REGIONS;

/** What the owner types, which decides how it is cleaned and checked. */
export type HandleKind =
  | 'phone'
  | 'username'
  | 'email'
  | 'contact' // email or phone — Zelle, Interac
  | 'iban'
  | 'vpa' // UPI id, name@bank
  | 'key' // PIX key: phone, email, CPF/CNPJ or a random key
  | 'id' // a service's own id: WeChat ID, Alipay account, PayNow
  | 'address' // a coin's address, checked by its own checksum (coin-address.ts)
  | 'place' // where and when to meet, in the owner's words
  | 'link';

/** A fact about you the payer's app shows them. */
export type RevealedFact = 'name' | 'phone' | 'email' | 'bank_account' | 'handle_only' | 'place';

/** Who holds the money the moment it lands. */
export type Custody = 'self' | 'provider';

/** Who may see the handle: everyone with the link, or only someone who asked. */
export const PAYMENT_VISIBILITIES = ['public', 'on_request'] as const;
export type PaymentVisibility = (typeof PAYMENT_VISIBILITIES)[number];

/** An amount the payer chose, in the currency they chose it in. */
export interface PayAmount {
  value: number;
  currency: string;
}

/**
 * Whose bank account it is, as the bank has it. With it a banking app can scan a
 * transfer instead of having it typed; a Swiss one needs the address as well.
 */
export interface AccountHolder {
  name: string;
  /** Street and number, in one line. */
  street?: string;
  postalCode?: string;
  town?: string;
}
/** The banks' own limits, one per field. */
export const ACCOUNT_HOLDER_MAX = { name: 70, street: 87, postalCode: 16, town: 35 } as const;

export interface PaymentMethodKind {
  id: PaymentMethodId;
  name: string;
  /** What it is, in one plain line — the catalogue's first sentence (means-of-exchange.ts). */
  about: string;
  /** Who runs it: the company, bank or public body a payer is trusting. */
  runBy: string;
  /** Its own site, where a person starts using it. */
  site?: string;
  region: PaymentRegion;
  handleKind: HandleKind;
  /** What the owner types in — the service's own words, never ours. */
  handleLabel: string;
  handlePlaceholder: string;
  /** Where to find it, in one line, when the label alone does not say. */
  handleHint?: string;
  /** Prefixes people paste along with the handle; stripped before saving. */
  stripPrefixes: readonly string[];
  /** ISO codes this service moves, or 'any' when it depends on the account. */
  currencies: readonly string[] | 'any';
  reveals: readonly RevealedFact[];
  custody: Custody;
  /** IANA time zones where this is what people have: it is opened first for a payer there. */
  homeZones?: readonly string[];
  /** Paid by weight: the page shows how much gold the amount is. */
  byWeight?: boolean;
  /** How finely an amount in this coin is asked for; rounded up. Eight decimals when not said. */
  decimals?: number;
  /** What a payer must know before sending, or the money is lost. */
  warning?: string;
  /**
   * The link a tap opens, when the service has one. Receives the amount only
   * when it is in a currency the service takes — a Cash App link with CHF in
   * it would be a number the payer did not choose — and the recipient's name
   * for the schemes that require one (UPI).
   */
  payUrl?: (handle: string, amount?: PayAmount, payee?: string) => string;
}

const money = (amount: PayAmount) => amount.value.toFixed(2);
/** A coin amount as wallets read it: up to eight decimals, no trailing zeros. */
export const coinAmount = (value: number) => value.toFixed(8).replace(/\.?0+$/, '');
/** Circle's USDC on Base: the token's contract, and the network's number (developers.circle.com). */
const USDC_ON_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913@8453';
const US_ZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
] as const;
const WEB = ['https://', 'http://', 'www.'] as const;

export const PAYMENT_METHODS: Record<PaymentMethodId, PaymentMethodKind> = {
  paypal: {
    id: 'paypal',
    name: 'PayPal',
    about: 'Send and receive by email or a PayPal.me link, in most countries.',
    runBy: 'PayPal Holdings, Inc.',
    site: 'https://www.paypal.com',
    region: 'worldwide',
    handleKind: 'username',
    handleLabel: 'PayPal.me name',
    handlePlaceholder: 'lena',
    stripPrefixes: [...WEB, 'paypal.me/', '@'],
    currencies: 'any',
    reveals: ['name'],
    custody: 'provider',
    payUrl: (handle, amount) =>
      amount
        ? `https://paypal.me/${handle}/${money(amount)}${amount.currency}`
        : `https://paypal.me/${handle}`,
  },
  revolut: {
    id: 'revolut',
    name: 'Revolut',
    about: 'An app account that pays other Revolut users instantly, and banks in many currencies.',
    runBy: 'Revolut Ltd',
    site: 'https://www.revolut.com',
    region: 'worldwide',
    handleKind: 'username',
    handleLabel: 'Revolut.me name',
    handlePlaceholder: 'lena',
    stripPrefixes: [...WEB, 'revolut.me/', '@'],
    currencies: 'any',
    reveals: ['name'],
    custody: 'provider',
    payUrl: handle => `https://revolut.me/${handle}`,
  },
  wise: {
    id: 'wise',
    name: 'Wise',
    about:
      'An account for moving money between countries and currencies, with the fee shown before you send.',
    runBy: 'Wise plc',
    site: 'https://wise.com',
    region: 'worldwide',
    handleKind: 'username',
    handleLabel: 'Wise pay link name',
    handlePlaceholder: 'lena123',
    stripPrefixes: [...WEB, 'wise.com/pay/me/', 'wise.com/pay/', '@'],
    currencies: 'any',
    reveals: ['name'],
    custody: 'provider',
    payUrl: handle => `https://wise.com/pay/me/${handle}`,
  },
  bank: {
    id: 'bank',
    name: 'Bank transfer',
    about: 'A transfer from one bank account to another, to an IBAN. Slow but known everywhere.',
    runBy: 'Your bank',
    region: 'worldwide',
    handleKind: 'iban',
    handleLabel: 'IBAN',
    handlePlaceholder: 'CH93 0076 2011 6238 5295 7',
    stripPrefixes: [],
    currencies: 'any',
    reveals: ['name', 'bank_account'],
    custody: 'provider',
  },
  zcash: {
    id: 'zcash',
    name: 'Zcash',
    about: 'A digital coin like Bitcoin, built so a payment can hide who paid whom and how much.',
    runBy:
      'Nobody alone: an open network; its software is developed by independent groups such as the Zcash Foundation',
    site: 'https://z.cash',
    region: 'worldwide',
    handleKind: 'address',
    handleLabel: 'Zcash address',
    handlePlaceholder: 'u1…',
    handleHint:
      'In your Zcash wallet, tap Receive and copy the address. One that starts with u keeps your payments private. One that starts with t shows them to everyone.',
    stripPrefixes: ['zcash:'],
    currencies: ['ZEC'],
    reveals: ['handle_only'],
    custody: 'self',
    // ZIP 321: the amount in ZEC, at most eight decimals.
    payUrl: (handle, amount) =>
      `zcash:${handle}${amount ? `?amount=${coinAmount(amount.value)}` : ''}`,
  },
  monero: {
    id: 'monero',
    name: 'Monero',
    about: 'A digital coin where every payment hides who paid whom and how much.',
    runBy: 'Nobody alone: an open network, developed by volunteers',
    site: 'https://www.getmonero.org',
    region: 'worldwide',
    handleKind: 'address',
    handleLabel: 'Monero address',
    handlePlaceholder: '4…',
    handleHint: 'In your Monero wallet, tap Receive and copy the address. It starts with 4 or 8.',
    stripPrefixes: ['monero:'],
    currencies: ['XMR'],
    reveals: ['handle_only'],
    custody: 'self',
    payUrl: (handle, amount) =>
      `monero:${handle}${amount ? `?tx_amount=${coinAmount(amount.value)}` : ''}`,
  },
  usdc: {
    id: 'usdc',
    name: 'USDC dollars',
    about: 'A dollar as a digital coin: worth one dollar today and tomorrow, sent like any coin.',
    runBy: 'Circle, a US company that keeps the dollars behind it and can freeze a coin',
    site: 'https://www.circle.com/usdc',
    region: 'worldwide',
    handleKind: 'address',
    handleLabel: 'USDC address on Base',
    handlePlaceholder: '0x…',
    handleHint:
      'In your wallet, choose USDC on the network called Base, tap Receive and copy the address.',
    stripPrefixes: ['ethereum:'],
    currencies: ['USDC'],
    reveals: ['handle_only'],
    custody: 'self',
    decimals: 2,
    warning: 'Send USDC on the Base network only. Sent on another network, it can be lost.',
    // EIP-681: a transfer of the USDC token on Base, in its smallest unit (six decimals).
    payUrl: (handle, amount) =>
      `ethereum:${USDC_ON_BASE}/transfer?address=${handle}${amount ? `&uint256=${Math.round(amount.value * 1e6)}` : ''}`,
  },
  other: {
    id: 'other',
    name: 'Something else',
    about: 'Any other app or link you use to be paid.',
    runBy: 'Whoever runs it',
    region: 'worldwide',
    handleKind: 'link',
    handleLabel: 'Link or handle',
    handlePlaceholder: 'https://… or a username',
    stripPrefixes: [],
    currencies: 'any',
    reveals: ['name'],
    custody: 'provider',
    // A pasted link opens; anything else is copied.
    payUrl: handle => (/^https?:\/\//i.test(handle) ? handle : ''),
  },
  cash: {
    id: 'cash',
    name: 'Cash',
    about: 'Notes and coins, handed over when you meet. No app and no fee.',
    runBy: 'The central bank that prints it',
    region: 'in_person',
    handleKind: 'place',
    handleLabel: 'Where and when',
    handlePlaceholder: 'At the shop, Tuesday to Saturday',
    handleHint: 'Whoever pays you reads this. Leave out your home address if your page is public.',
    stripPrefixes: [],
    currencies: 'any',
    reveals: ['place'],
    custody: 'self',
  },
  gold: {
    id: 'gold',
    name: 'Gold',
    about: 'A coin or a bar, handed over when you meet. Paid by weight, at the price of the day.',
    runBy: 'Nobody: it is a metal, and nobody can print more of it',
    region: 'in_person',
    handleKind: 'place',
    handleLabel: 'Where, when and which gold',
    handlePlaceholder: 'At the shop. Coins or bars from a known mint',
    handleHint:
      'Say which coins or bars you take. Whoever pays you sees the weight for the amount.',
    stripPrefixes: [],
    currencies: ['Gold'],
    reveals: ['place'],
    custody: 'self',
    byWeight: true,
  },

  twint: {
    id: 'twint',
    name: 'Twint',
    about: 'Swiss phone payments in francs, from one bank account to another.',
    runBy: 'TWINT AG, owned by the largest Swiss banks',
    site: 'https://www.twint.ch',
    region: 'europe',
    handleKind: 'phone',
    handleLabel: 'Phone number',
    handlePlaceholder: '+41 79 123 45 67',
    stripPrefixes: [],
    currencies: ['CHF'],
    reveals: ['name', 'phone'],
    custody: 'provider',
    homeZones: ['Europe/Zurich', 'Europe/Vaduz'],
  },
  bizum: {
    id: 'bizum',
    name: 'Bizum',
    about: 'Spanish phone payments in euros, straight between bank accounts.',
    runBy: 'Bizum, a company of the Spanish banks',
    site: 'https://bizum.es',
    region: 'europe',
    handleKind: 'phone',
    handleLabel: 'Phone number',
    handlePlaceholder: '+34 612 34 56 78',
    stripPrefixes: [],
    currencies: ['EUR'],
    reveals: ['name', 'phone'],
    custody: 'provider',
    homeZones: ['Europe/Madrid', 'Atlantic/Canary'],
  },
  wero: {
    id: 'wero',
    name: 'Wero',
    about: 'Phone-number payments in euros between banks in several European countries.',
    runBy: 'European Payments Initiative (EPI), owned by European banks',
    site: 'https://wero-wallet.eu',
    region: 'europe',
    handleKind: 'phone',
    handleLabel: 'Phone number',
    handlePlaceholder: '+33 6 12 34 56 78',
    stripPrefixes: [],
    currencies: ['EUR'],
    reveals: ['name', 'phone'],
    custody: 'provider',
    homeZones: ['Europe/Berlin', 'Europe/Paris', 'Europe/Brussels'],
  },
  tikkie: {
    id: 'tikkie',
    name: 'Tikkie',
    about: 'A Dutch payment link: you send it, they pay it from their bank app.',
    runBy: 'ABN AMRO',
    site: 'https://www.tikkie.me',
    region: 'europe',
    handleKind: 'link',
    handleLabel: 'Tikkie link',
    handlePlaceholder: 'https://tikkie.me/pay/…',
    stripPrefixes: [],
    currencies: ['EUR'],
    reveals: ['name'],
    custody: 'provider',
    homeZones: ['Europe/Amsterdam'],
    payUrl: handle => (/^https?:\/\//i.test(handle) ? handle : ''),
  },
  swish: {
    id: 'swish',
    name: 'Swish',
    about: 'Swedish phone payments in kronor, between bank accounts.',
    runBy: 'Getswish AB, owned by Swedish banks',
    site: 'https://www.swish.nu',
    region: 'europe',
    handleKind: 'phone',
    handleLabel: 'Phone number',
    handlePlaceholder: '+46 70 123 45 67',
    stripPrefixes: [],
    currencies: ['SEK'],
    reveals: ['name', 'phone'],
    custody: 'provider',
    homeZones: ['Europe/Stockholm'],
  },
  mobilepay: {
    id: 'mobilepay',
    name: 'MobilePay',
    about: 'Phone payments in Denmark, Finland and Norway.',
    runBy: 'Vipps MobilePay AS',
    site: 'https://www.mobilepay.dk',
    region: 'europe',
    handleKind: 'phone',
    handleLabel: 'Phone number',
    handlePlaceholder: '+45 12 34 56 78',
    stripPrefixes: [],
    currencies: ['DKK', 'NOK', 'EUR'],
    reveals: ['name', 'phone'],
    custody: 'provider',
    homeZones: ['Europe/Copenhagen', 'Europe/Helsinki'],
  },

  cashapp: {
    id: 'cashapp',
    name: 'Cash App',
    about: 'A US and UK money app: pay anyone by their $Cashtag.',
    runBy: 'Block, Inc.',
    site: 'https://cash.app',
    region: 'americas',
    handleKind: 'username',
    handleLabel: '$Cashtag',
    handlePlaceholder: '$lena',
    stripPrefixes: [...WEB, 'cash.app/', '$'],
    currencies: ['USD', 'GBP'],
    reveals: ['name'],
    custody: 'provider',
    homeZones: US_ZONES,
    payUrl: (handle, amount) =>
      amount ? `https://cash.app/$${handle}/${money(amount)}` : `https://cash.app/$${handle}`,
  },
  venmo: {
    id: 'venmo',
    name: 'Venmo',
    about: 'A US money app for paying friends by username.',
    runBy: 'PayPal, Inc.',
    site: 'https://venmo.com',
    region: 'americas',
    handleKind: 'username',
    handleLabel: 'Venmo username',
    handlePlaceholder: '@lena',
    stripPrefixes: [...WEB, 'venmo.com/u/', 'venmo.com/', '@'],
    currencies: ['USD'],
    reveals: ['name'],
    custody: 'provider',
    homeZones: US_ZONES,
    payUrl: (handle, amount) =>
      amount
        ? `https://venmo.com/${handle}?txn=pay&amount=${money(amount)}`
        : `https://venmo.com/${handle}`,
  },
  zelle: {
    id: 'zelle',
    name: 'Zelle',
    about: 'US bank-to-bank payments by email or phone number, inside most US banking apps.',
    runBy: 'Early Warning Services, LLC, owned by US banks',
    site: 'https://www.zellepay.com',
    region: 'americas',
    handleKind: 'contact',
    handleLabel: 'Email or phone number',
    handlePlaceholder: 'lena@example.com',
    stripPrefixes: [],
    currencies: ['USD'],
    reveals: ['name', 'email'],
    custody: 'provider',
    homeZones: US_ZONES,
  },
  interac: {
    id: 'interac',
    name: 'Interac e-Transfer',
    about: 'Canadian bank transfers by email or phone number.',
    runBy: 'Interac Corp.',
    site: 'https://www.interac.ca',
    region: 'americas',
    handleKind: 'contact',
    handleLabel: 'Email or phone number',
    handlePlaceholder: 'lena@example.com',
    stripPrefixes: [],
    currencies: ['CAD'],
    reveals: ['name', 'email'],
    custody: 'provider',
    homeZones: ['America/Toronto', 'America/Vancouver', 'America/Edmonton', 'America/Halifax'],
  },
  pix: {
    id: 'pix',
    name: 'Pix',
    about: "Brazil's instant payments in reais, run by the central bank, by a Pix key.",
    runBy: 'Banco Central do Brasil',
    site: 'https://www.bcb.gov.br/estabilidadefinanceira/pix',
    region: 'americas',
    handleKind: 'key',
    handleLabel: 'Pix key',
    handlePlaceholder: 'Phone, email, CPF or random key',
    stripPrefixes: [],
    currencies: ['BRL'],
    reveals: ['name'],
    custody: 'provider',
    homeZones: ['America/Sao_Paulo', 'America/Bahia', 'America/Fortaleza', 'America/Manaus'],
  },

  upi: {
    id: 'upi',
    name: 'UPI',
    about: "India's instant bank payments in rupees, to a UPI ID like name@bank.",
    runBy: 'NPCI (National Payments Corporation of India)',
    site: 'https://www.npci.org.in',
    region: 'asia_pacific',
    handleKind: 'vpa',
    handleLabel: 'UPI ID',
    handlePlaceholder: 'lena@upi',
    stripPrefixes: ['upi://pay?pa='],
    currencies: ['INR'],
    reveals: ['name'],
    custody: 'provider',
    homeZones: ['Asia/Kolkata', 'Asia/Calcutta'],
    // `pn` (payee name) is required by most UPI apps; without it the link is refused.
    payUrl: (handle, amount, payee) =>
      `upi://pay?pa=${encodeURIComponent(handle)}&pn=${encodeURIComponent(payee ?? handle)}&cu=INR${amount ? `&am=${money(amount)}` : ''}`,
  },
  alipay: {
    id: 'alipay',
    name: 'Alipay',
    about: 'A Chinese wallet app for paying in yuan.',
    runBy: 'Ant Group',
    site: 'https://global.alipay.com',
    region: 'asia_pacific',
    handleKind: 'id',
    handleLabel: 'Alipay account',
    handlePlaceholder: 'Phone or email',
    stripPrefixes: [],
    currencies: ['CNY'],
    reveals: ['name'],
    custody: 'provider',
    homeZones: ['Asia/Shanghai'],
  },
  wechat: {
    id: 'wechat',
    name: 'WeChat Pay',
    about: 'Payments inside WeChat, in yuan.',
    runBy: 'Tencent',
    site: 'https://pay.weixin.qq.com',
    region: 'asia_pacific',
    handleKind: 'id',
    handleLabel: 'WeChat ID',
    handlePlaceholder: 'lena_wx',
    stripPrefixes: [],
    currencies: ['CNY'],
    reveals: ['name'],
    custody: 'provider',
    homeZones: ['Asia/Shanghai'],
  },
  paynow: {
    id: 'paynow',
    name: 'PayNow',
    about: "Singapore's bank payments by phone number or company number.",
    runBy: 'The Association of Banks in Singapore',
    site: 'https://www.abs.org.sg/consumer-banking/pay-now',
    region: 'asia_pacific',
    handleKind: 'id',
    handleLabel: 'Phone number or UEN',
    handlePlaceholder: '+65 9123 4567',
    stripPrefixes: [],
    currencies: ['SGD'],
    reveals: ['name', 'phone'],
    custody: 'provider',
    homeZones: ['Asia/Singapore'],
  },

  mpesa: {
    id: 'mpesa',
    name: 'M-Pesa',
    about: 'Mobile money on a phone number, used across East Africa, no bank account needed.',
    runBy: 'Safaricom and Vodacom',
    site: 'https://www.safaricom.co.ke/main-mpesa',
    region: 'africa',
    handleKind: 'phone',
    handleLabel: 'Phone number',
    handlePlaceholder: '+254 712 345 678',
    stripPrefixes: [],
    currencies: ['KES', 'TZS'],
    reveals: ['name', 'phone'],
    custody: 'provider',
    homeZones: ['Africa/Nairobi', 'Africa/Dar_es_Salaam'],
  },
};

/**
 * The native rail, in the same words as the rows above, so the Receive list
 * can say what a payer learns on every row including this one.
 */
export const BITCOIN_RAIL = {
  name: 'Bitcoin',
  reveals: ['handle_only'] as const satisfies readonly RevealedFact[],
  custody: 'self' as const satisfies Custody,
};

/** The sheet's order: one group per region, in this order. */
export const PAYMENT_REGION_ORDER: readonly PaymentRegion[] = [
  'worldwide',
  'in_person',
  'europe',
  'americas',
  'asia_pacific',
  'africa',
];

/** Rails of one region, in registry order. */
export function paymentMethodsIn(region: PaymentRegion): PaymentMethodKind[] {
  return PAYMENT_METHOD_IDS.map(id => PAYMENT_METHODS[id]).filter(kind => kind.region === region);
}

/** A Zcash address that carries every kind of receiver is 213 characters. */
export const PAYMENT_HANDLE_MAX_LENGTH = 300;
export const PAYMENT_LABEL_MAX_LENGTH = 40;
/** Enough for every service a person realistically uses, few enough to read. */
export const PAYMENT_METHODS_MAX_PER_ACCOUNT = 12;

export function isPaymentMethodId(value: string): value is PaymentMethodId {
  return (PAYMENT_METHOD_IDS as readonly string[]).includes(value);
}

export function isPaymentVisibility(value: string): value is PaymentVisibility {
  return (PAYMENT_VISIBILITIES as readonly string[]).includes(value);
}

/**
 * Where a tap on a method takes the payer, or '' when the method has no link
 * and the handle is copied instead. The amount is passed through only when the
 * service takes that currency.
 */
export function paymentMethodUrl(
  method: PaymentMethodId,
  handle: string,
  amount?: PayAmount,
  payee?: string
): string {
  const kind = PAYMENT_METHODS[method];
  if (!kind.payUrl) {
    return '';
  }
  const takesCurrency =
    amount &&
    amount.value > 0 &&
    (kind.currencies === 'any' || kind.currencies.includes(amount.currency));
  return kind.payUrl(handle, takesCurrency ? amount : undefined, payee);
}

const FACT_WORDS: Record<RevealedFact, string> = {
  name: 'your name',
  phone: 'your phone number',
  email: 'your email',
  bank_account: 'your bank account',
  handle_only: '',
  place: 'where to find you',
};

/**
 * "A payer learns your name and your phone number." — the sentence the owner
 * reads before listing a rail, and again on its row. Built from the facts so
 * it cannot drift from what the registry says.
 */
export function payerLearns(reveals: readonly RevealedFact[], handle = 'this handle'): string {
  if (reveals.includes('handle_only')) {
    return `A payer learns only ${handle}.`;
  }
  const words = reveals.map(fact => FACT_WORDS[fact]).filter(Boolean);
  const list =
    words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
  return `A payer learns ${list}.`;
}

export const PAYMENT_METHODS_COPY = {
  /** The list heading on /receive. */
  heading: 'Ways to pay you',
  bitcoinArrives: (destination: string) => `Lands in ${destination}`,
  bitcoinArrivesInApp: 'Lands in the wallet you connected',
  bitcoinNotSetUp: 'Not set up — payers see the other ways',
  add: 'Add a way to be paid',
  addTitle: 'Add a way to be paid',
  labelField: 'Label (optional)',
  labelPlaceholder: 'Business account',
  visibilityLabel: 'Who sees it',
  visibility: {
    public: { label: 'On my pay page', consequence: 'Anyone with your link sees it.' },
    on_request: {
      label: 'Only when asked',
      consequence: 'Your page shows the name only. A payer taps Ask; you answer in a message.',
    },
  },
  /** The row's own word for its visibility. */
  visibilityWord: { public: 'On your page', on_request: 'On request' },
  save: 'Save',
  saving: 'Saving…',
  remove: 'Remove',
  removed: 'Removed.',
  /** Under the list: why these rows differ from the Bitcoin one. */
  outsideNote:
    'These are paid in their own apps. OrangeCat cannot see them arrive, so you confirm each one.',
  /** Under the list on /receive: the catalogue of every way people pay. */
  catalogue: 'Every way to pay, explained',
  /** On the public pay page, above the owner's other methods. */
  /** The pay page's question, and the native way beside the others. */
  chooseHeading: 'How do you want to pay?',
  bitcoinWay: 'Bitcoin',
  bitcoinWayHint: 'From any Bitcoin or Lightning wallet',
  inThatApp: 'You pay in that app',
  askFirst: 'You ask for the details first',
  handOver: 'You hand it over when you meet',
  otherWays: (n: number) => (n === 1 ? '1 other way' : `${n} other ways`),
  phoneVisibility:
    'Your page shows the name only, never the number. A payer taps Ask and you answer in a message. Someone you send a request to sees it on that request.',
  publicHeading: (name: string) => `Other ways to pay ${name}`,
  publicOnlyHeading: (name: string) => `Pay ${name} with`,
  publicNote: (name: string) => `Paid in that app, straight to ${name}. OrangeCat never holds it.`,
  sharedOnRequest: (name: string) => `${name} shares the details when asked`,
  /** Signed out: Ask opens a conversation, which needs an account. Say so before the tap. */
  sharedOnRequestSignedOut: (name: string) =>
    `${name} shares the details when asked. Asking needs a free account.`,
  inPersonNote: (name: string) => `Straight into the hands of ${name}. OrangeCat never holds it.`,
  /** Under a gold row: what the amount weighs today. */
  goldWeight: (grams: string) => `About ${grams} g of pure gold at today's price`,
  bankScanHint: 'Scan it with your banking app. On a phone, share it into the app.',
  shareCode: 'Share the code',
  holderHeading: 'So people can scan instead of typing (optional)',
  holderName: 'Name on the account',
  holderStreet: 'Street and number',
  holderPostalCode: 'Postal code',
  holderTown: 'Town',
  holderHint: 'Swiss banks need the address in the code. Whoever sees this account sees it too.',
  open: 'Open',
  payWith: (app: string) => `Pay with ${app}`,
  scanHint: 'Scan it with your wallet, or copy the address.',
  copyAddress: 'Copy address',
  openWallet: 'Open wallet',
  copy: 'Copy',
  copied: 'Copied',
  ask: 'Ask',
  invalidHandle: (label: string) =>
    `${label}: that does not look right. Check it, or copy it again.`,
  tooMany: `You can list up to ${PAYMENT_METHODS_MAX_PER_ACCOUNT} ways to be paid.`,
} as const;

/**
 * The ways besides Bitcoin, named in a sentence: "Twint, PayPal or a bank
 * account". Read from the list above, so no page names one that is not live.
 */
export const OTHER_WAYS_IN_WORDS = `${PAYMENT_METHODS.twint.name}, ${PAYMENT_METHODS.paypal.name} or a bank account`;
