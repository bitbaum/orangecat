import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface PublicChapterProps {
  /** The section's id; its heading is `${id}-heading`. */
  id: string;
  title: ReactNode;
  lede?: ReactNode;
  children?: ReactNode;
  className?: string;
}

/**
 * One chapter of a public page: a statement, a line under it, then its
 * content. How it works, About and Pricing each drew their own section heads, in three sizes and two alignments.
 */
export function PublicChapter({ id, title, lede, children, className }: PublicChapterProps) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={cn('oc-chapter', className)}>
      <h2 id={`${id}-heading`} className="oc-chapter-title">
        {title}
      </h2>
      {lede ? <p className="oc-chapter-lede">{lede}</p> : null}
      {children}
    </section>
  );
}

interface PublicPointsProps {
  points: readonly { title: string; line: ReactNode }[];
  /** Number them when the order is the message. */
  ordered?: boolean;
}

/** Statements in ruled rows: the name on the left, what it means on the right. */
export function PublicPoints({ points, ordered }: PublicPointsProps) {
  const List = ordered ? 'ol' : 'ul';
  return (
    <List className="oc-ruled">
      {points.map((point, index) => (
        <li
          key={point.title}
          className="grid gap-x-8 gap-y-2 py-6 sm:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] sm:py-8"
        >
          <h3 className="oc-ruled-title flex items-baseline gap-4">
            {ordered && (
              <span aria-hidden="true" className="font-mono text-sm font-medium text-fg-tertiary">
                {String(index + 1).padStart(2, '0')}
              </span>
            )}
            {point.title}
          </h3>
          <p className="mb-0 max-w-2xl text-base leading-relaxed text-fg-secondary sm:text-lg">
            {point.line}
          </p>
        </li>
      ))}
    </List>
  );
}
