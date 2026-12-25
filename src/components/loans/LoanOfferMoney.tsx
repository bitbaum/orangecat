/** Where the money of an accepted offer stands, for either side of it. */

import { Button } from '@/components/ui/Button';
import { STATUS } from '@/config/database-constants';
import { LOAN_MONEY_COPY } from '@/config/loans';
import { ROUTES } from '@/config/routes';
import type { LoanOffer } from '@/types/loans';

export function LoanOfferMoney({ offer, side }: { offer: LoanOffer; side: 'borrower' | 'lender' }) {
  if (offer.status !== STATUS.LOAN_OFFERS.ACCEPTED) {
    return null;
  }
  const arrived = offer.loan_payments?.some(p => p.status === STATUS.LOAN_PAYMENTS.COMPLETED);
  const copy = LOAN_MONEY_COPY[side];
  return (
    <div className="flex flex-col gap-3 border-t border-default pt-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="mb-0 text-sm text-fg-secondary">{arrived ? copy.arrived : copy.waiting}</p>
      {!arrived && (
        <Button href={ROUTES.REQUESTS} size="sm" className="w-full sm:w-auto">
          {copy.action}
        </Button>
      )}
    </div>
  );
}
