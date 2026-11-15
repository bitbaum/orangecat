/**
 * The entity kinds that have a share card of their own — pure, so a client
 * component (the timeline's link card) can ask without pulling the server
 * reads in entity-card-data.ts along with it.
 */

import type { EntityType } from '@/config/entity-registry';

/**
 * The kinds whose public page is the generic entity page (their metadata comes
 * from generateEntityMetadata). Project, group and profile have cards of their
 * own; wallets and documents have no public page to share.
 */
export const ENTITY_CARD_TYPES = [
  'product',
  'service',
  'cause',
  'event',
  'loan',
  'investment',
  'asset',
  'research',
  'circle',
  'ai_assistant',
  'wishlist',
] as const satisfies readonly EntityType[];

export type EntityCardType = (typeof ENTITY_CARD_TYPES)[number];

export function isEntityCardType(value: string): value is EntityCardType {
  return (ENTITY_CARD_TYPES as readonly string[]).includes(value);
}
