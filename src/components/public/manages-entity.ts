/**
 * Whether someone runs an entity that is not theirs alone: what an organization
 * owns is run by its founders and admins, and an event also has co-managers
 * (and a placeholder's steward), the same answer the APIs give. A co-manager's
 * /dashboard/events/<id> answered "This page isn't here" for a draft, because
 * the detail page asked only "is this the owner?" (QA, 2026-12-04).
 */

import type { EntityType } from '@/config/entity-registry';
import { eventManagementRole, mayChangeEventStatus } from '@/domain/events/managers';
import { actsForOwner } from '@/services/actors/actingRow';

export async function managesEntity(
  userId: string,
  entityType: EntityType,
  entityId: string,
  entity: Record<string, unknown>
): Promise<boolean> {
  if (entityType !== 'event') {
    return actsForOwner(userId, entity.actor_id);
  }
  const role = await eventManagementRole(userId, {
    id: entityId,
    user_id: typeof entity.user_id === 'string' ? entity.user_id : null,
    actor_id: typeof entity.actor_id === 'string' ? entity.actor_id : null,
  });
  return role !== null;
}

/**
 * Whether someone who manages the entity may also publish or unpublish it. An
 * owner always may; an event's co-manager never (the organizer's call).
 */
export async function mayPublishEntity(
  userId: string,
  entityType: EntityType,
  entityId: string,
  entity: Record<string, unknown>
): Promise<boolean> {
  if (entityType !== 'event') {
    return true;
  }
  const role = await eventManagementRole(userId, {
    id: entityId,
    user_id: typeof entity.user_id === 'string' ? entity.user_id : null,
    actor_id: typeof entity.actor_id === 'string' ? entity.actor_id : null,
  });
  return mayChangeEventStatus(role);
}
