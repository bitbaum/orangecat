/**
 * Event CRUD API Routes
 *
 * Uses generic entity handler from lib/api/entityCrudHandler.ts
 * Entity metadata comes from entity-registry (Single Source of Truth)
 *
 * Created: 2025-01-28
 * Last Modified: 2026-01-05
 * Last Modified Summary: Removed currency default to prevent overwriting existing values
 */

import { eventSchema } from '@/lib/validation';
import { createEntityCrudHandlers } from '@/lib/api/entityCrudHandler';
import { buildEventUpdatePayload, refineEventUpdate } from '@/domain/events/update-payload';

// Create handlers using generic factory
const { GET, PUT, DELETE } = createEntityCrudHandlers({
  entityType: 'event',
  schema: eventSchema,
  buildUpdatePayload: buildEventUpdatePayload,
  refineUpdatePayload: refineEventUpdate,
  ownershipField: 'actor_id',
  useActorOwnership: true,
  requireActiveStatus: false, // Events have different status values
});

export { GET, PUT, DELETE };
