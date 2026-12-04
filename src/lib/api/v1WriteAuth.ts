/**
 * The front door of a hand-written /api/v1 write: who is calling, may they
 * hold this scope, and are they inside the write limit. Entity POSTs get the
 * same three steps from entityPostHandler; routes that are not entity POSTs
 * (an update, an upload) call this instead of copying them.
 *
 * Integration keys are limited per key so one busy key cannot starve the
 * owner's others; every other caller per user.
 */

import type { NextRequest, NextResponse } from 'next/server';
import {
  resolveRequestAuth,
  hasScope,
  type ResolvedRequestAuth,
} from '@/lib/api/resolveRequestAuth';
import { apiError, apiRateLimited } from '@/lib/api/standardResponse';
import {
  rateLimitIntegrationKeyWrite,
  rateLimitWriteAsync,
  retryAfterSeconds,
} from '@/lib/rate-limit';

export async function authorizeV1Write(
  request: NextRequest,
  scope: string
): Promise<{ auth: ResolvedRequestAuth } | { response: NextResponse }> {
  const auth = await resolveRequestAuth(request);
  if (!auth || !auth.userId) {
    return { response: apiError('Authentication required', 'UNAUTHORIZED', 401) };
  }
  if (!hasScope(auth.scopes, scope)) {
    return { response: apiError(`Missing required scope: ${scope}`, 'FORBIDDEN', 403) };
  }
  const rl =
    auth.source === 'integration_key' && auth.integrationKeyId
      ? await rateLimitIntegrationKeyWrite(auth.integrationKeyId)
      : await rateLimitWriteAsync(auth.userId);
  if (!rl.success) {
    return {
      response: apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl)),
    };
  }
  return { auth };
}
