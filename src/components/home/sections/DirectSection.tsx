import { ArrowRight } from 'lucide-react';
import Link from '@/components/ui/Link';
import { HomeChapterHead } from '@/components/home/HomeChapterHead';
import { HOME_COPY } from '@/config/home';
import { ROUTES } from '@/config/routes';

const { direct } = HOME_COPY;

/**
 * How money moves here: from the person paying to the owner's wallet, with
 * nothing in between. The drawing is that sentence: two ends, one line, and
 * a payment crossing it. The three figures under it are read from the fee
 * and rail configs (config/home.ts), so none is typed on this page.
 */
export default function DirectSection() {
  return (
    <section
      aria-labelledby="direct-heading"
      className="oc-home-chapter oc-home-chapter-public bg-surface-public text-on-public"
    >
      <div className="oc-home-shell">
        <HomeChapterHead
          id="direct-heading"
          index="02"
          kicker={direct.kicker}
          title={direct.title}
          lede={direct.lede}
          tone="public"
        />

        <div className="oc-home-reveal oc-home-wire" role="img" aria-label={direct.between}>
          <span className="oc-home-wire-end">{direct.from}</span>
          <span className="oc-home-wire-line" aria-hidden="true">
            <span className="oc-home-wire-payment" />
          </span>
          <span className="oc-home-wire-end">{direct.to}</span>
          <span className="oc-home-wire-note" aria-hidden="true">
            {direct.between}
          </span>
        </div>

        <dl className="oc-home-reveal oc-home-figures">
          {direct.figures.map(item => (
            <div key={item.label} className="oc-home-figure">
              <dt className="oc-home-figure-label">{item.label}</dt>
              <dd className="oc-home-figure-number">{item.figure}</dd>
            </div>
          ))}
        </dl>

        <div className="oc-home-reveal mt-10 flex flex-col gap-4 sm:mt-12 sm:flex-row sm:items-center sm:justify-between">
          <p className="mb-0 max-w-2xl text-base text-on-public/70 sm:text-lg">{direct.rails}</p>
          <Link href={ROUTES.HOW_IT_WORKS} className="oc-home-more text-on-public">
            {direct.more}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
