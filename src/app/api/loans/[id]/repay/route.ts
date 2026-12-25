/**
 * POST /api/loans/:id/repay — the borrower pays back part or all of a loan.
 * Answers with the page to pay on; the balance falls once the lender has it.
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiSuccess, apiInternalError } from '@/lib/api/standardResponse';
import { loanDomainFailureResponse, loanWriteRateLimit, parseLoanBody } from '@/lib/api/loanRoutes';
import { repayLoanSchema } from '@/config/loan-offers';
import { startLoanRepayment } from '@/domain/loans/money';
import { logger } from '@/utils/logger';

export const POST = withAuth(
  async (request: AuthenticatedRequest, { params }: { params: Promise<{ id: string }> }) => {
    try {
      const { user, supabase } = request;
      const { id } = await params;
      const limited = await loanWriteRateLimit(user.id);
      if (limited) {
        return limited;
      }
      const parsed = await parseLoanBody(request, repayLoanSchema);
      if (!parsed.ok) {
        return parsed.response;
      }
      const result = await startLoanRepayment(user.id, id, parsed.data.amount, supabase);
      return result.ok
        ? apiSuccess({ pay_path: result.payPath })
        : loanDomainFailureResponse(result, 'Loan repayment');
    } catch (error) {
      logger.error('Unexpected error in POST /api/loans/:id/repay', error, 'LoansAPI');
      return apiInternalError('Internal server error');
    }
  }
);
