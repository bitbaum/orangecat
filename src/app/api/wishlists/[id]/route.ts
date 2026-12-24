/**
 * Wishlist CRUD API Routes
 *
 * Adds detail/update/delete workflows for individual wishlists.
 * Uses generic entity CRUD handlers and registry metadata.
 */

import { createEntityCrudHandlers } from '@/lib/api/entityCrudHandler';
import { ENTITY_UPDATES } from '@/domain/entities/update-definitions';

const { GET, PUT, DELETE } = createEntityCrudHandlers({
  entityType: 'wishlist',
  ...ENTITY_UPDATES.wishlist,
  requireAuthForGet: true,
  requireActiveStatus: false,
  ownershipField: 'actor_id',
  useActorOwnership: true,
});

export { GET, PUT, DELETE };
