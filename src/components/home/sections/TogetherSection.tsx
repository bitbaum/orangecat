import { HomeChapterHead } from '@/components/home/HomeChapterHead';
import { HomeRing } from '@/components/home/HomeRing';
import Link from '@/components/ui/Link';
import { PublicLinkList } from '@/components/layout/PublicLinkList';
import { HOME_COPY } from '@/config/home';

const { together } = HOME_COPY;

/**
 * What people can do with money when there are several of them. The page spoke
 * to one person selling something; half of what OrangeCat does needs at least
 * two. Each row opens the thing itself.
 */
export default function TogetherSection() {
  return (
    <section aria-labelledby="together-heading" className="oc-home-chapter bg-surface-page">
      <div className="oc-home-shell">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-16">
          <HomeChapterHead
            id="together-heading"
            index="03"
            kicker={together.kicker}
            title={together.title}
            lede={together.lede}
          />
          <div className="oc-home-reveal text-fg-primary">
            <HomeRing label={together.drawing} />
          </div>
        </div>
        <div className="oc-home-reveal">
          <PublicLinkList rows={together.ways} />
          <p className="mb-0 mt-8">
            <Link
              href={together.more.href}
              className="oc-text-link inline-flex min-h-11 items-center"
            >
              {together.more.label}
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
