import type { ReactNode } from 'react';

import { HomeHorizon } from '@/components/home/HomeHorizon';
import { cn } from '@/lib/utils';

import { PageHeading } from './PageHeading';

/**
 * The two content widths a public page may use. A page picks one for its
 * whole body, so moving between sibling pages does not move the column.
 *
 * - `reading`: a document read top to bottom (legal, whitepaper, changelog).
 * - `wide`: a page of cards, grids or tables.
 */
export const PUBLIC_PAGE_WIDTH = {
  reading: 'mx-auto w-full max-w-3xl px-4 sm:px-6 lg:px-8',
  wide: 'mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8',
} as const;

interface PublicPageHeaderProps {
  title: ReactNode;
  /** One or two sentences that say what the page is for. */
  lede?: ReactNode;
  /** A short label above the title naming the kind of page ("Building in public"). */
  eyebrow?: ReactNode;
  /** Small print under the lede: a date, a version. */
  meta?: ReactNode;
  /** Buttons or a short form that belong to the title, under the lede. */
  children?: ReactNode;
  className?: string;
}

/**
 * The one header every public page opens with (fleet rule "One shape per
 * kind": siblings share one frame): the home page's near-black band and its
 * rings, with the title in the home page's voice, starting at the left.
 *
 * The band is near-black in both themes, so everything inside is `dark`: the
 * tokens flip for the header alone, and a button or a form put in it by a page
 * needs no colours of its own.
 *
 * It sets no horizontal padding or outer width. Put it inside the page's
 * container (`PUBLIC_PAGE_WIDTH`), and give that container no top padding:
 * the space above the title and below the band belongs to this component.
 */
export function PublicPageHeader({
  title,
  lede,
  eyebrow,
  meta,
  children,
  className,
}: PublicPageHeaderProps) {
  return (
    <header className={cn('oc-masthead dark', className)}>
      <div className="oc-masthead-band" aria-hidden="true">
        <HomeHorizon className="oc-masthead-disc" />
      </div>
      {eyebrow ? (
        <p className="oc-home-kicker mb-5 text-fg-secondary">
          <span aria-hidden="true" className="oc-home-kicker-rule" />
          {eyebrow}
        </p>
      ) : null}
      <PageHeading size="display">{title}</PageHeading>
      {lede ? (
        <p className="mb-0 mt-6 max-w-2xl text-pretty text-lg leading-snug text-fg-secondary sm:text-xl sm:leading-snug">
          {lede}
        </p>
      ) : null}
      {meta ? <p className="mb-0 mt-4 text-sm text-fg-secondary">{meta}</p> : null}
      {children ? <div className="mt-8">{children}</div> : null}
    </header>
  );
}
