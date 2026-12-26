/**
 * GET /api/reputation/seller/:userId — a seller's record for the person about
 * to pay them. Signed in, it also says whether people they know have dealt with
 * the seller. `null` when the seller has sold nothing yet.
 */

import { withOptionalAuth } from '@/lib/api/withAuth';
import { apiSuccess, handleApiError } from '@/lib/api/standardResponse';
import { validateUUID, getValidationError } from '@/lib/api/validation';
import { getSellerTrust } from '@/domain/reputation/seller-trust';

interface RouteContext {
  params: Promise<{ userId: string }>;
}

export const GET = withOptionalAuth(async (request, context: RouteContext) => {
  const { userId } = await context.params;
  const invalid = getValidationError(validateUUID(userId, 'user ID'));
  if (invalid) {
    return invalid;
  }
  try {
    const trust = await getSellerTrust(request.supabase, userId, request.user?.id ?? null);
    return apiSuccess({ trust });
  } catch (error) {
    return handleApiError(error);
  }
});
