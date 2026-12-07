import Link from '@/components/ui/Link';
import { cn } from '@/lib/utils';
import { DiscoverChipsRow } from './DiscoverChipsRow';
import { DiscoverMoreChips } from './DiscoverMoreChips';
import { splitChipTypes } from '@/services/discover/chips';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { discoverHref } from '@/services/discover/params';
import { presentTypes, type TypeCounts } from '@/services/discover/view';
import type { PublicHitType } from '@/services/search/public-search';

export function pluralLabel(type: PublicHitType): string {
  return type === 'profile' ? 'People' : ENTITY_REGISTRY[type].namePlural;
}

/**
 * One row of kinds, each with how many there are — for the query when there
 * is one. Kinds with nothing are left out: a chip that leads to an empty
 * page is a dead end. Kinds with a single item wait behind "More"
 * (splitChipTypes). Scrolls sideways on a phone.
 */
export function DiscoverChips({
  counts,
  active,
  q,
  total,
}: {
  counts: TypeCounts;
  active: PublicHitType | null;
  q: string;
  total: number;
}) {
  if (presentTypes(counts).length === 0) {
    return null;
  }
  const { shown, more } = splitChipTypes(counts, active);
  const chip = (label: string, count: number | null, type: PublicHitType | null) => (
    <Link
      key={type ?? 'all'}
      href={discoverHref({ q, type })}
      aria-current={active === type ? 'page' : undefined}
      className={cn('oc-discover-chip', active === type && 'oc-discover-chip-active')}
      scroll={false}
    >
      {label}
      {count !== null && <span className="oc-discover-chip-count">{count}</span>}
    </Link>
  );
  return (
    <DiscoverChipsRow>
      {chip('Everything', total, null)}
      {shown.map(type => chip(pluralLabel(type), counts[type] ?? 0, type))}
      {more.length > 0 && (
        <DiscoverMoreChips>
          {more.map(type => chip(pluralLabel(type), counts[type] ?? 0, type))}
        </DiscoverMoreChips>
      )}
    </DiscoverChipsRow>
  );
}
