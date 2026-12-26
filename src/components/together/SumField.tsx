'use client';

import { Input } from '@/components/ui/Input';
import { sanitize } from '@/components/money/amount-draft';

/** A sum in the round's own currency: CHF 50 stays CHF 50, whatever the rate does. */
export function SumField({
  label,
  currency,
  value,
  onChange,
  description,
  error,
}: {
  label: string;
  currency: string;
  value: string;
  onChange: (draft: string) => void;
  description?: string;
  error?: string;
}) {
  return (
    <Input
      label={`${label} (${currency})`}
      inputMode="decimal"
      autoComplete="off"
      value={value}
      onChange={e => onChange(sanitize(e.target.value))}
      description={description}
      error={error}
    />
  );
}
