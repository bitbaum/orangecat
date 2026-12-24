/**
 * One way in for every write to a person's to-dos and calendar: signed in,
 * within the write quota, a real id, a body that parses. Each route adds only
 * the call it makes; what a refusal answers with is decided here once.
 *
 * 404 means "no such thing of yours" and nothing else. A wrong date used to
 * answer 404 too, so a screen could not tell "gone" from "not understood".
 */
import type { NextResponse } from 'next/server';
import type { z } from 'zod';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiConflict,
  apiForbidden,
  apiInternalError,
  apiNotFound,
  apiRateLimited,
  apiValidationError,
} from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import type { PlannerRefusal } from '@/services/planner/result';
import { handZone } from '@/services/planner/zone';
import { logger } from '@/utils/logger';

/** A refusal as its honest status. */
export function plannerRefused(refused: PlannerRefusal): NextResponse {
  switch (refused.code) {
    case 'not_found':
      return apiNotFound(refused.error);
    case 'not_yours':
      return apiForbidden(refused.error);
    case 'conflict':
      return apiConflict(refused.error);
    case 'unreadable':
    case 'invalid':
      return apiValidationError(refused.error, { reason: refused.code });
    default:
      return apiInternalError(refused.error);
  }
}

interface PlannerCall<TData> {
  /** The id in the address; '' where the address has none. */
  id: string;
  userId: string;
  supabase: AnySupabaseClient;
  data: TData;
  search: URLSearchParams;
  /** The person's clock: the zone they saved, else the one sent, else the product's. */
  zone: string;
}

interface RouteContext {
  params?: Promise<{ id?: string }>;
}

/** Build a write route. `failure` is the sentence when our own side breaks. */
export function createPlannerRoute<TSchema extends z.ZodTypeAny>(options: {
  schema: TSchema;
  failure: string;
  handler: (call: PlannerCall<z.infer<TSchema>>) => Promise<NextResponse>;
}) {
  return withAuth(async (request: AuthenticatedRequest, context: RouteContext) => {
    const id = (await context.params)?.id;
    if (id !== undefined) {
      const invalid = getValidationError(validateUUID(id, 'ID'));
      if (invalid) {
        return invalid;
      }
    }
    const { user, supabase } = request;
    try {
      const rl = await rateLimitWriteAsync(user.id);
      if (!rl.success) {
        return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
      }
      const parsed = options.schema.safeParse(await request.json().catch(() => ({})));
      if (!parsed.success) {
        return apiValidationError(parsed.error.issues[0]?.message || 'That could not be read.');
      }
      const data = parsed.data as z.infer<TSchema>;
      const search = new URL(request.url).searchParams;
      const offered = (data as { zone?: unknown } | null)?.zone ?? search.get('zone');
      return await options.handler({
        id: id ?? '',
        userId: user.id,
        supabase,
        data,
        search,
        zone: await handZone(supabase, user.id, typeof offered === 'string' ? offered : null),
      });
    } catch (error) {
      logger.error(options.failure, error, 'PlannerAPI');
      return apiInternalError(options.failure);
    }
  });
}
