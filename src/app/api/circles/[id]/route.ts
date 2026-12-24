/**
 * Circle CRUD API Routes (GET/PUT/DELETE by id).
 * Generic CRUD handler; entity metadata from entity-registry (SSOT).
 */

import { createEntityCrudHandlers } from '@/lib/api/entityCrudHandler';
import { ENTITY_UPDATES } from '@/domain/entities/update-definitions';

const { GET, PUT, DELETE } = createEntityCrudHandlers({
  entityType: 'circle',
  ...ENTITY_UPDATES.circle,
  ownershipField: 'actor_id',
  useActorOwnership: true,
});

export { GET, PUT, DELETE };
