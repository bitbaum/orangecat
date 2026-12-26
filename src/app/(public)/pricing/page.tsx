import React from 'react';
import { Check } from 'lucide-react';
import Button from '@/components/ui/Button';
import { PublicChapter } from '@/components/layout/PublicChapter';
import { PUBLIC_PAGE_WIDTH, PublicPageHeader } from '@/components/layout/PublicPageHeader';
import {
  CAT_PLANS,
  CAT_WIRED_PROVIDERS,
  CAT_FREE_DAILY_LIMIT,
  CAT_SUPPORTER_DAILY_LIMIT,
  CAT_FRONTIER_MODELS_OR,
  getCatPlan,
  type CatPlan,
  type CatPlanId,
} from '@/config/cat-plans';
import { COMMERCE_CLOSED } from '@/config/commerce';
import { PRICING_COPY } from '@/config/landing-page';
import { PRO_DESTINATION_COPY } from '@/config/public-content';
import { ROUTES } from '@/config/routes';
import { cn } from '@/lib/utils';

export const metadata = {
  title: 'Pricing',
  description: PRICING_COPY.description,
};

/**
 * " Not open yet." after a way to get more Cat that cannot be bought today,
 * read from the plan's own status: the prose under the cards used to offer
 * Cat Credits and the Supporter pass as open while their cards said otherwise.
 */
function NotOpenYet({ plan }: { plan: CatPlanId }) {
  return getCatPlan(plan).status === 'coming-soon' ? <em> {COMMERCE_CLOSED.badge}.</em> : null;
}

/**
 * /pricing opens on what a maker asks: what does it cost to sell and get
 * paid? Nothing (PRICING_COPY). The Cat's plans follow under "More Cat".
 *
 * Honest tier card layout, rendered 1:1 from the CAT_PLANS SSOT
 * (config/cat-plans.ts): every number, status, and CTA comes from there;
 * this file owns layout only. "Pro" in the prose below refers to the FUTURE
 * managed-frontier tier — distinct from the Supporter pass, which is a plan
 * card. One warm-accent CTA, on the plan that brings a newcomer in (Free);
 * everything else is monochrome surfaces per the Loki-aligned design tier.
 * Orange used to be a card border, a "not open yet" badge, the founding band
 * and three buttons, with the warm action on Bring your own key.
 */
export default function PricingPage() {
  return (
    <div className="min-h-screen bg-surface-page">
      <div className={cn(PUBLIC_PAGE_WIDTH.wide, 'pb-12')}>
        <PublicPageHeader title={PRICING_COPY.title} lede={PRICING_COPY.lede} />

        <PublicChapter
          id="more-cat"
          title={PRICING_COPY.moreCat}
          lede={`Your Cat works from the first minute, for free. For more of it, bring your own key from ${CAT_WIRED_PROVIDERS.length} providers (${CAT_WIRED_PROVIDERS.join(', ')}). OrangeCat adds nothing to their price.`}
          className="pb-0 sm:pb-0"
        />

        {/* Plan cards */}
        {/* From lg the cards are one row, and each card is a subgrid of four
            rows, so name, price, bullets and button line up across plans. */}
        <div className="mb-16 mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-y-0">
          {CAT_PLANS.map(plan => (
            <PlanCard key={plan.id} plan={plan} />
          ))}
        </div>

        {/* Where this is going — honest about the fiat gap */}
        <PublicChapter id="where-this-is-going" title="Where this is going">
          <div className="mt-8 max-w-3xl space-y-4 text-lg text-fg-secondary">
            <p>
              {PRO_DESTINATION_COPY.before}
              <strong>{PRO_DESTINATION_COPY.emphasis}</strong>
              {PRO_DESTINATION_COPY.after}
            </p>
            <p>
              We&apos;re not there yet, and we won&apos;t pretend otherwise. OrangeCat doesn&apos;t
              have fiat payment rails — we can&apos;t bill your francs, and we can&apos;t pay the
              inference providers in fiat. So until those rails exist, there are three honest ways
              to get more:
            </p>
            <ul className="space-y-3 pl-4">
              <li>
                <strong className="text-fg-primary">Bring your own key</strong> — the real path to
                frontier models <em>today</em>. Your key, your bill, zero markup. Cat runs{' '}
                {CAT_FRONTIER_MODELS_OR} for you right now.
              </li>
              <li>
                <strong className="text-fg-primary">Cat Credits</strong> — prepaid Bitcoin balance,
                metered per message: managed frontier AI without a subscription.
                <NotOpenYet plan="credits" />
              </li>
              <li>
                <strong className="text-fg-primary">Become a Supporter</strong> — a flat monthly in
                Bitcoin for a {Math.round(CAT_SUPPORTER_DAILY_LIMIT / CAT_FREE_DAILY_LIMIT)}× daily
                cap, funding the platform AI budget — and first access the day Pro ships.
                <NotOpenYet plan="supporter" />
              </li>
            </ul>
          </div>
        </PublicChapter>

        <PublicChapter
          id="founding"
          title="Help it get there"
          lede="Anyone should be able to earn, fund and decide without asking a gatekeeper. Until we can bill in francs, you can back OrangeCat in Bitcoin and get Pro first."
          className="pb-10 sm:pb-12"
        >
          <div className="mt-8 flex flex-col gap-4 sm:flex-row">
            <Button href={ROUTES.SUPPORT} variant="primary" size="lg">
              Become a founding supporter
            </Button>
            <Button href={ROUTES.DASHBOARD.CAT} variant="outline" size="lg">
              Try Cat free
            </Button>
          </div>
        </PublicChapter>

        {/* Footer note */}
        <div className="text-sm text-fg-secondary">
          <p>
            Payments are Bitcoin/Lightning-native — no card-on-file, ever. Billing in francs and Pro
            are planned and have no date: see{' '}
            <a className="underline" href={`${ROUTES.ROADMAP}#step-fiat-billing`}>
              billing in francs
            </a>{' '}
            and{' '}
            <a className="underline" href={`${ROUTES.ROADMAP}#step-pro`}>
              Pro
            </a>{' '}
            on the roadmap. Founding supporters come first.
          </p>
        </div>
      </div>
    </div>
  );
}

function PlanCard({ plan }: { plan: CatPlan }) {
  const isComingSoon = plan.status === 'coming-soon';
  const hasBadge = !!plan.badge;

  return (
    <div className="relative flex flex-col rounded-lg border border-default bg-surface-base p-6 shadow-sm lg:row-span-4 lg:grid lg:grid-rows-subgrid lg:gap-0">
      {hasBadge && (
        <span className="absolute -top-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-default bg-surface-raised px-3 py-1 text-xs font-medium uppercase tracking-caps text-fg-secondary">
          {plan.status === 'available' && (
            <span className="h-1.5 w-1.5 rounded-full bg-status-positive" aria-hidden="true" />
          )}
          {plan.badge}
        </span>
      )}

      <div className="mb-4">
        <h3 className="font-heading text-2xl font-bold tracking-display text-fg-primary">
          {plan.name}
        </h3>
        <p className="mt-1 text-sm text-fg-secondary">{plan.tagline}</p>
      </div>

      <div className="mb-6">
        <p className="text-lg font-semibold text-fg-primary">{plan.priceCopy}</p>
      </div>

      <ul className="mb-8 flex-1 space-y-3">
        {plan.bullets.map(bullet => (
          <li key={bullet} className="flex items-start gap-2 text-sm text-fg-primary">
            <Check
              className={cn(
                'mt-0.5 h-4 w-4 flex-shrink-0',
                isComingSoon ? 'text-fg-secondary' : 'text-status-positive'
              )}
              aria-hidden="true"
            />
            <span>{bullet}</span>
          </li>
        ))}
      </ul>

      <Button href={plan.cta.href} variant={plan.cta.variant} size="md" className="w-full">
        {plan.cta.label}
      </Button>
    </div>
  );
}
