/**
 * Generic Entity Status API
 *
 * PATCH /api/entities/[entityType]/[id]/status - Update entity status
 *
 * Supports all entity types via entity-registry. The rules (who may, which
 * moves, which columns) live in src/domain/entities/status.ts; this is HTTP.
 *
 * Created: 2026-03-28
 */

import {
  apiSuccess,
  apiNotFound,
  apiForbidden,
  apiValidationError,
  apiRateLimited,
  apiBadRequest,
  handleApiError,
  handleSupabaseError,
} from '@/lib/api/standardResponse';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { rateLimit, applyRateLimitHeaders, retryAfterSeconds } from '@/lib/rate-limit';
import { isValidEntityType } from '@/config/entity-registry';
import { validateUUID, getValidationError } from '@/lib/api/validation';
import { CLIENT_STATUS_INTENTS } from '@/config/entity-status';
import { ENTITY_STATUS } from '@/config/database-constants';
import { changeEntityStatus } from '@/domain/entities/status';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { z } from 'zod';

const statusUpdateSchema = z
  .object({
    // Client always sends a generic intent; entity-specific resolution happens in the domain.
    status: z.enum(CLIENT_STATUS_INTENTS),
    // "Let other people see it", for a thing that is finished but private.
    open: z.boolean().optional(),
  })
  .refine(body => !body.open || body.status === ENTITY_STATUS.ACTIVE);

interface RouteContext {
  params: Promise<{ entityType: string; id: string }>;
}

export const PATCH = withAuth(async (request: AuthenticatedRequest, context: RouteContext) => {
  try {
    const { entityType, id } = await context.params;
    if (!isValidEntityType(entityType)) {
      return apiBadRequest(`Invalid entity type: ${entityType}`);
    }
    const idValidation = getValidationError(validateUUID(id, 'entity ID'));
    if (idValidation) {
      return idValidation;
    }

    const rateLimitResult = await rateLimit(request);
    if (!rateLimitResult.success) {
      return apiRateLimited(
        'Too many requests',
        rateLimitResult.resetTime ? retryAfterSeconds(rateLimitResult) : undefined
      );
    }

    const parseResult = statusUpdateSchema.safeParse(await request.json());
    if (!parseResult.success) {
      return apiValidationError(
        `Invalid status. Must be one of: ${CLIENT_STATUS_INTENTS.join(', ')}`
      );
    }

    const result = await changeEntityStatus({
      supabase: request.supabase as unknown as AnySupabaseClient,
      userId: request.user.id,
      entityType,
      id,
      ...parseResult.data,
    });
    if (result.ok) {
      return applyRateLimitHeaders(apiSuccess(result.row), rateLimitResult);
    }
    switch (result.reason) {
      case 'database':
        return handleSupabaseError(result.error);
      case 'forbidden':
        return apiForbidden(result.message);
      case 'refused':
        return apiValidationError(result.message);
      default:
        return apiNotFound(result.message);
    }
  } catch (error) {
    return handleApiError(error);
  }
});
