'use client';

/**
 * The payer's side of "ways to be paid": every rail the recipient listed,
 * one row each, one action each.
 *
 * A rail with a pay link opens it, with the amount filled in when that
 * service takes the payer's currency. One without a link (Twint, a bank) is a
 * handle to copy into the app. One shared on request has no handle here at
 * all — the server never sent it — and its action is Ask, which opens a
 * message to the recipient. These settle outside OrangeCat and the note under
 * the list says so; the page never claims to have seen them land.
 */

import { useState } from 'react';
import { Check, Copy, ExternalLink, MessageSquare } from 'lucide-react';
import { BankToScan } from '@/components/payment/BankToScan';
import { CoinToScan } from '@/components/payment/CoinToScan';
import { RailGlyph } from '@/components/payment/RailGlyph';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/hooks/useAuth';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import { useCurrencyConversion } from '@/hooks/useCurrencyConversion';
import { useUserCurrency } from '@/hooks/useUserCurrency';
import {
  PAYMENT_METHODS,
  PAYMENT_METHODS_COPY,
  paymentMethodUrl,
  type PayAmount,
} from '@/config/payment-methods';
import { APP_NAME } from '@/config/brand';
import { ROUTES } from '@/config/routes';
import { bankCodeCurrencies } from '@/lib/payments/bank-code';
import { formatPaymentHandle } from '@/lib/payments/payment-handle';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';

interface OtherWaysToPayProps {
  recipientName: string;
  /** Where an Ask lands: the recipient's profile id. */
  recipientId: string;
  methods: PublicPaymentMethod[];
  /** The amount the payer typed, in BTC (the canonical unit); 0 when none. */
  amountBtc: number;
  /** True when a Bitcoin way sits above this list, so the heading says "other". */
  afterBitcoin: boolean;
  /**
   * A price the listing states in a currency of its own. It goes into a pay
   * link as it stands, so a CHF 20 print is CHF 20 in the payer's app and not
   * 20 francs turned into Bitcoin and back.
   */
  price?: PayAmount;
  /** What it is for: written into a bank transfer, so the recipient can match it. */
  purpose?: string | null;
  /** The way was named right above, so the list needs no heading. */
  named?: boolean;
}

const TROY_OUNCE_GRAMS = 31.1034768;
/** Three figures: a coffee is 0.04 g and a car is 260 g. */
const gramsInWords = (grams: number) => String(Number(grams.toPrecision(3)));

const ACTION = 'shrink-0';
const isCoin = (row: PublicPaymentMethod) => PAYMENT_METHODS[row.method].handleKind === 'address';

export function OtherWaysToPay({
  recipientName,
  recipientId,
  methods,
  amountBtc,
  afterBitcoin,
  price,
  purpose,
  named = false,
}: OtherWaysToPayProps) {
  const { copied, copy } = useCopyToClipboard();
  const currency = useUserCurrency();
  const { convertFromBTC, convertToBTC } = useCurrencyConversion();
  // Which row was copied last; `copied` from the hook says whether it still shows.
  const [lastCopiedId, setLastCopiedId] = useState<string | null>(null);
  const copiedId = copied ? lastCopiedId : null;
  // Asking is a message, and a message needs an account. A signed-out payer is
  // told that on the row and sent to register, coming back to the same draft.
  const { user, hydrated } = useAuth();
  const signedOut = hydrated && !user;
  const askHref = ROUTES.MESSAGES_TO(recipientId, 'ask-payment-details');
  const askTarget = signedOut
    ? `${ROUTES.AUTH}?mode=register&from=${encodeURIComponent(askHref)}`
    : askHref;

  if (methods.length === 0) {
    return null;
  }

  // The payer thinks in their own currency; a link gets that number, not BTC.
  const amount: PayAmount | undefined =
    price ??
    (amountBtc > 0 && currency !== 'BTC'
      ? { value: convertFromBTC(amountBtc, currency), currency }
      : undefined);

  const amountIn = (code: string) =>
    convertFromBTC(price ? convertToBTC(price.value, price.currency) : amountBtc, code);
  /** The amount in a currency the account's code can carry: as asked when it can, else converted. */
  const bankAmount = (iban: string): PayAmount | null => {
    const [first, ...rest] = bankCodeCurrencies(iban);
    if (amount && [first, ...rest].includes(amount.currency)) {
      return amount;
    }
    const value = Number(amountIn(first).toFixed(2));
    return value > 0 ? { value, currency: first } : null;
  };
  const inPerson = methods.every(row => PAYMENT_METHODS[row.method].region === 'in_person');

  return (
    <section>
      {!named && (
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-caps text-fg-tertiary">
          {afterBitcoin
            ? PAYMENT_METHODS_COPY.publicHeading(recipientName)
            : PAYMENT_METHODS_COPY.publicOnlyHeading(recipientName)}
        </h2>
      )}
      <ul className="divide-y divide-subtle rounded-lg border border-subtle bg-surface-base">
        {methods.map(row => {
          const kind = PAYMENT_METHODS[row.method];
          const shown = row.handle ? formatPaymentHandle(row.method, row.handle) : null;
          const url = row.handle
            ? paymentMethodUrl(row.method, row.handle, amount, recipientName)
            : '';
          const place = kind.handleKind === 'place';
          const grams = kind.byWeight ? amountIn('XAU') * TROY_OUNCE_GRAMS : 0;
          return (
            <li key={row.id}>
              <div className="flex items-center gap-3 px-4 py-4">
                {!named && <RailGlyph kind={kind.handleKind} className="self-start" />}
                <div className="min-w-0 flex-1">
                  {!named && (
                    <p className="mb-0 font-medium text-fg-primary">
                      {kind.name}
                      {row.label && <span className="text-fg-secondary"> · {row.label}</span>}
                    </p>
                  )}
                  {shown && place ? (
                    <p className="mb-0 text-sm text-fg-secondary">{shown}</p>
                  ) : shown ? (
                    <p className="mb-0 truncate font-mono text-sm text-fg-secondary">{shown}</p>
                  ) : (
                    <p className="mb-0 text-sm text-fg-secondary">
                      {signedOut
                        ? PAYMENT_METHODS_COPY.sharedOnRequestSignedOut(recipientName)
                        : PAYMENT_METHODS_COPY.sharedOnRequest(recipientName)}
                    </p>
                  )}
                  {grams > 0 && (
                    <p className="mb-0 mt-1 text-sm text-fg-primary">
                      {PAYMENT_METHODS_COPY.goldWeight(gramsInWords(grams))}
                    </p>
                  )}
                </div>
                {!row.handle ? (
                  <Button variant="outline" size="sm" href={askTarget} className={ACTION}>
                    <MessageSquare className="h-4 w-4" aria-hidden="true" />
                    {PAYMENT_METHODS_COPY.ask}
                  </Button>
                ) : isCoin(row) || place || (named && url) ? null : url ? (
                  <Button variant="outline" size="sm" href={url} target="_blank" className={ACTION}>
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    {PAYMENT_METHODS_COPY.open}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    className={ACTION}
                    onClick={() => {
                      setLastCopiedId(row.id);
                      void copy(shown ?? '');
                    }}
                  >
                    {copiedId === row.id ? (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )}
                    {copiedId === row.id ? PAYMENT_METHODS_COPY.copied : PAYMENT_METHODS_COPY.copy}
                  </Button>
                )}
              </div>
              {named && url && !isCoin(row) && (
                <div className="px-4 pb-4">
                  <Button variant="primary" href={url} target="_blank" className="w-full min-h-11">
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    {PAYMENT_METHODS_COPY.payWith(kind.name)}
                  </Button>
                </div>
              )}
              {isCoin(row) && row.handle && (
                <CoinToScan
                  method={row.method}
                  address={row.handle}
                  coins={amountIn(kind.currencies[0])}
                />
              )}
              {row.method === 'bank' && row.handle && (
                <BankToScan
                  iban={row.handle}
                  holder={row.holder ?? null}
                  amount={bankAmount(row.handle)}
                  message={purpose?.trim() || APP_NAME}
                />
              )}
            </li>
          );
        })}
      </ul>
      <p className="mb-0 mt-2 text-center text-xs text-fg-tertiary">
        {inPerson
          ? PAYMENT_METHODS_COPY.inPersonNote(recipientName)
          : PAYMENT_METHODS_COPY.publicNote(recipientName)}
      </p>
    </section>
  );
}
