/**
 * Timeline Event Enrichment
 *
 * Enriches timeline events with actor, subject, and target information.
 *
 * Previously a classic N+1: each event triggered up to three sequential
 * `.single()` lookups (actor + subject + target). For a 20-event timeline
 * that meant up to 60 serial round-trips. Now we collect every distinct
 * id up front, batch them by table, then build O(1) lookup maps used by
 * the synchronous mapping step. Worst case is 3 batched queries total.
 */

import { fromTable } from '@/lib/supabase/untyped';
import supabase from '@/lib/supabase/browser';
import { DATABASE_TABLES } from '@/config/database-tables';
import { getTableName, isValidEntityType, ENTITY_REGISTRY } from '@/config/entity-registry';
import { logger } from '@/utils/logger';
import { getCurrentUserId } from './social-shared';
import { fetchReactionState, EMPTY_REACTION_STATE, type ReactionState } from './reaction-state';
import type {
  TimelineDisplayEvent,
  TimelineActorType,
  TimelineSubjectType,
  TimelineEventDb,
} from '@/types/timeline';
import {
  mapDbEventToTimelineEvent,
  getEventIcon,
  getEventDisplayType,
  formatAmount,
  getTimeAgo,
  isEventRecent,
} from '../formatters';

interface ProfileRow {
  id: string;
  name: string | null;
  username: string | null;
  avatar_url: string | null;
}

interface ProjectRow {
  id: string;
  title: string | null;
}

type ActorInfo = {
  id: string;
  name: string;
  username?: string;
  avatar?: string;
  type: TimelineActorType;
};

type SubjectInfo = {
  id: string;
  name: string;
  type: TimelineSubjectType;
  url?: string;
};

/**
 * Get actor information for a single id. Retained for callers that
 * resolve one actor at a time (e.g., notification copy). Hot paths
 * (timeline enrichment) should use the batched version below.
 */
export async function getActorInfo(actorId: string): Promise<ActorInfo> {
  const { data: profile } = await fromTable(supabase, DATABASE_TABLES.PROFILES)
    .select('id, name, username, avatar_url')
    .eq('id', actorId)
    .maybeSingle();
  return profileRowToActor(actorId, profile as ProfileRow | null);
}

/**
 * Get subject information for a single (type, id). Same one-off shape as
 * getActorInfo; prefer the batch helpers in hot paths.
 */
export async function getSubjectInfo(type: TimelineSubjectType, id: string): Promise<SubjectInfo> {
  switch (type) {
    case 'project': {
      const { data: project } = await fromTable(supabase, getTableName('project'))
        .select('id, title')
        .eq('id', id)
        .maybeSingle();
      return projectRowToSubject(id, project as ProjectRow | null);
    }
    case 'profile': {
      const { data: profile } = await fromTable(supabase, DATABASE_TABLES.PROFILES)
        .select('id, name, username')
        .eq('id', id)
        .maybeSingle();
      return profileRowToSubject(id, profile as ProfileRow | null);
    }
    default:
      return entitySubject(type, id);
  }
}

/**
 * What a post is about when it is neither a person nor a project: named by its
 * kind, and linked to its page. The post's own card reads the rest.
 */
export function entitySubject(type: TimelineSubjectType, id: string): SubjectInfo {
  if (!isValidEntityType(type)) {
    return { id, name: `Unknown ${type}`, type };
  }
  const { name, publicBasePath } = ENTITY_REGISTRY[type];
  return { id, name, type, url: `${publicBasePath}/${id}` };
}

function profileRowToActor(id: string, profile: ProfileRow | null): ActorInfo {
  return {
    id,
    name: profile?.name || profile?.username || 'Unknown User',
    username: profile?.username ?? undefined,
    avatar: profile?.avatar_url ?? undefined,
    type: 'user',
  };
}

function projectRowToSubject(id: string, project: ProjectRow | null): SubjectInfo {
  return {
    id,
    name: project?.title || 'Unknown Project',
    type: 'project',
    url: `${ENTITY_REGISTRY['project'].publicBasePath}/${id}`,
  };
}

function profileRowToSubject(id: string, profile: ProfileRow | null): SubjectInfo {
  return {
    id,
    name: profile?.name || profile?.username || 'Unknown User',
    type: 'profile',
    url: `/profiles/${profile?.username || id}`,
  };
}

/**
 * Enrich events for display — batch version. Collects every distinct
 * profileId + projectId across the batch, fetches each set in a single
 * `.in('id', ids)` query, then resolves actor/subject/target via map
 * lookups. A fixed number of queries regardless of batch size.
 *
 * Reaction state is resolved here, and here only, because every read path
 * already goes through this function. It used to be each caller's job and no
 * caller did it: eventQueries hardcoded `likesCount: 0`, userFeeds read a
 * `like_count` column off `timeline_events` that has never existed, and both
 * were wrong in the same direction — a like was stored and then read back as
 * zero everywhere. Anything that wants a post now gets its counters with it.
 */
export async function enrichEventsForDisplay(events: unknown[]): Promise<TimelineDisplayEvent[]> {
  const timelineEvents = events.map(e => mapDbEventToTimelineEvent(e as TimelineEventDb));

  // Collect distinct ids per kind. `subject`/`target` can be either a
  // project or a profile depending on its type field.
  const profileIds = new Set<string>();
  const projectIds = new Set<string>();
  for (const ev of timelineEvents) {
    profileIds.add(ev.actorId);
    if (ev.subjectId) {
      if (ev.subjectType === 'project') {
        projectIds.add(ev.subjectId);
      } else if (ev.subjectType === 'profile') {
        profileIds.add(ev.subjectId);
      }
    }
    if (ev.targetId && ev.targetType) {
      if (ev.targetType === 'project') {
        projectIds.add(ev.targetId);
      } else if (ev.targetType === 'profile') {
        profileIds.add(ev.targetId);
      }
    }
  }

  // A repost's original author rides the same profile batch — see
  // applyLiveOriginalAuthors.
  for (const id of originalActorIds(timelineEvents)) {
    profileIds.add(id);
  }

  // One round-trip per kind, in parallel.
  const [profilesById, projectsById, reactionsByEvent] = await Promise.all([
    fetchProfilesById(Array.from(profileIds)),
    fetchProjectsById(Array.from(projectIds)),
    fetchReactionStateFor(timelineEvents.map(ev => ev.id)),
  ]);

  const resolveSubject = (type: TimelineSubjectType, id: string): SubjectInfo => {
    if (type === 'project') {
      return projectRowToSubject(id, projectsById.get(id) ?? null);
    }
    if (type === 'profile') {
      return profileRowToSubject(id, profilesById.get(id) ?? null);
    }
    return entitySubject(type, id);
  };

  return timelineEvents.map(rawEvent => {
    const timelineEvent = applyLiveOriginalAuthor(rawEvent, profilesById);
    const actor = profileRowToActor(
      timelineEvent.actorId,
      profilesById.get(timelineEvent.actorId) ?? null
    );
    const subject = timelineEvent.subjectId
      ? resolveSubject(timelineEvent.subjectType, timelineEvent.subjectId)
      : undefined;
    const target =
      timelineEvent.targetId && timelineEvent.targetType
        ? resolveSubject(timelineEvent.targetType, timelineEvent.targetId)
        : undefined;

    return {
      ...timelineEvent,
      icon: getEventIcon(timelineEvent.eventType),
      displayType: getEventDisplayType(timelineEvent.eventType),
      displaySubtype: timelineEvent.eventSubtype,
      actor,
      subject,
      target,
      formattedAmount: formatAmount(timelineEvent),
      timeAgo: getTimeAgo(timelineEvent.eventTimestamp),
      isRecent: isEventRecent(timelineEvent.eventTimestamp),
      ...(reactionsByEvent.get(timelineEvent.id) ?? EMPTY_REACTION_STATE),
    } as TimelineDisplayEvent;
  });
}

type WithRepostMetadata = { metadata?: Record<string, unknown> | object | null };

function originalActorIds(events: WithRepostMetadata[]): string[] {
  const ids = new Set<string>();
  for (const ev of events) {
    const id = (ev.metadata as { original_actor_id?: unknown } | null | undefined)
      ?.original_actor_id;
    if (typeof id === 'string' && id) {
      ids.add(id);
    }
  }
  return Array.from(ids);
}

/**
 * A repost stores its original author's name and avatar AS THEY WERE when it
 * was reposted. Read back verbatim, that snapshot never moves: after an avatar
 * change, the post and its reposts showed different pictures side by side. The
 * live profile wins; the snapshot is only the fallback for a profile that is
 * gone.
 */
function applyLiveOriginalAuthor<T extends WithRepostMetadata>(
  event: T,
  profilesById: Map<string, ProfileRow>
): T {
  const metadata = event.metadata as Record<string, unknown> | null | undefined;
  const id = metadata?.original_actor_id;
  const live = typeof id === 'string' ? profilesById.get(id) : undefined;
  if (!metadata || !live) {
    return event;
  }
  return {
    ...event,
    metadata: {
      ...metadata,
      original_actor_name: live.name || live.username || metadata.original_actor_name,
      original_actor_username: live.username ?? metadata.original_actor_username,
      original_actor_avatar: live.avatar_url,
    },
  };
}

/**
 * The same for events built outside enrichEventsForDisplay (the thread RPC).
 * One query, and only when there is a repost to resolve.
 */
export async function attachLiveOriginalAuthors<T extends WithRepostMetadata>(
  events: T[]
): Promise<T[]> {
  const ids = originalActorIds(events);
  if (ids.length === 0) {
    return events;
  }
  try {
    const profilesById = await fetchProfilesById(ids);
    return events.map(ev => applyLiveOriginalAuthor(ev, profilesById));
  } catch (error) {
    // The snapshot is still a usable picture; a stale avatar beats no thread.
    logger.error('Could not resolve live repost authors', error, 'Timeline');
    return events;
  }
}

/**
 * Reaction state must never be the reason a feed fails to render. A post
 * without its counters is a small loss; a blank timeline is a total one.
 */
async function fetchReactionStateFor(eventIds: string[]) {
  try {
    const userId = await getCurrentUserId();
    return await fetchReactionState(eventIds, userId);
  } catch (error) {
    logger.error('Could not resolve reaction state for feed', error, 'Timeline');
    return new Map<string, ReactionState>();
  }
}

async function fetchProfilesById(ids: string[]): Promise<Map<string, ProfileRow>> {
  if (ids.length === 0) {
    return new Map();
  }

  const { data } = await fromTable(supabase, DATABASE_TABLES.PROFILES)
    .select('id, name, username, avatar_url')
    .in('id', ids);
  const map = new Map<string, ProfileRow>();
  for (const row of (data || []) as ProfileRow[]) {
    if (row?.id) {
      map.set(row.id, row);
    }
  }
  return map;
}

async function fetchProjectsById(ids: string[]): Promise<Map<string, ProjectRow>> {
  if (ids.length === 0) {
    return new Map();
  }

  const { data } = await fromTable(supabase, getTableName('project'))
    .select('id, title')
    .in('id', ids);
  const map = new Map<string, ProjectRow>();
  for (const row of (data || []) as ProjectRow[]) {
    if (row?.id) {
      map.set(row.id, row);
    }
  }
  return map;
}
