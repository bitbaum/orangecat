/**
 * A group's savings circles, for its members only.
 *
 * GET  /api/groups/[slug]/savings
 * POST /api/groups/[slug]/savings — make one: {amount, currency, every}
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiConflict,
  apiCreated,
  apiNotFound,
  apiRateLimited,
  apiSuccess,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import { savingsCreateSchema } from '@/config/savings';
import { checkGroupMember, resolveGroupBySlug } from '@/domain/groups/helpers.server';
import { circlesOfGroup } from '@/domain/savings/circles';
import { createSavings } from '@/domain/savings/service';

interface SlugContext {
  params: Promise<{ slug: string }>;
}

async function memberGroup(request: AuthenticatedRequest, { params }: SlugContext) {
  const admin = createAdminClient();
  const group = await resolveGroupBySlug(admin, (await params).slug);
  const isMember = group && (await checkGroupMember(admin, group.id, request.user.id));
  return isMember ? { admin, groupId: group.id } : null;
}

export const GET = withAuth(async (request: AuthenticatedRequest, context: SlugContext) => {
  try {
    const found = await memberGroup(request, context);
    return found
      ? apiSuccess({ circles: await circlesOfGroup(found.admin, found.groupId, request.user.id) })
      : apiNotFound('Group not found');
  } catch (error) {
    return handleApiError(error);
  }
});

export const POST = withAuth(async (request: AuthenticatedRequest, context: SlugContext) => {
  try {
    const limit = await rateLimitWriteAsync(request.user.id);
    if (!limit.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(limit));
    }
    const found = await memberGroup(request, context);
    if (!found) {
      return apiNotFound('Group not found');
    }
    const input = savingsCreateSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) {
      return apiBadRequest('Enter how much each person pays.');
    }
    const result = await createSavings(found.admin, {
      groupId: found.groupId,
      userId: request.user.id,
      ...input.data,
    });
    return result.ok ? apiCreated(result.data) : apiConflict(result.message);
  } catch (error) {
    return handleApiError(error);
  }
});
