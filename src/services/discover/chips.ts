import { DISCOVER_CHIP_MIN_ITEMS } from '@/config/discover-tabs';
import type { PublicHitType } from '@/services/search/public-search';
import { presentTypes, type TypeCounts } from './view';

/**
 * Which kinds get their own chip and which wait behind "More". A kind with
 * at least DISCOVER_CHIP_MIN_ITEMS items is shown; so is the kind the page is
 * on, whatever its count, so the row always says where you are. A "More"
 * that would hide a single chip hides nothing worth a tap: it is shown
 * inline instead. Pure.
 */
export function splitChipTypes(
  counts: TypeCounts,
  active: PublicHitType | null
): { shown: PublicHitType[]; more: PublicHitType[] } {
  const types = presentTypes(counts);
  const shown = types.filter(
    type => type === active || (counts[type] ?? 0) >= DISCOVER_CHIP_MIN_ITEMS
  );
  const more = types.filter(type => !shown.includes(type));
  return more.length <= 1 ? { shown: types, more: [] } : { shown, more };
}
