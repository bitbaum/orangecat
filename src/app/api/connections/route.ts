/**
 * /api/connections: the MCP servers a person connected for their bots.
 *
 * GET   their connections, with each one's tools. Never a token.
 * POST  add one. The server is asked for its tools first; one that does not
 *       answer is not kept.
 *
 * The table is service role only, so each handler says whose rows it means.
 */
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiRateLimited,
  apiSuccess,
  apiValidationError,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { addConnection, listConnections, NAME_MAX } from '@/services/connections/store';

const addSchema = z.object({
  name: z.string().trim().min(1).max(NAME_MAX),
  url: z.string().trim().min(1).max(500),
  token: z.string().max(4000).optional(),
});

const admin = () => createAdminClient() as unknown as AnySupabaseClient;

export const GET = withAuth(async (req: AuthenticatedRequest) => {
  try {
    return apiSuccess({ connections: await listConnections(admin(), req.user.id) });
  } catch (error) {
    return handleApiError(error);
  }
});

export const POST = withAuth(async (req: AuthenticatedRequest) => {
  try {
    const rl = await rateLimitWriteAsync(req.user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }
    const parsed = addSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return apiValidationError('That is not a connection', parsed.error.issues);
    }
    const added = await addConnection(admin(), req.user.id, parsed.data);
    if (!added.ok) {
      return apiBadRequest(added.error);
    }
    return apiSuccess({ connections: await listConnections(admin(), req.user.id) });
  } catch (error) {
    return handleApiError(error);
  }
});
