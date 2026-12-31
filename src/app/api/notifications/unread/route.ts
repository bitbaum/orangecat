import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiSuccess, apiError } from '@/lib/api/standardResponse';
import { logger } from '@/utils/logger';
import { DATABASE_TABLES } from '@/config/database-tables';
import { NEEDS_YOU_BELL_KINDS } from '@/config/needs-you';
import { countForBell, needsYou } from '@/domain/needs-you/read';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';

/**
 * Money or a buyer that waits for this person (src/domain/needs-you): how
 * many things, and how many of them no unread row already stands for. A
 * claim rings the bell once; after that row is read the claim still waits,
 * and this keeps it on the bell until it is answered. Zero on any failure:
 * the unread count must not depend on it.
 */
async function waitingFor(userId: string): Promise<{ waiting: number; uncounted: number }> {
  try {
    const admin = createAdminClient() as unknown as AnySupabaseClient;
    const items = await needsYou(admin, userId, { kinds: [...NEEDS_YOU_BELL_KINDS] });
    return { waiting: items.length, uncounted: await countForBell(admin, userId, items) };
  } catch (error) {
    logger.warn('what waits could not be counted for the bell', { error }, 'Notifications');
    return { waiting: 0, uncounted: 0 };
  }
}

/**
 * GET /api/notifications/unread
 *
 * Get count of unread notifications.
 * Used for the notification badge in the header.
 *
 * `count` is the unread rows, as before. `waiting` is how many things wait for
 * the person's answer about money or a booking, and `uncounted` how many of
 * those have no unread row: the badge shows `count + uncounted`.
 *
 * Uses the user's authenticated session with RLS - no admin client needed.
 * RLS policy: "Users can view own notifications" ensures users only see their own.
 */
export const GET = withAuth(async (req: AuthenticatedRequest) => {
  try {
    const { user, supabase } = req;

    // Use user's authenticated session - RLS handles authorization
    // NOTE: Table uses 'user_id' and 'is_read' (not 'recipient_user_id' and 'read')
    const [{ count, error }, needs] = await Promise.all([
      supabase
        .from(DATABASE_TABLES.NOTIFICATIONS)
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false),
      waitingFor(user.id),
    ]);

    if (error) {
      logger.error(
        'Failed to get unread count',
        {
          error: {
            message: error.message || 'Empty message',
            code: error.code,
            hint: error.hint,
            details: error.details,
            name: error.name,
          },
          userId: user.id,
        },
        'Notifications'
      );
      // Return generic error — details are logged above, not exposed to client
      return apiError('Failed to fetch notifications', 'DATABASE_ERROR', 500);
    }

    return apiSuccess(
      { count: count || 0, ...needs },
      {
        headers: {
          'Cache-Control': 'private, no-cache, must-revalidate',
        },
      }
    );
  } catch (error) {
    const errorInfo =
      error instanceof Error
        ? { message: error.message, name: error.name, stack: error.stack?.slice(0, 500) }
        : error;
    logger.error('Unread notifications count error', { error: errorInfo }, 'Notifications');
    return apiError('Failed to fetch notification count', 'NOTIFICATIONS_ERROR', 500);
  }
});
