'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from '@/components/ui/Link';
import { Button } from '@/components/ui/Button';
import { API_ROUTES } from '@/config/api-routes';
import { ROUTES } from '@/config/routes';
import { useStep } from '@/hooks/useStep';
import { WordsForm } from './WordsForm';

/** On a deal: say it went wrong, or go to where that is being sorted out. */
export function DealWentWrong({
  dealId,
  problemId,
  who,
}: {
  dealId: string;
  problemId: string | null;
  who: string;
}) {
  const router = useRouter();
  const [writing, setWriting] = useState(false);
  const stay = useCallback(() => {}, []);
  const { send, busy } = useStep(stay);

  if (problemId) {
    return (
      <Link
        href={ROUTES.DASHBOARD.DEAL_PROBLEM(problemId)}
        className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-2"
      >
        See what went wrong and what happens next
      </Link>
    );
  }
  if (!writing) {
    return (
      <Button variant="ghost" className="min-h-11" onClick={() => setWriting(true)}>
        Something went wrong?
      </Button>
    );
  }
  return (
    <WordsForm
      label="What went wrong?"
      description={`${who} will read this and can answer. Say what would put it right.`}
      action={`Send to ${who}`}
      busy={busy}
      onCancel={() => setWriting(false)}
      onSend={async story => {
        const made = await send<{ id: string }>(API_ROUTES.DEALS.PROBLEM(dealId), { story });
        if (made) {
          router.push(ROUTES.DASHBOARD.DEAL_PROBLEM(made.id));
        }
      }}
    />
  );
}
