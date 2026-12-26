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
import { validateUUID, getValidationError } from '@/lib/api/validation';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import type { TogetherResult } from '@/domain/together/service';

export interface ProjectRouteContext {
  params: Promise<{ id: string }>;
}

const REFUSE = { 400: apiBadRequest, 403: apiForbidden, 404: apiNotFound, 409: apiConflict };

/** Every write on a round: the rate limit, the project's id, one mapping to an answer. */
export async function rateLimitedAnswer(
  request: AuthenticatedRequest,
  context: ProjectRouteContext,
  act: (projectId: string) => Promise<TogetherResult<unknown>>
): Promise<NextResponse> {
  try {
    const limit = await rateLimitWriteAsync(request.user.id);
    if (!limit.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(limit));
    }
    const { id } = await context.params;
    const invalid = getValidationError(validateUUID(id, 'project ID'));
    if (invalid) {
      return invalid;
    }
    const result = await act(id);
    return result.ok ? apiSuccess(result.data) : REFUSE[result.status](result.message);
  } catch (error) {
    return handleApiError(error);
  }
}
