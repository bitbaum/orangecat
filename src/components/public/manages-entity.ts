/**
 * Whether someone runs an entity they do not own. Today only an event has
 * people like that: its co-managers (and a placeholder's steward), the same
 * answer the event API gives (`eventManagementRole`). A co-manager's
 * /dashboard/events/<id> answered "This page isn't here" for a draft, because
 * the detail page asked only "is this the owner?" (QA, 2026-12-04).
 */

import type { EntityType } from '@/config/entity-registry';
import { eventManagementRole } from '@/domain/events/managers';

export async function managesEntity(
  userId: string,
  entityType: EntityType,
  entity: { id: string; user_id?: unknown; actor_id?: unknown }
): Promise<boolean> {
  if (entityType !== 'event') {
    return false;
  }
  const role = await eventManagementRole(userId, {
    id: entity.id,
    user_id: typeof entity.user_id === 'string' ? entity.user_id : null,
    actor_id: typeof entity.actor_id === 'string' ? entity.actor_id : null,
  });
  return role !== null;
}
