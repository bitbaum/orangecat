'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import BottomSheet from '@/components/ui/BottomSheet';
import { BlogTopicList } from './BlogTopicList';
import type { TopicUse } from './blogList';

/** Topics the sidebar shows before "Show all"; the rest are mostly used once. */
const SIDEBAR_TOPICS = 12;

interface BlogTopicsProps {
  topics: TopicUse[];
  /** Posts each topic would leave under the current search. */
  counts: Record<string, number>;
  total: number;
  selected: string | null;
  onSelect: (tag: string | null) => void;
}

/**
 * A topic with nothing under the current search is a dead end: leave it out,
 * unless it is the one chosen.
 */
function liveTopics({ topics, counts, selected }: BlogTopicsProps): TopicUse[] {
  return topics.filter(t => t.tag === selected || (counts[t.tag] ?? 0) > 0);
}

/**
 * Desktop: the topics as a vertical sidebar beside the posts. A sideways row
 * of fifty-nine chips hid most of them off the edge; a column shows every one
 * it lists. The most used come first; the long tail opens in place.
 */
export function BlogTopicSidebar(props: BlogTopicsProps) {
  const [expanded, setExpanded] = useState(false);
  const live = liveTopics(props);
  const shown = expanded ? live : live.slice(0, SIDEBAR_TOPICS);
  const chosen = live.find(t => t.tag === props.selected);
  if (chosen && !shown.includes(chosen)) {
    shown.push(chosen);
  }

  return (
    <nav aria-label="Filter by topic">
      <h2 className="mb-2 px-3 text-xs font-medium uppercase tracking-caps text-fg-tertiary">
        Topics
      </h2>
      <BlogTopicList {...props} topics={shown} />
      {live.length > SIDEBAR_TOPICS && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(e => !e)}
          className="mt-1 flex min-h-11 w-full items-center gap-1.5 rounded-md px-3 text-sm font-medium text-fg-primary hover:bg-surface-raised"
        >
          {expanded ? 'Show fewer' : `Show all ${live.length} topics`}
        </button>
      )}
    </nav>
  );
}

/**
 * Phone: one full-width control under the search says which topic is shown
 * and opens the same vertical list in a sheet, so nothing scrolls sideways.
 */
export function BlogTopicPicker(props: BlogTopicsProps) {
  const [open, setOpen] = useState(false);
  const live = liveTopics(props);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-md border border-default bg-surface-base px-4 text-left text-base"
      >
        <span className="min-w-0 truncate">
          <span className="text-fg-tertiary">Topic: </span>
          <span className="font-medium text-fg-primary">{props.selected ?? 'All posts'}</span>
        </span>
        <ChevronDown className="h-5 w-5 flex-shrink-0 text-fg-tertiary" aria-hidden />
      </button>
      <BottomSheet isOpen={open} onClose={() => setOpen(false)} title="Topics">
        <div className="px-3 pb-6">
          <BlogTopicList
            {...props}
            topics={live}
            onSelect={tag => {
              props.onSelect(tag);
              setOpen(false);
            }}
          />
        </div>
      </BottomSheet>
    </>
  );
}
