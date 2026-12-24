/**
 * Cause CRUD API Routes
 *
 * Uses generic entity handler from lib/api/entityCrudHandler.ts
 * Entity metadata comes from entity-registry (Single Source of Truth)
 *
 * Refactored: 2026-01-04 to use generic CRUD handlers for consistency
 */

import { createEntityCrudHandlers } from '@/lib/api/entityCrudHandler';
import { ENTITY_UPDATES } from '@/domain/entities/update-definitions';

// Create handlers using generic factory
const { GET, PUT, DELETE } = createEntityCrudHandlers({
  entityType: 'cause',
  ...ENTITY_UPDATES.cause,
  ownershipField: 'actor_id',
  useActorOwnership: true,
});

export { GET, PUT, DELETE };
