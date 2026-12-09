/**
 * GET / PUT / DELETE /api/groups/[slug]/ai-pool
 * Manage a group's Google-One-style shared BYOK AI pool (separate private
 * accounts, pooled AI budget sponsored by a founder/admin).
 */

import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiSuccess,
  apiForbidden,
  apiNotFound,
  apiValidationError,
  apiRateLimited,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { resolveGroupBySlug } from '@/domain/groups/helpers.server';
import {
  DEFAULT_POOL_DAILY_LIMIT,
  MAX_POOL_DAILY_LIMIT,
  MIN_POOL_DAILY_LIMIT,
  deleteGroupAiPool,
  getGroupAiPoolStatus,
  upsertGroupAiPool,
} from '@/domain/groups/ai-pool.server';
import { DATABASE_TABLES } from '@/config/database-tables';
import { logger } from '@/utils/logger';

const updatePoolSchema = z.object({
  enabled: z.boolean(),
  daily_limit_per_member: z
    .number()
    .int()
    .min(MIN_POOL_DAILY_LIMIT)
    .max(MAX_POOL_DAILY_LIMIT)
    .optional()
    .default(DEFAULT_POOL_DAILY_LIMIT),
});

async function isMember(supabase: AnySupabaseClient, groupId: string, userId: string) {
  const { data } = await supabase
    .from(DATABASE_TABLES.GROUP_MEMBERS)
    .select('id')
    .eq('group_id', groupId)
    .eq('user_id', userId)
    .maybeSingle();
  return Boolean(data);
}

export const GET = withAuth(
  async (req: AuthenticatedRequest, { params }: { params: Promise<{ slug: string }> }) => {
    const { slug } = await params;
    try {
      const { user, supabase } = req;
      const group = await resolveGroupBySlug(supabase, slug);
      if (!group) {
        return apiNotFound('Group not found');
      }
      if (!(await isMember(supabase, group.id, user.id))) {
        return apiForbidden('Only group members can view shared AI pool status');
      }
      const admin = getAdminClient() as unknown as AnySupabaseClient;
      const status = await getGroupAiPoolStatus(admin, group.id, user.id);
      return apiSuccess(status);
    } catch (error) {
      logger.error('Group AI pool GET error', { error }, 'Groups');
      return handleApiError(error);
    }
  }
);

export const PUT = withAuth(
  async (req: AuthenticatedRequest, { params }: { params: Promise<{ slug: string }> }) => {
    const { slug } = await params;
    try {
      const { user, supabase } = req;
      const rl = await rateLimitWriteAsync(user.id);
      if (!rl.success) {
        return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
      }

      const group = await resolveGroupBySlug(supabase, slug);
      if (!group) {
        return apiNotFound('Group not found');
      }

      const parsed = updatePoolSchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) {
        return apiValidationError('Choose a daily limit between 1 and 500 messages.');
      }

      const admin = getAdminClient() as unknown as AnySupabaseClient;
      const result = await upsertGroupAiPool(supabase, admin, group.id, user.id, parsed.data);
      if (!result.ok) {
        return result.code === 'forbidden'
          ? apiForbidden(result.message)
          : apiValidationError(result.message);
      }
      return apiSuccess(result.status);
    } catch (error) {
      logger.error('Group AI pool PUT error', { error }, 'Groups');
      return handleApiError(error);
    }
  }
);

export const DELETE = withAuth(
  async (req: AuthenticatedRequest, { params }: { params: Promise<{ slug: string }> }) => {
    const { slug } = await params;
    try {
      const { user, supabase } = req;
      const rl = await rateLimitWriteAsync(user.id);
      if (!rl.success) {
        return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
      }

      const group = await resolveGroupBySlug(supabase, slug);
      if (!group) {
        return apiNotFound('Group not found');
      }

      const result = await deleteGroupAiPool(supabase, group.id, user.id);
      if (!result.ok) {
        return result.code === 'forbidden'
          ? apiForbidden(result.message)
          : apiValidationError(result.message);
      }
      return apiSuccess({ enabled: false });
    } catch (error) {
      logger.error('Group AI pool DELETE error', { error }, 'Groups');
      return handleApiError(error);
    }
  }
);
