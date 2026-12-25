'use client';

/** The loans you gave that started here, and what you are still owed on each. */

import { useEffect, useState } from 'react';
import { LOAN_MONEY_COPY } from '@/config/loans';
import { getLoansGiven, type LoanGiven } from '@/services/loans/queries/given';
import { formatLoanAmount } from './useLoanList';

export function LoansGiven({ userId }: { userId: string }) {
  const [loans, setLoans] = useState<LoanGiven[]>([]);
  useEffect(() => {
    void getLoansGiven(userId).then(setLoans);
  }, [userId]);
  if (loans.length === 0) {
    return null;
  }
  return (
    <section>
      <h3 className="mb-3 text-lg font-semibold text-fg-primary">{LOAN_MONEY_COPY.given}</h3>
      <ul className="oc-surface divide-y divide-subtle">
        {loans.map(loan => (
          <li key={loan.id} className="flex items-baseline justify-between gap-3 px-4 py-4">
            <span className="min-w-0 break-words text-fg-primary">{loan.description}</span>
            <span className="shrink-0 text-right text-sm text-fg-secondary">
              {loan.remaining_balance > 0
                ? LOAN_MONEY_COPY.stillOwed(
                    formatLoanAmount(loan.remaining_balance, loan.currency ?? undefined),
                    formatLoanAmount(loan.original_amount, loan.currency ?? undefined)
                  )
                : LOAN_MONEY_COPY.paidBack}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
