/**
 * One sign-in of a connected app (one computer), for the settings page.
 *
 * PATCH  { name } — call it something else.
 * DELETE — end it. Its renewal stops at once; the app's other sign-ins and what
 *          the person agreed to stay as they are.
 *
 * Session auth only, like the connected apps themselves: an app must never be
 * able to rename or end the other sign-ins a person has.
 */
import type { NextResponse } from 'next/server';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiNotFound,
  apiRateLimited,
  apiSuccess,
  handleApiError,
} from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { cleanDeviceName, endSignIns, renameSignIn } from '@/services/auth/signIns';

export const dynamic = 'force-dynamic';

const GONE = 'That sign-in has already ended.';

type Context = { params: Promise<{ id: string }> };

/** The sign-in id of an allowed request, or the answer that refuses it. */
async function readId(
  req: AuthenticatedRequest,
  context: Context
): Promise<{ id: string } | { refused: NextResponse }> {
  const rl = await rateLimitWriteAsync(req.user.id);
  if (!rl.success) {
    return {
      refused: apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl)),
    };
  }
  const { id } = await context.params;
  const invalid = getValidationError(validateUUID(id, 'sign-in id'));
  return invalid ? { refused: invalid } : { id };
}

export const PATCH = withAuth(async (req: AuthenticatedRequest, context: Context) => {
  try {
    const target = await readId(req, context);
    if ('refused' in target) {
      return target.refused;
    }
    const body = (await req.json().catch(() => null)) as { name?: unknown } | null;
    if (typeof body?.name !== 'string' || !body.name.trim()) {
      return apiBadRequest('Write a name first.');
    }
    const name = cleanDeviceName(body.name);
    if (!(await renameSignIn(req.user.id, target.id, name))) {
      return apiNotFound(GONE);
    }
    return apiSuccess({ deviceName: name });
  } catch (error) {
    return handleApiError(error);
  }
});

export const DELETE = withAuth(async (req: AuthenticatedRequest, context: Context) => {
  try {
    const target = await readId(req, context);
    if ('refused' in target) {
      return target.refused;
    }
    const ended = await endSignIns({ id: target.id, userId: req.user.id });
    return ended > 0 ? apiSuccess({ ended: true }) : apiNotFound(GONE);
  } catch (error) {
    return handleApiError(error);
  }
});
