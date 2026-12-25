/**
 * Loan CRUD API Routes
 *
 * Uses generic entity handler from lib/api/entityCrudHandler.ts
 * Entity metadata comes from entity-registry (Single Source of Truth)
 *
 * Before refactoring: 192 lines
 * After refactoring: ~45 lines (76% reduction)
 */

import { createEntityCrudHandlers } from '@/lib/api/entityCrudHandler';
import { ENTITY_UPDATES } from '@/domain/entities/update-definitions';
import { refuseOpenDebt } from '@/lib/loans/open-debt';
import { refineLoanUpdate } from '@/domain/loans/update-payload';

// Create handlers using generic factory
const { GET, PUT, DELETE } = createEntityCrudHandlers({
  entityType: 'loan',
  ...ENTITY_UPDATES.loan,
  refineUpdatePayload: async (payload, existing) => {
    refuseOpenDebt(existing);
    return refineLoanUpdate(payload, existing);
  },
  preDelete: async existing => refuseOpenDebt(existing),
  ownershipField: 'actor_id',
  useActorOwnership: true,
  requireAuthForGet: true, // Loans require auth to view
  requireActiveStatus: false, // Loans don't have an 'active' status filter
});

export { GET, PUT, DELETE };
