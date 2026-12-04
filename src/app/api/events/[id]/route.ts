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
import { apiForbidden } from '@/lib/api/standardResponse';
import {
  canManageEvent,
  eventManagementRole,
  mayChangeEventStatus,
} from '@/domain/events/managers';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { buildEventUpdatePayload, refineEventUpdate } from '@/domain/events/update-payload';

// Create handlers using generic factory
const { GET, PUT, DELETE } = createEntityCrudHandlers({
  entityType: 'event',
  schema: eventSchema,
  buildUpdatePayload: buildEventUpdatePayload,
  // A co-manager's edit never carries a status change: publishing is the
  // organizer's (/api/entities/event/[id]/status answers 403 for them).
  refineUpdatePayload: async (payload, existing, userId) => {
    const refined = await refineEventUpdate(payload, existing);
    const role = await eventManagementRole(
      userId,
      existing as { id: string; user_id?: string | null; actor_id?: string | null }
    );
    if (!mayChangeEventStatus(role)) {
      delete refined.status;
    }
    return refined;
  },
  ownershipField: 'actor_id',
  useActorOwnership: true,
  requireActiveStatus: false, // Events have different status values
  // The organizer, a co-manager or the steward of a pending claim may edit.
  // DELETE keeps the default (organizer-only) ownership check.
  checkPutAccess: async (existing, userId, supabase) =>
    (await canManageEvent(
      { id: userId },
      existing as { id: string; user_id?: string | null; actor_id?: string | null },
      supabase as AnySupabaseClient
    ))
      ? null
      : apiForbidden('You can only update events you organize or co-manage'),
});

export { GET, PUT, DELETE };
