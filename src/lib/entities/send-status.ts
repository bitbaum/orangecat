import { API_ROUTES } from '@/config/api-routes';
import { ENTITY_STATUS } from '@/config/database-constants';
import type { EntityType } from '@/config/entity-registry';
import { reachOf, isOpenToOthers } from '@/domain/entities/reach';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import { entityEvents } from '@/lib/analytics';

/**
 * Publish a thing from the browser (or, with `open`, let other people see one
 * that is finished but private) and hand back the row as it is stored now.
 * The screen reads that row: a 200 alone used to be announced as "live" for
 * things nobody else could open. Throws a sentence to show the person.
 */
export async function publishEntity(
  entityType: EntityType,
  id: string,
  { open = false, userId }: { open?: boolean; userId?: string } = {}
): Promise<Record<string, unknown>> {
  const failed = open
    ? 'It is still private. Try again in a moment.'
    : 'It was not published. Try again, or publish it later from your dashboard.';
  const response = await fetch(API_ROUTES.ENTITIES.STATUS(entityType, id), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ status: ENTITY_STATUS.ACTIVE, ...(open ? { open: true } : {}) }),
  }).catch(() => null);
  const body = await response?.json().catch(() => null);
  if (!response?.ok || !body?.data) {
    throw new Error(apiErrorMessage(body, failed));
  }
  const row = body.data as Record<string, unknown>;
  if (isOpenToOthers(reachOf(entityType, row))) {
    entityEvents.published(entityType, id, userId);
  }
  return row;
}
