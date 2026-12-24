import { ImageIcon } from 'lucide-react';
import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import { cn } from '@/lib/utils';

/** How many cover tones there are: `.oc-cover-1` … in globals.css. */
export const COVER_TONES = 6;

/**
 * The tone a title picks, 1 to COVER_TONES. The same title always picks the
 * same one, on every list and every visit, so a listing keeps its look the
 * way it would keep a photo.
 */
export function coverTone(seed: string): number {
  let hash = 0;
  for (const char of seed.trim().toLowerCase()) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  }
  return (hash % COVER_TONES) + 1;
}

/**
 * What stands where a picture would be: the kind's own icon on a cover drawn
 * for this listing. One shape for every kind and every list (Discover,
 * search, the dashboard, a profile's shelves), so a listing without a photo
 * reads as a service or a loan at a glance.
 *
 * The cover is two soft lights in a tone the title picks (`coverTone`). Most
 * listings have no photo, and a shelf of them was a row of identical grey
 * plates; with a tone each, the shelf has faces, and a listing is recognised
 * again on its own page. The tones are tokens (globals.css, `--cover-*`).
 *
 * It fills its parent, which sets the size and the aspect ratio.
 */
export function EntityCoverPlaceholder({
  type,
  seed,
  className,
}: {
  /** The kind; without one (a list that mixes kinds) the plain picture mark. */
  type?: EntityType | null;
  /** The listing's title: picks its tone. Without one, the first tone. */
  seed?: string | null;
  className?: string;
}) {
  const Icon = type ? ENTITY_REGISTRY[type].icon : ImageIcon;
  return (
    <span
      aria-hidden
      className={cn(
        'oc-cover flex h-full w-full items-center justify-center',
        `oc-cover-${seed ? coverTone(seed) : 1}`,
        className
      )}
    >
      <span className="oc-cover-mark">
        <Icon className="h-6 w-6" strokeWidth={1.5} />
      </span>
    </span>
  );
}
