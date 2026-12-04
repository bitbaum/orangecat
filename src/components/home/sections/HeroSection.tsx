import { ArrowDown, ArrowRight } from 'lucide-react';
import Button from '@/components/ui/Button';
import { HomeHorizon } from '@/components/home/HomeHorizon';
import { APP_KICKER } from '@/config/brand';
import { HOME_COPY } from '@/config/home';
import { CTA_LABELS, HERO_COPY } from '@/config/landing-page';
import { ROUTES } from '@/config/routes';

/** The Cat chapter's anchor: the hero's second action scrolls to it. */
export const HOME_CAT_ANCHOR = 'cat';

/**
 * The first screen: the promise over the mark's horizon, and two ways on.
 *
 * It fills the window under the header and holds four things: what this is
 * (the kicker), the promise, how it comes true, and the actions. The warm one
 * opens the register form; the quiet one goes down this page to the Cat,
 * where a visitor gets a real answer before any account. Three facts close
 * the screen, each a thing the product does today.
 *
 * The fold used to be a form asking for a pay-link name above a mock of the
 * page it would make: a newcomer was asked to choose an address before being
 * told what the place is (2026-12-03 owner review). All copy comes from
 * HERO_COPY, whose statement is the brand promise (config/brand.ts), and
 * HOME_COPY; this file arranges, it does not write.
 */
export default function HeroSection() {
  return (
    <section
      className="oc-home-hero bg-surface-public text-on-public"
      aria-labelledby="hero-heading"
    >
      <div className="oc-home-hero-sky" aria-hidden="true">
        <HomeHorizon className="oc-home-hero-disc" />
      </div>

      <div className="oc-home-hero-body">
        <p className="oc-home-kicker oc-home-rise text-on-public/70">
          <span aria-hidden="true" className="oc-home-kicker-rule" />
          {APP_KICKER}
        </p>
        <h1 id="hero-heading" className="oc-home-display oc-home-rise">
          {HERO_COPY.headline}
        </h1>
        <p className="oc-home-hero-lede oc-home-rise">{HERO_COPY.lede}</p>
        <div className="oc-home-rise mt-8 flex flex-col gap-3 sm:mt-10 sm:flex-row">
          <Button href={ROUTES.AUTH_REGISTER} variant="accent" size="xl">
            {CTA_LABELS.primaryAction}
            <ArrowRight className="ml-2 h-5 w-5" aria-hidden="true" />
          </Button>
          <Button
            href={`#${HOME_CAT_ANCHOR}`}
            variant="outline"
            size="xl"
            className="border-on-public/40 bg-transparent text-on-public hover:bg-on-public/10 hover:text-on-public"
          >
            {HERO_COPY.askFirst}
            <ArrowDown className="ml-2 h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <dl className="oc-home-facts oc-home-rise">
        {HOME_COPY.facts.map(fact => (
          <div key={fact.label} className="oc-home-fact">
            <dt className="oc-home-fact-label">{fact.label}</dt>
            <dd className="oc-home-fact-figure">{fact.figure}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
