'use client';

import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { TopicUse } from './blogList';

/** Topics shown in the row; the rest wait behind "All topics". */
const ROW_TOPICS = 6;

interface BlogTopicsProps {
  topics: TopicUse[];
  /** Posts each topic would leave under the current search. */
  counts: Record<string, number>;
  selected: string | null;
  onSelect: (tag: string | null) => void;
}

/**
 * The topic filter. The blog has dozens of topics, most used once; one
 * sideways row of all of them hid nearly every topic off the edge of the
 * screen. The row holds the most used few (and the chosen one, wherever it
 * ranks); the full index opens below it on request, from a toggle second in
 * the row so a phone shows it without scrolling. The chips are Discover's,
 * so a filter looks the same wherever a reader meets one.
 */
export function BlogTopics({ topics, counts, selected, onSelect }: BlogTopicsProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  // A topic with nothing under the current search is a dead end; leave it out
  // unless it is the one chosen.
  const live = topics.filter(t => t.tag === selected || (counts[t.tag] ?? 0) > 0);
  const row = live.slice(0, ROW_TOPICS);
  const chosen = live.find(t => t.tag === selected);
  if (chosen && !row.includes(chosen)) {
    row.push(chosen);
  }

  const pick = (tag: string | null) => {
    onSelect(tag);
    setOpen(false);
  };

  return (
    <div>
      <div role="group" aria-label="Topics" className="oc-discover-chips mt-0">
        <button
          type="button"
          aria-pressed={selected === null}
          onClick={() => pick(null)}
          className={cn('oc-discover-chip', selected === null && 'oc-discover-chip-active')}
        >
          All posts
        </button>
        {live.length > row.length && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen(o => !o)}
            className="oc-discover-chip"
          >
            Topics
            <ChevronDown
              className={cn('h-4 w-4 transition-transform', open && 'rotate-180')}
              aria-hidden
            />
          </button>
        )}
        {row.map(({ tag }) => (
          <button
            key={tag}
            type="button"
            aria-pressed={selected === tag}
            onClick={() => pick(selected === tag ? null : tag)}
            className={cn('oc-discover-chip', selected === tag && 'oc-discover-chip-active')}
          >
            {tag}
            <span className="oc-discover-chip-count">{counts[tag] ?? 0}</span>
          </button>
        ))}
      </div>

      {open && (
        <ul
          id={panelId}
          aria-label="All topics"
          className="mt-3 grid grid-cols-1 gap-x-6 rounded-lg border border-subtle bg-surface-base p-2 sm:grid-cols-2 lg:grid-cols-4"
        >
          {live.map(({ tag }) => (
            <li key={tag}>
              <button
                type="button"
                aria-pressed={selected === tag}
                onClick={() => pick(selected === tag ? null : tag)}
                className={cn(
                  'flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-3 text-left text-sm transition-colors',
                  selected === tag
                    ? 'bg-fg-primary font-medium text-fg-inverted'
                    : 'text-fg-secondary hover:bg-surface-raised hover:text-fg-primary'
                )}
              >
                <span className="truncate">{tag}</span>
                <span className="font-mono text-xs tabular-nums">{counts[tag] ?? 0}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
