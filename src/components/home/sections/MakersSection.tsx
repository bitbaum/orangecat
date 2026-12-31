import Link from '@/components/ui/Link';
import { ArrowRight } from 'lucide-react';
import { DiscoverRailTrack } from '@/components/discover/DiscoverRail';
import { HomeChapterHead } from '@/components/home/HomeChapterHead';
import { HOME_COPY } from '@/config/home';
import { HOME_MAKERS_COPY } from '@/config/landing-page';
import { ROUTES } from '@/config/routes';
import { loadJustListed } from '@/services/discover/view';

/**
 * "Made on OrangeCat": what people have listed lately. With a picture first,
 * at most two of one seller, never an event that is over.
 *
 * The proof the hero cannot give on its own. This place used to hold three
 * small counts and then the studio's own product grid (letter plates,
 * internal descriptions), which showed a company's portfolio where a visitor
 * was looking for makers; the studio is on /ecosystem. These are Discover's
 * "Just listed" rows, the same cached query with the same fixture filters,
 * in Discover's own cards, each a link to the page a buyer sees. Nothing is
 * typed here: no listing, no person, no number. With nothing to show (or the
 * read failing) the section is absent, never padded.
 */
export default async function MakersSection() {
  const hits = await loadJustListed();
  if (hits.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="makers-heading" className="oc-home-chapter bg-surface-page">
      <div className="oc-home-shell">
        <div className="mb-8 flex flex-col gap-4 sm:mb-10 sm:flex-row sm:items-end sm:justify-between">
          <HomeChapterHead
            id="makers-heading"
            index="05"
            kicker={HOME_COPY.makers.kicker}
            title={[HOME_MAKERS_COPY.title]}
            lede={HOME_MAKERS_COPY.subtitle}
          />
          <Link href={ROUTES.DISCOVER} className="oc-home-more shrink-0 text-fg-primary">
            {HOME_MAKERS_COPY.seeAll}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <DiscoverRailTrack hits={hits} />
      </div>
    </section>
  );
}
