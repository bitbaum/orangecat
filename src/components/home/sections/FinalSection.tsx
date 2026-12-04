import { ArrowRight } from 'lucide-react';
import Button from '@/components/ui/Button';
import Link from '@/components/ui/Link';
import { HomeSentences } from '@/components/home/HomeChapterHead';
import { BrandMarkIcon } from '@/components/shell/BrandMarkIcon';
import { HOME_COPY } from '@/config/home';
import { CTA_LABELS } from '@/config/landing-page';
import { ROUTES } from '@/config/routes';

const { final } = HOME_COPY;

/**
 * The last screen: what it costs, and the one start action.
 *
 * The same action as the hero and the header, under the same name
 * (CTA_LABELS.primaryAction), so a visitor who read the whole page ends where
 * one who read a single screen began. The quiet link beside it is the map of
 * everything a person can do, for the reader who is not ready yet. The
 * screen stands on the studio's chevron floor (globals.css, `.oc-home-floor`),
 * the one bitbaum's own site is built on, so the family is seen to be one.
 */
export default function FinalSection() {
  return (
    <section
      aria-labelledby="final-heading"
      className="oc-home-final bg-surface-public text-on-public"
    >
      <div className="oc-home-floor" aria-hidden="true" />
      <div className="oc-home-reveal mx-auto flex max-w-4xl flex-col items-center px-4 text-center sm:px-6">
        <BrandMarkIcon size={72} animated className="text-on-public" />
        <h2 id="final-heading" className="oc-home-display mt-8">
          <HomeSentences sentences={final.title} />
        </h2>
        <p className="oc-home-hero-lede mx-auto">{final.lede}</p>
        <div className="mt-8 flex w-full flex-col items-center gap-3 sm:mt-10 sm:w-auto sm:flex-row sm:gap-6">
          <Button
            href={ROUTES.AUTH_REGISTER}
            variant="accent"
            size="xl"
            className="w-full sm:w-auto"
          >
            {CTA_LABELS.primaryAction}
            <ArrowRight className="ml-2 h-5 w-5" aria-hidden="true" />
          </Button>
          <Link href={ROUTES.WHAT_YOU_CAN_DO} className="oc-home-more text-on-public">
            {final.second}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
