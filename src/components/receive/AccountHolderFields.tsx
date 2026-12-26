'use client';

/** Whose bank account it is, so a payer's banking app can scan the transfer. */

import { Input } from '@/components/ui/Input';
import {
  ACCOUNT_HOLDER_MAX,
  PAYMENT_METHODS_COPY,
  type AccountHolder,
} from '@/config/payment-methods';
import { bankCodeNeedsAddress } from '@/lib/payments/bank-code';

export function AccountHolderFields({
  iban,
  holder,
  onChange,
}: {
  /** As typed: which code the account gets is read from its first two letters. */
  iban: string;
  holder: AccountHolder;
  onChange: (holder: AccountHolder) => void;
}) {
  const field = (key: keyof AccountHolder, label: string, autoComplete: string) => (
    <Input
      label={label}
      value={holder[key] ?? ''}
      autoComplete={autoComplete}
      maxLength={ACCOUNT_HOLDER_MAX[key]}
      onChange={e => onChange({ ...holder, [key]: e.target.value })}
      className="min-h-11"
    />
  );
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm font-medium text-fg-primary">
        {PAYMENT_METHODS_COPY.holderHeading}
      </legend>
      {field('name', PAYMENT_METHODS_COPY.holderName, 'name')}
      {bankCodeNeedsAddress(iban.trim().toUpperCase()) && (
        <>
          {field('street', PAYMENT_METHODS_COPY.holderStreet, 'street-address')}
          <div className="grid grid-cols-3 gap-2">
            {field('postalCode', PAYMENT_METHODS_COPY.holderPostalCode, 'postal-code')}
            <div className="col-span-2">
              {field('town', PAYMENT_METHODS_COPY.holderTown, 'address-level2')}
            </div>
          </div>
          <p className="mb-0 text-sm text-fg-secondary">{PAYMENT_METHODS_COPY.holderHint}</p>
        </>
      )}
    </fieldset>
  );
}
