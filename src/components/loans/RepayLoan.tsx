'use client';

/**
 * Pay back a loan, on the loan's own page, for the person who owes it. The
 * amount is in the loan's currency; how to pay it is chosen on the next page.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import { API_ROUTES } from '@/config/api-routes';
import { LOAN_MONEY_COPY } from '@/config/loans';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import { formatLoanAmount } from './useLoanList';

export function RepayLoan({
  loanId,
  remaining,
  currency,
  lender,
}: {
  loanId: string;
  remaining: number;
  currency: string;
  lender: string;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState(String(remaining));
  const [busy, setBusy] = useState(false);
  const value = Number(amount);
  const valid = value > 0 && value <= remaining;

  const repay = async () => {
    setBusy(true);
    try {
      const res = await fetch(API_ROUTES.LOANS.REPAY(loanId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: value }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast.error(apiErrorMessage(body, LOAN_MONEY_COPY.repayFailed));
        return;
      }
      router.push(body.data.pay_path);
    } catch {
      toast.error(LOAN_MONEY_COPY.repayFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{LOAN_MONEY_COPY.repayTitle}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={e => {
            e.preventDefault();
            void repay();
          }}
        >
          <Input
            label={LOAN_MONEY_COPY.repayAmount(currency)}
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            max={remaining}
            value={amount}
            onChange={e => setAmount(e.target.value)}
            description={LOAN_MONEY_COPY.repayHint(lender, formatLoanAmount(remaining, currency))}
          />
          <Button type="submit" className="w-full" disabled={!valid} isLoading={busy}>
            {LOAN_MONEY_COPY.repay}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
