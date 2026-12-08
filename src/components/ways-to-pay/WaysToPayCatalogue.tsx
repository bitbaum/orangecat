'use client';

/**
 * Every way to pay, by family. Each family leads with its one line and its
 * "start here"; its leading entries show, the rest fold behind "N more".
 * Typing searches every entry at once (@bitbaum/searchkit, typo-tolerant), so
 * "twnt" finds Twint and "CHF" finds everything that moves francs.
 */

import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { createSearch, type SearchSpec } from '@bitbaum/searchkit';
import Link from '@/components/ui/Link';
import { Input } from '@/components/ui/Input';
import { ExchangeRow } from '@/components/ways-to-pay/ExchangeRow';
import { useExchangeReach } from '@/components/ways-to-pay/useExchangeReach';
import {
  EXCHANGE_ENTRIES,
  EXCHANGE_FAMILIES,
  WAYS_TO_PAY_COPY,
  type ExchangeEntry,
  type ExchangeFamily,
} from '@/config/means-of-exchange';

const SPEC: SearchSpec<ExchangeEntry> = {
  fields: [
    { name: 'name', get: e => e.name },
    { name: 'oneLiner', get: e => e.oneLiner },
    { name: 'keywords', get: e => e.keywords },
  ],
};

export function WaysToPayCatalogue() {
  const [query, setQuery] = useState('');
  const { yours } = useExchangeReach();
  const searcher = useMemo(() => createSearch(EXCHANGE_ENTRIES, SPEC), []);
  const hits = query.trim()
    ? new Set(searcher.search(query, { limit: 50 }).map(hit => hit.item.id))
    : null;

  return (
    <div className="space-y-10">
      <Input
        type="search"
        aria-label={WAYS_TO_PAY_COPY.search}
        placeholder={WAYS_TO_PAY_COPY.search}
        value={query}
        onChange={e => setQuery(e.target.value)}
        className="min-h-11"
      />
      {hits?.size === 0 && <p className="text-sm text-fg-secondary">{WAYS_TO_PAY_COPY.none}</p>}
      {EXCHANGE_FAMILIES.map(family => (
        <FamilySection key={family.id} family={family} only={hits} yours={yours} />
      ))}
    </div>
  );
}

function FamilySection({
  family,
  only,
  yours,
}: {
  family: ExchangeFamily;
  only: ReadonlySet<string> | null;
  yours: ReadonlySet<string>;
}) {
  const [open, setOpen] = useState(false);
  const matching = only ? family.entries.filter(e => only.has(e.id)) : family.entries;
  if (only && matching.length === 0) {
    return null;
  }
  // Searching shows every match; otherwise yours and the leads first, the rest folded.
  const ordered = [
    ...matching.filter(e => yours.has(e.id)),
    ...matching.filter(e => !yours.has(e.id)),
  ];
  const shown = only || open ? ordered : ordered.filter(e => e.lead || yours.has(e.id));
  const folded = ordered.length - shown.length;

  return (
    <section id={`pay-${family.id}`} aria-labelledby={`pay-${family.id}-title`}>
      <h2 id={`pay-${family.id}-title`} className="mb-0 font-heading text-xl text-fg-primary">
        {family.title}
      </h2>
      <p className="mb-0 mt-1 text-sm text-fg-secondary">{family.oneLiner}</p>
      <Link
        href={family.startHere.href}
        className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-fg-primary underline-offset-4 hover:underline"
      >
        {family.startHere.label}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
      <ul className="mt-3 divide-y divide-subtle overflow-hidden rounded-lg border border-subtle bg-surface-base">
        {shown.map(entry => (
          <ExchangeRow key={entry.id} entry={entry} yours={yours.has(entry.id)} />
        ))}
      </ul>
      {!only && (folded > 0 || open) && (
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          className="mt-2 flex min-h-11 w-full items-center justify-center text-sm text-fg-secondary hover:text-fg-primary"
        >
          {open ? WAYS_TO_PAY_COPY.less : WAYS_TO_PAY_COPY.more(folded)}
        </button>
      )}
    </section>
  );
}
