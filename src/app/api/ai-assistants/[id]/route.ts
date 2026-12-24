/**
 * AI Assistant CRUD API Routes
 *
 * Uses generic entity handler from lib/api/entityCrudHandler.ts
 * Entity metadata comes from entity-registry (Single Source of Truth)
 *
 * AI Assistants are autonomous AI services that creators build and monetize.
 * They support multiple compute providers (API, self-hosted, community)
 * and flexible pricing models (per-message, per-token, subscription).
 */

import { createEntityCrudHandlers } from '@/lib/api/entityCrudHandler';
import { ENTITY_UPDATES } from '@/domain/entities/update-definitions';

// Create handlers using generic factory
const { GET, PUT, DELETE } = createEntityCrudHandlers({
  entityType: 'ai_assistant',
  ...ENTITY_UPDATES.ai_assistant,
  ownershipField: 'actor_id',
  useActorOwnership: true,
  requireActiveStatus: false, // Allow viewing draft assistants by owner
});

export { GET, PUT, DELETE };
