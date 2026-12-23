/**
 * GET /api/manage/me — whether the signed-in person runs OrangeCat, so the
 * account menu can offer the back office. It only decides what is shown:
 * /manage and every action there ask again (src/lib/manage/access.ts).
 */
import { withAuth } from '@/lib/api/withAuth';
import { apiSuccess, handleApiError } from '@/lib/api/standardResponse';
import { caller } from '@/lib/manage/access';

export const dynamic = 'force-dynamic';

export const GET = withAuth(async () => {
  try {
    return apiSuccess({ manages: Boolean(await caller()) });
  } catch (error) {
    return handleApiError(error);
  }
});
