'use client';

import { useEffect, useState } from 'react';
import Link from '@/components/ui/Link';
import { API_ROUTES } from '@/config/api-routes';
import { ROUTES } from '@/config/routes';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { formatCurrency } from '@/services/currency/formatting';

interface OnTop {
  id: string;
  sponsor: string;
  amount: number;
  currency: string;
  closesAt: string;
  share: number;
  people: number;
}

/** On a project's page, above paying: somebody adds to what you give. Nothing when nobody does. */
export function MatchingNote({ projectId }: { projectId: string }) {
  const { formatDate } = useDisplayDate();
  const [onTop, setOnTop] = useState<OnTop | null>(null);

  useEffect(() => {
    let here = true;
    const load = async () => {
      try {
        const response = await fetch(API_ROUTES.MATCHING.FOR_PROJECT(projectId));
        const body = response.ok ? await response.json() : null;
        if (here) {
          setOnTop(body?.data?.matching ?? null);
        }
      } catch {
        // An extra line must never cost the page anything.
      }
    };
    void load();
    return () => {
      here = false;
    };
  }, [projectId]);

  if (!onTop) {
    return null;
  }
  const money = (n: number) => formatCurrency(n, onTop.currency);
  return (
    <div className="space-y-1 rounded-lg border border-default bg-surface-raised p-4 text-sm">
      <p className="mb-0 font-medium text-fg-primary">
        {onTop.sponsor} adds {money(onTop.amount)} on top for a few projects
      </p>
      <p className="mb-0 text-fg-secondary">
        {onTop.share > 0
          ? `This one would get ${money(onTop.share)} of it now. `
          : 'This one gets a part once two people have given. '}
        The more people give until {formatDate(onTop.closesAt)}, the larger its part.
      </p>
      <Link
        href={ROUTES.MATCHING_POT(onTop.id)}
        className="-mb-3 inline-flex min-h-11 items-center underline underline-offset-2"
      >
        See how it is divided
      </Link>
    </div>
  );
}
