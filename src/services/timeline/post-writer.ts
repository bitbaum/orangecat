/**
 * The one way a post, a draft or an article is written to the timeline.
 *
 * It takes the client it writes with, so the composer in the browser and the
 * Cat on the server go through the same checks: the same limit on posts a
 * minute, the same refusal of a repeat, the same rows saying whose walls it is
 * on. When the Cat had a writer of its own, it had none of those.
 */

import { callRpc, fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { TIMELINE_TABLES } from '@/config/database-tables';
import { TIMELINE_CONTENT_LIMITS } from '@/config/timeline';
import type { ServiceResult } from '@/types/common';
import type {
  CreateTimelineEventRequest,
  TimelineEvent,
  TimelineEventDb,
  TimelineEventResponse,
  TimelineVisibility,
} from '@/types/timeline';
import { logger } from '@/utils/logger';
import { mapDbEventToTimelineEvent } from './formatters';
import { validateEventRequest } from './processors/validation';
import type { TimelineContext } from './utils/timeline-contexts';

export type PostRequest = CreateTimelineEventRequest & { timelineContexts?: TimelineContext[] };

export function buildSafeTitle(title?: string, description?: string): string {
  return title?.trim() || description?.trim()?.slice(0, 140) || 'Update';
}

/**
 * Truncates post content into a title that satisfies a DB NOT NULL constraint.
 */
export function titleFromPost(postContent: string): string {
  return postContent.length <= TIMELINE_CONTENT_LIMITS.title
    ? postContent
    : `${postContent.slice(0, TIMELINE_CONTENT_LIMITS.titleTruncateAt).trimEnd()}...`;
}

/** One post as it is stored, or null when it could not be read back. */
export async function fetchPost(
  client: AnySupabaseClient,
  eventId: string,
  logMessage: string
): Promise<{ event: TimelineEvent | null }> {
  const { data, error } = await client
    .from(TIMELINE_TABLES.EVENTS)
    .select('*')
    .eq('id', eventId)
    .single();
  if (error || !data) {
    logger.error(logMessage, error, 'Timeline');
    return { event: null };
  }
  // `TimelineEventDb` is the app's view of a `timeline_events` row: same
  // columns, with the jsonb payloads given their parsed shape.
  return { event: mapDbEventToTimelineEvent(data as unknown as TimelineEventDb) };
}

/** Write a post as `request.actorId`. The caller has already established who that is. */
export async function writePost(
  client: AnySupabaseClient,
  request: PostRequest & { actorId: string }
): Promise<TimelineEventResponse> {
  const validation = validateEventRequest(request);
  if (!validation.valid) {
    return { success: false, error: validation.error };
  }

  const safeTitle = buildSafeTitle(request.title, request.description);

  // Use database function to create post with visibility contexts
  // The function returns JSONB, so we need to parse it

  const { data, error } = await callRpc(client, 'create_post_with_visibility', {
    p_event_type: request.eventType || 'post_created',
    p_actor_id: request.actorId,
    p_subject_type: request.subjectType || 'profile',
    p_subject_id: request.subjectId || null,
    p_title: safeTitle,
    p_description: request.description || null,
    p_visibility: request.visibility || 'public',
    p_metadata: request.metadata || {},
    p_timeline_contexts: request.timelineContexts ?? [],
  });

  if (error) {
    logger.error('Failed to create post with visibility', { error, data }, 'Timeline');

    // Provide more specific error messages
    if (error.message?.includes('function') && error.message?.includes('does not exist')) {
      return {
        success: false,
        error: 'Posting feature is not available. Please contact support if this persists.',
      };
    }

    if (error.message?.includes('permission') || error.message?.includes('policy')) {
      return {
        success: false,
        error: 'You do not have permission to post here. Please check your account status.',
      };
    }

    return {
      success: false,
      error: error.message || 'Failed to create post. Please try again.',
    };
  }

  // Handle case where data might be null or undefined
  if (!data) {
    logger.error('Function returned no data', { error, request }, 'Timeline');
    return { success: false, error: 'No response from server. Please try again.' };
  }

  // Parse the JSONB response
  let result: {
    success?: boolean;
    error?: string;
    post_id?: string;
    data?: { post_id?: string };
    id?: string;
    visibility_count?: number;
  };
  if (typeof data === 'string') {
    try {
      result = JSON.parse(data);
    } catch (parseError) {
      logger.error('Failed to parse function response', { parseError, data }, 'Timeline');
      return { success: false, error: 'Invalid response from server. Please try again.' };
    }
  } else if (typeof data === 'object') {
    result = data as typeof result;
  } else {
    logger.error('Unexpected data type from function', { data, type: typeof data }, 'Timeline');
    return { success: false, error: 'Unexpected response format. Please try again.' };
  }

  // Check if the function returned success
  if (!result || result.success === false) {
    logger.error('Function returned unsuccessful result', { result, request }, 'Timeline');
    return {
      success: false,
      error: result?.error || 'Failed to create post. Please try again.',
    };
  }

  // Extract post_id - handle both direct property and nested structure
  const postId = result.post_id || result.data?.post_id || result.id;

  if (!postId) {
    logger.error('No post_id in function response', { result }, 'Timeline');
    return { success: false, error: 'Post created but could not retrieve ID. Please refresh.' };
  }

  const { event } = await fetchPost(client, postId, 'Failed to fetch created post');
  if (!event) {
    return { success: false, error: 'Post created but could not retrieve details' };
  }
  return { success: true, event, metadata: { visibility_count: result.visibility_count || 0 } };
}

export interface PostChanges {
  title?: string;
  description?: string;
  visibility?: TimelineVisibility;
  metadata?: Record<string, unknown>;
  /** The date it carries in every list. Set when a draft is published, never on an edit. */
  eventTimestamp?: string;
}

/**
 * Change a post. On the server, always say whose it is (`ownerId`): a client that
 * is not signed in as the author is not held back by the table's own rules, so
 * the author has to be part of the question asked.
 */
export async function changePost(
  client: AnySupabaseClient,
  eventId: string,
  changes: PostChanges,
  ownerId?: string
): Promise<ServiceResult> {
  const { eventTimestamp, ...fields } = changes;
  const row: Record<string, unknown> = Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined)
  );
  if (eventTimestamp !== undefined) {
    row.event_timestamp = eventTimestamp;
    // The home feeds sort by when the row was made. A draft begun last month
    // would be published to the bottom of everybody's feed.
    row.created_at = eventTimestamp;
  }
  row.updated_at = new Date().toISOString();

  try {
    // Ask for the row back. A save the access rules turn away is not an error
    // to the database, it is an update of no rows, and reporting that as saved
    // told an author their text was kept when nothing had been.
    let query = fromTable(client, TIMELINE_TABLES.EVENTS).update(row).eq('id', eventId);
    if (ownerId) {
      query = query.eq('actor_id', ownerId);
    }
    const { data, error } = await query.select('id');
    if (error) {
      logger.error('Failed to update timeline event', error, 'Timeline');
      return { success: false, error: error.message };
    }
    if (!data?.length) {
      logger.warn('A timeline event update changed no row', { eventId }, 'Timeline');
      return { success: false, error: 'Nothing was saved. Reload the page and try again.' };
    }
    return { success: true };
  } catch (error) {
    logger.error('Error updating timeline event', error, 'Timeline');
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}
