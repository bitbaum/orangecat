import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface HomeChapterHeadProps {
  /** The heading's id, which the section's aria-labelledby names. */
  id: string;
  /** Two digits: where this chapter stands on the page. */
  index: string;
  kicker: string;
  /** One sentence per entry: a sentence is never broken while it fits on a line. */
  title: readonly string[];
  lede?: ReactNode;
  /** `public` for a chapter on the near-black band, whose ink does not flip. */
  tone?: 'page' | 'public';
  className?: string;
}

/** A heading's sentences, each kept whole: the line breaks between them, not inside one. */
export function HomeSentences({ sentences }: { sentences: readonly string[] }) {
  return sentences.map((sentence, index) => (
    <span key={sentence} className="inline-block">
      {sentence}
      {index < sentences.length - 1 && '\u00a0'}
    </span>
  ));
}

/**
 * How every chapter of the home page opens: its number and name in small
 * capitals, one statement, one paragraph. One shape, so six screens read as
 * one page (fleet AGENTS.md, "One shape per kind").
 */
export function HomeChapterHead({
  id,
  index,
  kicker,
  title,
  lede,
  tone = 'page',
  className,
}: HomeChapterHeadProps) {
  const onPublic = tone === 'public';
  return (
    <header className={cn('oc-home-reveal max-w-3xl', className)}>
      <p className={cn('oc-home-kicker', onPublic ? 'text-on-public/70' : 'text-fg-secondary')}>
        <span aria-hidden="true">{index}</span>
        <span aria-hidden="true" className="oc-home-kicker-rule" />
        {kicker}
      </p>
      <h2 id={id} className={cn('oc-home-title', onPublic ? 'text-on-public' : 'text-fg-primary')}>
        <HomeSentences sentences={title} />
      </h2>
      {lede && (
        <p className={cn('oc-home-lede', onPublic ? 'text-on-public/70' : 'text-fg-secondary')}>
          {lede}
        </p>
      )}
    </header>
  );
}
