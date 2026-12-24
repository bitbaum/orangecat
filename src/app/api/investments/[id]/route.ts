/**
 * Investment CRUD API Routes
 *
 * Uses generic entity handler from lib/api/entityCrudHandler.ts
 */

import { createEntityCrudHandlers } from '@/lib/api/entityCrudHandler';
import { ENTITY_UPDATES } from '@/domain/entities/update-definitions';

const { GET, PUT, DELETE } = createEntityCrudHandlers({
  entityType: 'investment',
  ...ENTITY_UPDATES.investment,
  ownershipField: 'actor_id',
  useActorOwnership: true,
  requireAuthForGet: true,
  requireActiveStatus: false,
});

export { GET, PUT, DELETE };
