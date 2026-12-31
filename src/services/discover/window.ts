/**
 * The shop window: which listings stand in front, on the home page's "Made
 * on" row and on Discover's shelf. Four rules, the same for every seller:
 *
 *   1. An event that is over is not listed at all. That one is the database's
 *      (public_documents, migration 20261231170000), so the count agrees.
 *   2. A listing with a picture stands before one without.
 *   3. One seller has at most SHOP_WINDOW.perSeller listings in "Just listed".
 *   4. A price far outside what its kind sells for is not put in front: it is
 *      left out of "Just listed" and stands last in its kind's rail.
 *
 * "Far outside" (rule 4) is: more than SHOP_WINDOW.farOutTimes times the
 * median price of the OTHER listings of the same kind in the same currency,
 * with at least SHOP_WINDOW.minToCompare of them to compare with. Only kinds
 * with a price somebody pays are judged (a product, a service, a ticket); a
 * goal is not a price. A free listing is never far out, and neither is a
 * cheap one: the rule is about a figure a visitor would take for a mistake.
 *
 * Nothing here hides a listing or touches a row. Whatever is not put in front
 * is still in its kind's list, in search and on its own page. Pure: the
 * sellers are handed in (./sellers.ts reads them).
 */

import { SHOP_WINDOW } from '@/config/discover-tabs';
import type { PublicHit } from '@/services/search/public-search';

/** One listing among all kinds. */
export const hitKey = (hit: Pick<PublicHit, 'type' | 'id'>): string => `${hit.type}:${hit.id}`;

/** Who listed what: hitKey → the seller, for the listings whose seller is known. */
export type Sellers = Readonly<Record<string, string>>;

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const priced = (hit: PublicHit): boolean =>
  (SHOP_WINDOW.pricedKinds as readonly string[]).includes(hit.type) &&
  hit.amount !== null &&
  hit.amount > 0;

/** The listings whose price is far outside what their kind sells for (rule 4). */
export function farOutPrices(hits: readonly PublicHit[]): Set<string> {
  const groups = new Map<string, PublicHit[]>();
  for (const hit of hits.filter(priced)) {
    const group = `${hit.type}:${(hit.currency ?? '').toUpperCase()}`;
    groups.set(group, [...(groups.get(group) ?? []), hit]);
  }
  const far = new Set<string>();
  for (const group of groups.values()) {
    for (const hit of group) {
      const others = group
        .filter(other => other !== hit)
        .map(other => other.amount ?? 0)
        .sort((a, b) => a - b);
      if (
        others.length >= SHOP_WINDOW.minToCompare &&
        (hit.amount ?? 0) > SHOP_WINDOW.farOutTimes * median(others)
      ) {
        far.add(hitKey(hit));
      }
    }
  }
  return far;
}

/** With a picture first, in the order they came (rule 2). */
export function picturesFirst(hits: readonly PublicHit[]): PublicHit[] {
  return [...hits.filter(hit => hit.imageUrl), ...hits.filter(hit => !hit.imageUrl)];
}

/** At most `max` of one seller, in the order they came (rule 3). An unknown seller is nobody's. */
export function fewPerSeller(
  hits: readonly PublicHit[],
  sellers: Sellers,
  max: number = SHOP_WINDOW.perSeller
): PublicHit[] {
  const shown = new Map<string, number>();
  return hits.filter(hit => {
    const seller = sellers[hitKey(hit)];
    if (!seller) {
      return true;
    }
    const n = (shown.get(seller) ?? 0) + 1;
    shown.set(seller, n);
    return n <= max;
  });
}

/** "Just listed": the newest, pictures first, a few per seller, no far-out price. */
export function justListed(
  hits: readonly PublicHit[],
  sellers: Sellers,
  far: ReadonlySet<string>,
  n: number
): PublicHit[] {
  const newest = hits
    .filter(hit => !far.has(hitKey(hit)))
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  return fewPerSeller(picturesFirst(newest), sellers).slice(0, n);
}

/** One kind's rail: pictures first, a far-out price last, otherwise as they came. */
export function rail(hits: readonly PublicHit[], far: ReadonlySet<string>, n: number): PublicHit[] {
  const usual = hits.filter(hit => !far.has(hitKey(hit)));
  const farOut = hits.filter(hit => far.has(hitKey(hit)));
  return [...picturesFirst(usual), ...farOut].slice(0, n);
}
