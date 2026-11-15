'use client';

import { cn } from '@/lib/utils';
import type { TopicUse } from './blogList';

interface BlogTopicListProps {
  topics: TopicUse[];
  /** Posts each topic would leave under the current search. */
  counts: Record<string, number>;
  /** Posts the search leaves with no topic chosen, for the "All posts" row. */
  total: number;
  selected: string | null;
  onSelect: (tag: string | null) => void;
}

/**
 * The topics as one vertical list: "All posts", then each topic with how many
 * posts it holds. The same list sits in the desktop sidebar and in the phone's
 * sheet, so a reader meets one filter in one shape.
 */
export function BlogTopicList({ topics, counts, total, selected, onSelect }: BlogTopicListProps) {
  const row = (tag: string | null, label: string, count: number) => {
    const active = selected === tag;
    return (
      <li key={tag ?? 'all'}>
        <button
          type="button"
          aria-pressed={active}
          onClick={() => onSelect(tag)}
          className={cn(
            'flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-3 text-left text-sm transition-colors',
            active
              ? 'bg-fg-primary font-medium text-fg-inverted'
              : 'text-fg-secondary hover:bg-surface-raised hover:text-fg-primary'
          )}
        >
          <span className="truncate">{label}</span>
          <span className="font-mono text-xs tabular-nums">{count}</span>
        </button>
      </li>
    );
  };

  return (
    <ul aria-label="Topics" className="space-y-0.5">
      {row(null, 'All posts', total)}
      {topics.map(({ tag }) => row(tag, tag, counts[tag] ?? 0))}
    </ul>
  );
}
