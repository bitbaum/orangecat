'use client';

/**
 * A bank transfer without typing: the code a banking app reads, with the
 * account, the name, the amount and what it is for already in it.
 *
 * On a phone the code is on the same screen as the banking app, so it cannot be
 * scanned. It is shared or saved as a picture there, which banking apps open.
 */

import { useRef } from 'react';
import { Share } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ScanCode } from '@/components/ui/ScanCode';
import { PAYMENT_METHODS_COPY, type AccountHolder, type PayAmount } from '@/config/payment-methods';
import { SWISS_CROSS } from '@/config/payment-qr';
import { bankCode } from '@/lib/payments/bank-code';
import { shareCodeAsPicture } from '@/lib/payments/share-code';

const SIZE = 232;
/** The cross is 7 of the code's 46 millimetres. */
const CROSS_SIZE = Math.round((SIZE * 7) / 46);

export function BankToScan({
  iban,
  holder,
  amount,
  message,
}: {
  iban: string;
  holder: AccountHolder | null;
  /** In a currency the account's code can carry. */
  amount: PayAmount | null;
  message: string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const code = bankCode({ iban, holder, amount, message });
  if (!code) {
    return null;
  }
  return (
    <div className="space-y-3 border-t border-subtle px-4 py-4 text-center">
      {code.amount && (
        <p className="mb-0 font-mono text-lg text-fg-primary">
          {code.amount.currency} {code.amount.value.toFixed(2)}
        </p>
      )}
      <div ref={frame} className="flex justify-center">
        <ScanCode
          value={code.data}
          size={SIZE}
          imageSettings={
            code.swiss
              ? { src: SWISS_CROSS, width: CROSS_SIZE, height: CROSS_SIZE, excavate: true }
              : undefined
          }
        />
      </div>
      <p className="mb-0 text-sm text-fg-secondary">{PAYMENT_METHODS_COPY.bankScanHint}</p>
      <Button
        type="button"
        variant="outline"
        onClick={() => void shareCodeAsPicture(frame.current?.querySelector('svg') ?? null)}
      >
        <Share className="h-4 w-4" aria-hidden="true" />
        {PAYMENT_METHODS_COPY.shareCode}
      </Button>
    </div>
  );
}
