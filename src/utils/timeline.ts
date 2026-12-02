/**
 * TIMELINE UTILITIES - Timeline Processing and Deduplication
 *
 * This module provides utility functions for processing timeline events,
 * including cross-post deduplication and event grouping.
 *
 * Created: 2025-01-22
 */

import type { TimelineDisplayEvent } from '@/types/timeline';

/**
 * Merge optimistic events with real events, removing duplicates
 * Matches events by content and timestamp within a 5-second window
 *
 * @param optimisticEvents - Array of optimistic (not yet confirmed) events
 * @param realEvents - Array of confirmed events from the server
 * @returns Filtered optimistic events that haven't been replaced
 */
export function filterOptimisticEvents(
  optimisticEvents: TimelineDisplayEvent[],
  realEvents: TimelineDisplayEvent[]
): TimelineDisplayEvent[] {
  return optimisticEvents.filter(
    optEvent =>
      !realEvents.some(realEvent => {
        // Match by content and timestamp (simple heuristic)
        return (
          realEvent.description === optEvent.description &&
          Math.abs(
            new Date(realEvent.eventTimestamp).getTime() -
              new Date(optEvent.eventTimestamp).getTime()
          ) < 5000
        ); // 5 second window
      })
  );
}

/**
 * What makes two feed rows the same post to a reader: who wrote it, what it
 * says, which thing it is about, and the second it was made. Rows that share
 * all four are one post written twice (an automated publisher and a person's
 * own post, or a retry), and the person sees their own post twice in a row.
 */
function sameDisplayedPost(event: TimelineDisplayEvent): string | null {
  const words = `${event.title ?? ''} ${event.description ?? ''}`.trim().replace(/\s+/g, ' ');
  if (!words) {
    return null;
  }
  const second = Math.floor(new Date(event.eventTimestamp).getTime() / 1000);
  return [event.actor?.id ?? '', event.subject?.id ?? '', second, words].join('\u0000');
}

/**
 * Drop the second sight of a post: the same row id (a page fetched twice, a
 * load-more that overlaps the first page) or the same post under two ids.
 * First occurrence wins, so the order a feed was sorted in is kept.
 */
export function dedupeTimelineEvents(events: TimelineDisplayEvent[]): TimelineDisplayEvent[] {
  const ids = new Set<string>();
  const posts = new Set<string>();
  return events.filter(event => {
    if (event.id) {
      if (ids.has(event.id)) {
        return false;
      }
      ids.add(event.id);
    }
    const post = sameDisplayedPost(event);
    if (post === null) {
      return true;
    }
    if (posts.has(post)) {
      return false;
    }
    posts.add(post);
    return true;
  });
}
