'use client';

/**
 * Paying with a coin from a wallet of the payer's own: what to send in that
 * coin, the code to scan, and the whole address to copy. A link alone did
 * nothing on a laptop, and the shortened address on the row cannot be paid.
 */

import { Check, Copy, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ScanCode } from '@/components/ui/ScanCode';
import {
  PAYMENT_METHODS,
  PAYMENT_METHODS_COPY,
  coinAmount,
  paymentMethodUrl,
  type PaymentMethodId,
} from '@/config/payment-methods';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';

export function CoinToScan({
  method,
  address,
  coins,
}: {
  method: PaymentMethodId;
  address: string;
  /** How much to send, in the coin; 0 when there is no amount or no rate for it. */
  coins: number;
}) {
  const { copied, copy } = useCopyToClipboard();
  const code = PAYMENT_METHODS[method].currencies[0];
  const url = paymentMethodUrl(
    method,
    address,
    coins > 0 ? { value: coins, currency: code } : undefined
  );
  return (
    <div className="space-y-3 border-t border-subtle px-4 py-4 text-center">
      {coins > 0 && (
        <p className="mb-0 font-mono text-lg text-fg-primary">
          {coinAmount(coins)} {code}
        </p>
      )}
      <div className="flex justify-center">
        <ScanCode value={url} size={208} />
      </div>
      <p className="mb-0 text-sm text-fg-secondary">{PAYMENT_METHODS_COPY.scanHint}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={() => void copy(address)}>
          {copied ? (
            <Check className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
          {copied ? PAYMENT_METHODS_COPY.copied : PAYMENT_METHODS_COPY.copyAddress}
        </Button>
        <Button variant="outline" href={url}>
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          {PAYMENT_METHODS_COPY.openWallet}
        </Button>
      </div>
    </div>
  );
}
