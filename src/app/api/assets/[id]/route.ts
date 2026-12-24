/**
 * Asset CRUD API Routes
 *
 * Uses generic entity handler from lib/api/entityCrudHandler.ts
 * Entity metadata comes from entity-registry (Single Source of Truth)
 *
 * Note: Assets use actor_id for ownership via useActorOwnership pattern
 *
 * Before refactoring: 214 lines
 * After refactoring: ~45 lines (79% reduction)
 */

import { createEntityCrudHandlers } from '@/lib/api/entityCrudHandler';
import { ENTITY_UPDATES } from '@/domain/entities/update-definitions';

// Create handlers using generic factory
const { GET, PUT, DELETE } = createEntityCrudHandlers({
  entityType: 'asset',
  ...ENTITY_UPDATES.asset,
  ownershipField: 'actor_id',
  useActorOwnership: true,
  requireAuthForGet: true, // Assets require auth to view
  requireActiveStatus: false, // Assets don't filter by status='active'
});

export { GET, PUT, DELETE };
