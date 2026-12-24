/**
 * Shared internal helpers for timeline event mutations. Extracted verbatim from
 * events.ts (SoC) and used by both events-create.ts and events.ts. No behavior change.
 */

import supabase from '@/lib/supabase/browser';
import { logger } from '@/utils/logger';
import type { TimelineEvent } from '@/types/timeline';

export async function resolveActorId(actorId?: string): Promise<string | null> {
  if (actorId) {
    return actorId;
  }
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user?.id || null;
  } catch (error) {
    logger.error('Error getting current user ID', error, 'Timeline');
    return null;
  }
}

/**
 * Handle post-creation hooks (notifications, webhooks, etc.)
 * This is a placeholder for future functionality
 */
export async function handlePostCreationHooks(event: TimelineEvent): Promise<void> {
  // Placeholder for post-creation hooks
  // Could trigger notifications, webhooks, analytics, etc.
  logger.debug('Post creation hook triggered', { eventId: event.id }, 'Timeline');
}
