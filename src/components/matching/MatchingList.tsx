'use client';

import Link from '@/components/ui/Link';
import { ROUTES } from '@/config/routes';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { formatCurrency } from '@/services/currency/formatting';

interface Listed {
  id: string;
  amount: number;
  currency: string;
  closesAt: string;
}

export function MatchingList({ pots }: { pots: Listed[] }) {
  const { formatDate } = useDisplayDate();
  if (pots.length === 0) {
    return null;
  }
  return (
    <ul className="divide-y divide-subtle overflow-hidden rounded-lg border border-subtle bg-surface-base">
      {pots.map(p => (
        <li key={p.id}>
          <Link
            href={ROUTES.MATCHING_POT(p.id)}
            className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 text-sm"
          >
            <span className="font-medium text-fg-primary">
              {formatCurrency(p.amount, p.currency)}
            </span>
            <span className="text-fg-secondary">until {formatDate(p.closesAt)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
