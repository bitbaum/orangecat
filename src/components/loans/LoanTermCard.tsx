import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';

/** When a loan began, when it is due, and the lender's reference. Nothing when none is known. */
export function LoanTermCard({
  originated,
  matures,
  loanNumber,
}: {
  originated: string | null;
  matures: string | null;
  loanNumber: string | null;
}) {
  if (!originated && !matures && !loanNumber) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Loan Term</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {originated && (
          <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span className="text-fg-secondary">Originated</span>
            <span className="font-medium sm:text-right">{originated}</span>
          </div>
        )}
        {matures && (
          <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span className="text-fg-secondary">Matures</span>
            <span className="font-medium sm:text-right">{matures}</span>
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
  );
}
