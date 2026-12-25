'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { LOAN_MONEY_COPY } from '@/config/loans';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import loansService from '@/services/loans';
import type { LoanOffer } from '@/types/loans';
import { logger } from '@/utils/logger';
import { IncomingLoanOfferCard } from './IncomingLoanOfferCard';
import { formatLoanAmount } from './useLoanList';

interface IncomingLoanOffersListProps {
  offers: LoanOffer[];
  onOfferUpdated?: () => void;
}

export function IncomingLoanOffersList({ offers, onOfferUpdated }: IncomingLoanOffersListProps) {
  const [accepting, setAccepting] = useState<LoanOffer | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const answer = async (offer: LoanOffer, accept: boolean) => {
    setSubmitting(true);
    try {
      const result = await loansService.respondToOffer(offer.id, accept);
      if (!result.success) {
        toast.error(apiErrorMessage(result, LOAN_MONEY_COPY.answerFailed));
        return;
      }
      toast.success(accept ? LOAN_MONEY_COPY.asked : LOAN_MONEY_COPY.rejected);
      onOfferUpdated?.();
    } catch (error) {
      logger.error('Failed to answer loan offer', error, 'IncomingLoanOffers');
      toast.error(LOAN_MONEY_COPY.answerFailed);
    } finally {
      setSubmitting(false);
      setAccepting(null);
    }
  };

  if (offers.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      <h3 className="mb-0 text-lg font-semibold text-fg-primary">{LOAN_MONEY_COPY.incoming}</h3>
      {offers.map(offer => (
        <IncomingLoanOfferCard
          key={offer.id}
          offer={offer}
          submitting={submitting}
          onReject={o => void answer(o, false)}
          onAccept={setAccepting}
        />
      ))}
      <ConfirmDialog
        isOpen={!!accepting}
        onClose={() => setAccepting(null)}
        onConfirm={() => (accepting ? answer(accepting, true) : undefined)}
        title={LOAN_MONEY_COPY.acceptTitle}
        description={LOAN_MONEY_COPY.acceptBody(
          accepting?.profiles?.display_name || accepting?.profiles?.username || 'The lender',
          formatLoanAmount(accepting?.offer_amount ?? 0, accepting?.loans?.currency || undefined)
        )}
        confirmLabel={LOAN_MONEY_COPY.accept}
        isLoading={submitting}
      />
    </div>
  );
}
