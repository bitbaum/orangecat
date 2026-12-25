import { Percent, TrendingUp, TrendingDown, User, MessageSquare } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { formatRelativeTime } from '@/utils/dates';
import { ViewerAmount } from '@/components/ui/ViewerAmount';
import { PLATFORM_DEFAULT_CURRENCY } from '@/config/currencies';
import PublicEntityCTA from '@/components/public/PublicEntityCTA';
import { RepayLoan } from '@/components/loans/RepayLoan';
import { ROUTES } from '@/config/routes';
import { PUBLIC_VISIBILITY } from '@/config/public-visibility';
import type { EntityDetailConfig, EntityData } from '@/components/public/PublicEntityDetailPage';
import { calculateProgress } from '@/lib/loans/progress';
import { LOAN_TYPES, LOAN_CATEGORIES } from '@/config/loans';
import { formatLoanDate } from '@/lib/loans/format-date';

const labelFor = (
  options: ReadonlyArray<{ value: string; label: string }>,
  value: unknown
): string | null => options.find(o => o.value === value)?.label ?? null;

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/**
 * A loan's visitor action is a message to the lister. Signed out, sign-in comes
 * first and leads straight into that message. It used to be a sign-in link for
 * everyone, and sign-in sends a signed-in visitor back to this same page.
 */
const contactListerHref = (isSignedIn: boolean, contactHref: string): string =>
  isSignedIn ? contactHref : `${ROUTES.AUTH}?mode=login&from=${encodeURIComponent(contactHref)}`;

/**
 * Loan detail config (SSOT) — shared by the public route (/loans/[id]) and the
 * owner dashboard route (/dashboard/loans/[id]).
 */
export const loanDetailConfig: EntityDetailConfig = {
  entityType: 'loan',
  ownerLabel: 'Listed By',
  visibilityFilter: PUBLIC_VISIBILITY.loan,
  getViewRoute: id => ROUTES.LOANS.VIEW(id),
  showPaymentSection: false,
  mobileStickyCTA: (_entity, isSignedIn, contactHref) =>
    contactHref
      ? { label: 'Contact lister', href: contactListerHref(isSignedIn, contactHref) }
      : null,
  getJsonLdExtra: (entity: EntityData) => ({
    amount: {
      '@type': 'MonetaryAmount',
      value: entity.original_amount,
      currency: entity.currency || PLATFORM_DEFAULT_CURRENCY,
    },
    ...(entity.interest_rate !== null &&
      entity.interest_rate !== undefined && { annualPercentageRate: entity.interest_rate }),
  }),
  renderHeaderExtra: (entity: EntityData) => (
    <span className="text-fg-secondary text-sm">
      Listed {formatRelativeTime(entity.created_at)}
    </span>
  ),
  renderDetails: (entity: EntityData, _payable, isOwner) => {
    const progress = calculateProgress(entity.original_amount, entity.remaining_balance);
    // `current_lender` is what the create form writes; `lender_name` is what a
    // lender-created obligation writes (src/domain/loans/obligation.ts). Both are
    // real columns, so the page has to read both or it silently drops one path.
    const currentLender = entity.current_lender || entity.lender_name || null;
    const currentRate = entity.current_interest_rate;
    const desiredRate = entity.desired_rate;
    // Show the refinance terms whenever they exist, not only when loan_type says
    // so — a listing with the numbers filled in must never render as if empty.
    const showRefinance =
      entity.loan_type === 'existing_refinance' || isNumber(currentRate) || isNumber(desiredRate);
    const originationDate = formatLoanDate(entity.origination_date);
    const maturityDate = formatLoanDate(entity.maturity_date);
    const loanNumber =
      typeof entity.loan_number === 'string' && entity.loan_number.trim()
        ? entity.loan_number.trim()
        : null;
    const rateReduction =
      isNumber(currentRate) && isNumber(desiredRate) && currentRate > desiredRate
        ? currentRate - desiredRate
        : null;
    const currency = (entity.currency as string | null) ?? PLATFORM_DEFAULT_CURRENCY;
    // A new request is asked, not owed: "Remaining balance … Original" read
    // like a refinance on a loan nobody had taken yet (create#14).
    const isNewRequest = !showRefinance;
    const owed = Number(entity.remaining_balance);
    return (
      <>
        {isOwner && entity.lender_id && owed > 0 && (
          <RepayLoan
            loanId={String(entity.id)}
            remaining={owed}
            currency={currency}
            lender={currentLender ?? 'the lender'}
          />
        )}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Financial Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-sm text-fg-secondary">
                  {isNewRequest ? 'Asking for' : 'Remaining balance'}
                </span>
                <ViewerAmount
                  amount={isNewRequest ? entity.original_amount : entity.remaining_balance}
                  currency={currency}
                  detail
                  className="break-words text-xl font-bold text-fg-primary sm:text-right"
                />
              </div>
              <Progress
                value={progress}
                aria-label={isNewRequest ? 'Funding progress' : 'Paid back'}
                className="h-2"
              />
              <div className="flex flex-col gap-1 text-xs text-fg-secondary sm:flex-row sm:justify-between">
                <span>
                  {progress.toFixed(1)}% {isNewRequest ? 'funded' : 'paid back'}
                </span>
                {!isNewRequest && (
                  <span className="break-words sm:text-right">
                    Original: <ViewerAmount amount={entity.original_amount} currency={currency} />
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {entity.interest_rate !== null && entity.interest_rate !== undefined && (
                <div className="p-4 bg-surface-raised rounded-lg">
                  <div className="flex items-center gap-2 text-fg-secondary text-sm mb-1">
                    <Percent className="w-4 h-4" />
                    Interest Rate
                  </div>
                  <div className="break-words text-lg font-semibold">
                    {entity.interest_rate}% APR
                  </div>
                </div>
              )}
              {entity.monthly_payment && (
                <div className="p-4 bg-surface-raised rounded-lg">
                  <div className="flex items-center gap-2 text-fg-secondary text-sm mb-1">
                    <TrendingUp className="w-4 h-4" />
                    Monthly Payment
                  </div>
                  <div className="break-words text-lg font-semibold">
                    <ViewerAmount amount={entity.monthly_payment} currency={currency} />
                  </div>
                </div>
              )}
            </div>

            {currentLender && (
              <div className="flex items-start gap-2 border-t pt-4 text-sm text-fg-secondary dark:border-default">
                <User className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <span className="min-w-0 break-words">Current Lender: {currentLender}</span>
              </div>
            )}
          </CardContent>
        </Card>

        {showRefinance && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Refinancing</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg bg-surface-raised p-4">
                  <div className="mb-1 flex items-center gap-2 text-sm text-fg-secondary">
                    <Percent className="h-4 w-4" />
                    Current Rate
                  </div>
                  <div className="break-words text-lg font-semibold">
                    {isNumber(currentRate) ? `${currentRate}% APR` : 'Not stated'}
                  </div>
                </div>
                <div className="rounded-lg bg-surface-raised p-4">
                  <div className="mb-1 flex items-center gap-2 text-sm text-fg-secondary">
                    <TrendingDown className="h-4 w-4" />
                    Desired Rate
                  </div>
                  <div className="break-words text-lg font-semibold">
                    {isNumber(desiredRate) ? `${desiredRate}% APR` : 'Not stated'}
                  </div>
                </div>
              </div>
              {rateReduction !== null && (
                <p className="text-sm text-fg-secondary">
                  Seeking a {rateReduction.toFixed(1)} percentage point reduction on the current
                  rate.
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {entity.preferred_terms && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Preferred Terms</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-fg-primary whitespace-pre-wrap">{entity.preferred_terms}</p>
            </CardContent>
          </Card>
        )}

        {/* When the loan starts, when it comes due, and the lender's reference
            for it — collected on existing-loan listings and rendered nowhere, so
            a listing could not answer "how long is left on this?". */}
        {(originationDate || maturityDate || loanNumber) && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Loan Term</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {originationDate && (
                <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-fg-secondary">Originated</span>
                  <span className="font-medium sm:text-right">{originationDate}</span>
                </div>
              )}
              {maturityDate && (
                <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-fg-secondary">Matures</span>
                  <span className="font-medium sm:text-right">{maturityDate}</span>
                </div>
              )}
              {loanNumber && (
                <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-fg-secondary">Loan number</span>
                  <span className="break-all font-medium sm:text-right">{loanNumber}</span>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </>
    );
  },
  renderSidebarExtra: (entity: EntityData, isOwner, isSignedIn, contactHref) => (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Quick Stats</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span className="text-fg-secondary">Loan Type</span>
            <Badge variant="secondary">
              {labelFor(LOAN_TYPES, entity.loan_type) ?? LOAN_TYPES[0].label}
            </Badge>
          </div>
          <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span className="text-fg-secondary">Category</span>
            <Badge variant="secondary" className="capitalize">
              {labelFor(LOAN_CATEGORIES, entity.loan_category_id) ??
                entity.loan_category_id ??
                'General'}
            </Badge>
          </div>
          <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span className="text-fg-secondary">Negotiable</span>
            <span className="font-medium">{entity.is_negotiable ? 'Yes' : 'No'}</span>
          </div>
          {entity.minimum_offer_amount && (
            <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
              <span className="text-fg-secondary">Min Offer</span>
              <span className="break-words font-medium sm:text-right">
                <ViewerAmount
                  amount={entity.minimum_offer_amount}
                  currency={entity.currency ?? PLATFORM_DEFAULT_CURRENCY}
                />
              </span>
            </div>
          )}
          <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span className="text-fg-secondary">Contact Method</span>
            <span className="break-words font-medium capitalize sm:text-right">
              {entity.contact_method || 'Platform'}
            </span>
          </div>
        </CardContent>
      </Card>

      {!isOwner && contactHref && (
        <PublicEntityCTA
          href={contactListerHref(isSignedIn, contactHref)}
          icon={MessageSquare}
          label="Contact Lister"
          description={
            isSignedIn
              ? 'Opens a message to the lister about this loan'
              : 'Sign in to message the lister about this loan'
          }
        />
      )}
    </>
  ),
};
