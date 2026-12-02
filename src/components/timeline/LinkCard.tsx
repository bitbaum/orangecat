'use client';

import Link from '@/components/ui/Link';
import { ArrowRight } from 'lucide-react';
import { TIMELINE_SURFACE } from '@/config/timeline';
import type { LinkCardData } from '@/lib/unfurl/link-card';

/**
 * The one card a post shows for an OrangeCat page: the ARTICLE card a publish
 * post has always shown, and the same frame for anything else of ours a post
 * links to — a project, a product, a profile, a pay link, another post.
 * One shape for every kind: the kind, the title, one line, what tapping does;
 * a cover picture across the top when the page has one, a face beside the
 * kind when the page is a person.
 */
export function LinkCard({ card }: { card: LinkCardData }) {
  const cover = card.image && !card.round ? card.image : null;
  const face = card.image && card.round ? card.image : null;

  return (
    <Link
      href={card.href}
      onClick={e => e.stopPropagation()}
      data-link-card={card.kind}
      className={`group/card block overflow-hidden ${TIMELINE_SURFACE.panel} transition-colors hover:border-default`}
    >
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element -- covers are free-form user URLs (any host); next/image would throw outside images.remotePatterns
        <img
          src={cover}
          alt=""
          loading="lazy"
          className="aspect-[1.91/1] w-full border-b border-subtle object-cover"
        />
      )}
      <span className="block p-3 sm:p-4">
        <span className="flex min-w-0 items-center gap-2">
          {face && (
            // eslint-disable-next-line @next/next/no-img-element -- avatar_url is a free-form user URL (any host)
            <img src={face} alt="" loading="lazy" className="h-6 w-6 rounded-full object-cover" />
          )}
          <span className="truncate text-xs font-medium uppercase tracking-caps text-fg-tertiary">
            {card.label}
            {card.byline ? (
              <span className="normal-case tracking-normal"> · {card.byline}</span>
            ) : null}
          </span>
        </span>
        <span className="mt-1 block text-lg font-semibold leading-snug text-fg-primary group-hover/card:underline">
          {card.title}
        </span>
        {card.line && (
          <span className="mt-1 line-clamp-2 text-sm text-fg-secondary">{card.line}</span>
        )}
        <span className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-fg-primary">
          {card.action}
          <ArrowRight
            className="h-3.5 w-3.5 transition-transform group-hover/card:translate-x-0.5"
            aria-hidden="true"
          />
        </span>
      </span>
    </Link>
  );
}

/** The card's place while it loads: the same frame, so the post does not jump. */
export function LinkCardSkeleton() {
  return (
    <span aria-hidden="true" className={`block animate-pulse ${TIMELINE_SURFACE.panel} p-3 sm:p-4`}>
      <span className="block h-3 w-16 rounded bg-surface-raised" />
      <span className="mt-2 block h-5 w-3/4 rounded bg-surface-raised" />
      <span className="mt-2 block h-4 w-full rounded bg-surface-raised" />
    </span>
  );
}
