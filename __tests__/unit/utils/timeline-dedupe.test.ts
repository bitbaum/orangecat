/**
 * A post a person wrote once is shown once. QA 2026-11-19: "Duplicate Cato
 * posts on /timeline and dashboard Recent activity".
 */
import { describe, expect, it } from 'vitest';
import { dedupeTimelineEvents } from '@/utils/timeline';
import { feedResponse } from '@/services/timeline/queries/feed-shape';
import type { TimelineDisplayEvent } from '@/types/timeline';

function post(over: Record<string, unknown> = {}): TimelineDisplayEvent {
  return {
    id: 'e1',
    title: 'Shipped the thing',
    description: 'It works.',
    eventTimestamp: '2026-11-19T10:00:00.400Z',
    actor: { id: 'cato', name: 'Cato', type: 'user' },
    subject: { id: 'cato', name: 'Cato', type: 'profile' },
    ...over,
  } as unknown as TimelineDisplayEvent;
}

describe('dedupeTimelineEvents', () => {
  it('keeps one of a row that arrives twice (same id)', () => {
    expect(dedupeTimelineEvents([post(), post()])).toHaveLength(1);
  });

  it('keeps one of the same post under two ids, the first in feed order', () => {
    const out = dedupeTimelineEvents([post({ id: 'a' }), post({ id: 'b' })]);
    expect(out.map(e => e.id)).toEqual(['a']);
  });

  it('keeps posts that differ in author, words, subject or second', () => {
    const out = dedupeTimelineEvents([
      post({ id: 'a' }),
      post({ id: 'b', actor: { id: 'other', name: 'Other', type: 'user' } }),
      post({ id: 'c', description: 'It works, again.' }),
      post({ id: 'd', subject: { id: 'proj', name: 'P', type: 'project' } }),
      post({ id: 'e', eventTimestamp: '2026-11-19T10:00:05.000Z' }),
    ]);
    expect(out.map(e => e.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('never merges rows with no words to compare', () => {
    const out = dedupeTimelineEvents([
      post({ id: 'a', title: '', description: '' }),
      post({ id: 'b', title: '', description: '' }),
    ]);
    expect(out).toHaveLength(2);
  });
});

describe('every feed answers without a post twice', () => {
  it('feedResponse dedupes and counts what it returns', () => {
    const feed = feedResponse([post({ id: 'a' }), post({ id: 'b' })], { page: 1, limit: 20 }, 2);
    expect(feed.events).toHaveLength(1);
    expect(feed.metadata?.totalEvents).toBe(2);
  });
});
