/**
 * What Loki can make a website for.
 *
 * A loan, a wishlist, an owned thing or a circle of friends has nothing a
 * visitor would come to a website for, so the offer is not made there. The
 * card on a page and the server's check both read this list: a kind that is
 * not offered is not accepted either.
 */
import type { EntityType } from '@/config/entity-registry';

const LOKI_BUILDABLE_TYPES: readonly EntityType[] = [
  'project',
  'product',
  'service',
  'cause',
  'event',
  'group',
  'research',
];

export function isLokiBuildable(type: EntityType): boolean {
  return LOKI_BUILDABLE_TYPES.includes(type);
}
