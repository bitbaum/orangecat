'use client';

import { useEffect, useRef, useState } from 'react';
import { EntityCoverPlaceholder } from '@/components/entity/EntityCoverPlaceholder';
import type { EntityType } from '@/config/entity-registry';

/**
 * A listing's picture on a profile shelf (Projects, Products, Services …).
 *
 * The same shape as a Discover card on a phone: a square at the start of a
 * row, picture or not, so a shelf of listings without photos is a list and
 * not a column of tall grey plates with a rocket in each (owner's phone,
 * 2026-11-15: one card filled the screen). From `sm` it is the row's full
 * height, as before. Without a picture it is the kind's icon, the stand-in
 * every list uses (EntityCoverPlaceholder).
 */
export function ProfileListingThumb({
  src,
  title,
  type,
}: {
  src?: string | null;
  title: string;
  type: EntityType;
}) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // A picture that failed before React was listening (server-rendered page).
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) {
      setFailed(true);
    }
  }, []);
  return (
    <div className="relative w-24 flex-shrink-0 self-stretch overflow-hidden border-r border-subtle bg-surface-raised min-h-24 sm:w-32">
      {src && !failed ? (
        // A plain <img>, as on Discover: a listing's picture comes from any
        // host its owner used, and one that fails shows the kind's icon, not
        // its alt text in a broken box.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={img}
          src={src}
          alt={title}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      ) : (
        <EntityCoverPlaceholder type={type} seed={title} />
      )}
    </div>
  );
}

/**
 * The line above a listing's title: its category and, when it is not simply
 * live, its status — words in the body rather than chips laid over a picture
 * that is now a small square.
 */
export function ProfileListingKind({
  category,
  status,
}: {
  category?: string | null;
  status?: { label: string; className: string } | null;
}) {
  if (!category && !status) {
    return null;
  }
  return (
    <p className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-secondary">
      {category && <span className="font-medium">{category}</span>}
      {status && (
        <span className={`rounded-md px-1.5 py-0.5 font-medium ${status.className}`}>
          {status.label}
        </span>
      )}
    </p>
  );
}
