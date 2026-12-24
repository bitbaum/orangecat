/**
 * POST /api/planner/tasks/offer — { assistantId }: one of your own bots reads
 * your open list and says which to-dos it can take and which it cannot.
 * Nothing is handed over by this: the yes goes to /api/cat/actions/[card id].
 */
import { z } from 'zod';
import {
  apiError,
  apiNotFound,
  apiRateLimited,
  apiSuccess,
  apiValidationError,
} from '@/lib/api/standardResponse';
import { createPlannerRoute } from '@/lib/api/plannerRoute';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { offerList } from '@/services/planner/offer-list';

export const maxDuration = 120;

export const POST = createPlannerRoute({
  schema: z.object({
    assistantId: z.string({ message: 'Choose one of your bots.' }).guid('Choose one of your bots.'),
    zone: z.string().max(64).optional(),
  }),
  failure: 'Your list could not be given. Nothing was handed over.',
  handler: async ({ userId, data, zone }) => {
    const admin = getAdminClient() as unknown as AnySupabaseClient;
    const offered = await offerList(admin, userId, data.assistantId, zone);
    if (offered.ok) {
      return apiSuccess(offered);
    }
    switch (offered.reason) {
      case 'bot_not_found':
        return apiNotFound(offered.error);
      case 'nothing_open':
        return apiValidationError(offered.error);
      case 'allowance':
        return apiRateLimited(offered.error);
      default:
        return apiError(offered.error, 'BOT_DID_NOT_ANSWER', 502);
    }
  },
});
