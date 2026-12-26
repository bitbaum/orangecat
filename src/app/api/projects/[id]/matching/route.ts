/** GET /api/projects/:id/matching — what somebody is adding on top for this project now, or null. */

import { apiSuccess, handleApiError } from '@/lib/api/standardResponse';
import { validateUUID, getValidationError } from '@/lib/api/validation';
import type { IdRouteContext } from '@/lib/api/rateLimitedAnswer';
import { createAdminClient } from '@/lib/supabase/admin';
import { potForProject, potView } from '@/domain/matching/pots';

export async function GET(_request: Request, { params }: IdRouteContext) {
  try {
    const { id } = await params;
    const invalid = getValidationError(validateUUID(id, 'project ID'));
    if (invalid) {
      return invalid;
    }
    const admin = createAdminClient();
    const pot = await potForProject(admin, id);
    const view = pot && (await potView(admin, pot, null));
    const own = view?.projects.find(p => p.projectId === id);
    return apiSuccess({
      matching:
        view && own
          ? {
              id: view.id,
              sponsor: view.sponsor.name,
              amount: view.amount,
              currency: view.currency,
              closesAt: view.closesAt,
              share: own.share,
              people: own.people,
            }
          : null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
