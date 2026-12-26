'use client';

/**
 * Beside the way to pay: what this seller's past deals say, and whether people
 * the buyer knows have dealt with them. Nothing at all for a seller without a
 * deal yet; no record is not a warning.
 */

import { useEffect, useState } from 'react';
import { Handshake } from 'lucide-react';
import Link from '@/components/ui/Link';
import { API_ROUTES } from '@/config/api-routes';
import type { SellerTrust } from '@/config/reputation';
import { ROUTES } from '@/config/routes';
import { APP_LOCALE } from '@/utils/locale';

const LIST = new Intl.ListFormat(APP_LOCALE, { type: 'conjunction' });

/** The lines, as sentences. Pure, so each can be read without a page. */
export function trustLines(trust: SellerTrust): string[] {
  const { deals, customers, again, known, named } = trust;
  const yes = named.filter(p => p.again).map(p => p.name);
  const not = named.filter(p => !p.again).map(p => p.name);
  const record = `${deals} paid ${deals === 1 ? 'deal' : 'deals'} with ${customers} ${customers === 1 ? 'person' : 'people'}`;
  return [
    again.of > 0
      ? `${record}. ${again.yes} of ${again.of} would deal with them again.`
      : `${record}.`,
    known > 0 && `${known} people you know have dealt with them.`,
    yes.length > 0 && `${LIST.format(yes)}, whom you follow, would deal with them again.`,
    not.length > 0 && `${LIST.format(not)}, whom you follow, would not deal with them again.`,
  ].filter((line): line is string => !!line);
}

export function SellerRecord({ sellerUserId }: { sellerUserId: string }) {
  const [trust, setTrust] = useState<SellerTrust | null>(null);

  useEffect(() => {
    const leaving = new AbortController();
    fetch(API_ROUTES.DEALS.SELLER_TRUST(sellerUserId), { signal: leaving.signal })
      .then(res => (res.ok ? res.json() : null))
      .then(body => setTrust(body?.data?.trust ?? null))
      // Extra information: without it the page is as it was.
      .catch(() => undefined);
    return () => leaving.abort();
  }, [sellerUserId]);

  if (!trust) {
    return null;
  }
  const [record, ...known] = trustLines(trust);
  return (
    <div className="flex items-start gap-3 rounded-lg border border-default bg-surface-base p-4 text-sm">
      <Handshake className="mt-0.5 h-4 w-4 shrink-0 text-fg-secondary" aria-hidden="true" />
      <div className="space-y-1">
        {known.map(line => (
          <p key={line} className="font-medium text-fg-primary">
            {line}
          </p>
        ))}
        <p className="text-fg-secondary">
          {record}{' '}
          {trust.username && (
            <Link
              href={`${ROUTES.PROFILES.VIEW(trust.username)}#profile-track-record`}
              className="underline underline-offset-2"
            >
              See the record
            </Link>
          )}
        </p>
      </div>
    </div>
  );
}
