'use client';

/**
 * Your barters: every trade you proposed or were asked to agree to, each row
 * naming the other person, what each side gives, and where it stands.
 */

import { useEffect, useState } from 'react';
import { Repeat } from 'lucide-react';
import Link from '@/components/ui/Link';
import { Button } from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import { MoneyLoading } from '@/components/money/MoneyPage';
import { BarterFrame } from '@/components/barter/BarterFrame';
import { otherName, sideLine, sidesOf, statusLabel } from '@/components/barter/barter-words';
import { useRequireAuth } from '@/hooks/useAuth';
import { fetchBarters, type BarterView } from '@/services/barter/barter-client';
import { BARTER_COPY } from '@/config/barter';
import { ROUTES } from '@/config/routes';

export function BarterScreen() {
  const { user, isLoading: authLoading } = useRequireAuth();
  const [barters, setBarters] = useState<BarterView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) {
      return;
    }
    fetchBarters()
      .then(setBarters)
      .catch(e => setError(e instanceof Error ? e.message : 'Could not load your barters.'));
  }, [user?.id]);

  return (
    <BarterFrame title={BARTER_COPY.title} subtitle={BARTER_COPY.subtitle}>
      <Button variant="primary" className="w-full" href={ROUTES.BARTER_NEW}>
        {BARTER_COPY.newCta}
      </Button>
      <div className="mt-6">
        {error ? (
          <p className="text-sm text-status-negative">{error}</p>
        ) : authLoading || barters === null ? (
          <MoneyLoading />
        ) : barters.length === 0 ? (
          <EmptyState
            icon={Repeat}
            title={BARTER_COPY.empty.title}
            description={BARTER_COPY.empty.body}
          />
        ) : (
          <ul className="divide-y divide-subtle overflow-hidden rounded-lg border border-subtle bg-surface-base">
            {barters.map(barter => {
              const { mine, theirs } = sidesOf(barter);
              const total = barter.deliveries.length;
              return (
                <li key={barter.id}>
                  <Link
                    href={ROUTES.BARTER_DETAIL(barter.id)}
                    className="block min-h-14 px-4 py-3 hover:bg-surface-raised"
                  >
                    <span className="block font-medium text-fg-primary">{barter.terms.title}</span>
                    <span className="mt-0.5 block text-sm text-fg-secondary">
                      {otherName(barter)} · {statusLabel(barter)}
                      {total > 0 && ` · ${BARTER_COPY.progress(barter.confirmed, total)}`}
                    </span>
                    <span className="mt-1 block truncate text-sm text-fg-tertiary">
                      {sideLine(mine)} ⇄ {sideLine(theirs)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </BarterFrame>
  );
}
