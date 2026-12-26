'use client';

import Link from '@/components/ui/Link';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import type { MatchingView } from '@/config/matching';
import { ROUTES } from '@/config/routes';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { formatCurrency } from '@/services/currency/formatting';

const PAID_WORDS = { no: 'Not paid yet', reported: 'Says paid', yes: 'Paid' } as const;

export function MatchingPot({ view }: { view: MatchingView }) {
  const { formatDate } = useDisplayDate();
  const money = (n: number) => formatCurrency(n, view.currency);
  const settled = view.state === 'settled';
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{money(view.amount)} on top</CardTitle>
        <p className="mb-0 text-sm text-fg-secondary">
          {view.state === 'open'
            ? `Give to one of these projects until ${formatDate(view.closesAt)}. The more people give to it, the larger its part.`
            : view.state === 'counting'
              ? `It ended on ${formatDate(view.closesAt)}. The last payments are being confirmed.`
              : `It ended on ${formatDate(view.closesAt)}. This is how it is divided.`}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="divide-y divide-subtle">
          {view.projects.map(p => (
            <li
              key={p.projectId}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0">
                <Link
                  href={ROUTES.PROJECTS.VIEW(p.projectId)}
                  className="inline-flex min-h-11 items-center break-words font-medium underline underline-offset-2"
                >
                  {p.title}
                </Link>
                <p className="mb-0 text-sm text-fg-secondary">
                  {p.people} {p.people === 1 ? 'person' : 'people'} gave
                  {settled && p.share > 0 && ` · ${PAID_WORDS[p.paid]}`}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-medium text-fg-primary">{money(p.share)}</span>
                {settled && view.mine && p.share > 0 && p.paid === 'no' && (
                  <Button className="min-h-11" href={`${ROUTES.PROJECTS.VIEW(p.projectId)}#pay`}>
                    Pay
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <p className="text-sm text-fg-tertiary">
          Counted: payments the project confirmed, from people whose account is older than this
          offer. Not counted: the project’s owner, and {view.mine ? 'you' : view.sponsor.name}. We
          do not hold the money.
        </p>
      </CardContent>
    </Card>
  );
}
