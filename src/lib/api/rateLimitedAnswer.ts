/**
 * One shape for a write on something addressed by its id: the rate limit, the
 * id, and one mapping from what a service says to an answer.
 */

import type { NextResponse } from 'next/server';
import type { AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiConflict,
  apiForbidden,
  apiNotFound,
  apiRateLimited,
  apiSuccess,
  handleApiError,
} from '@/lib/api/standardResponse';
import type { ActResult } from '@/lib/act-result';
import { validateUUID, getValidationError } from '@/lib/api/validation';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';

export interface IdRouteContext {
  params: Promise<{ id: string }>;
}

const REFUSE = { 400: apiBadRequest, 403: apiForbidden, 404: apiNotFound, 409: apiConflict };

export async function rateLimitedAnswer(
  request: AuthenticatedRequest,
  context: IdRouteContext,
  act: (id: string) => Promise<ActResult<unknown>>
): Promise<NextResponse> {
  try {
    const limit = await rateLimitWriteAsync(request.user.id);
    if (!limit.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(limit));
    }
    const { id } = await context.params;
    const invalid = getValidationError(validateUUID(id, 'ID'));
    if (invalid) {
      return invalid;
    }
    const result = await act(id);
    return result.ok ? apiSuccess(result.data) : REFUSE[result.status](result.message);
  } catch (error) {
    return handleApiError(error);
  }
}
