import Link from '@/components/ui/Link';
import { ArrowRight, Bitcoin, KeyRound, Check } from 'lucide-react';
import Button from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import { CAT_FRONTIER_MODELS_OR } from '@/config/cat-plans';
import { PRO_DESTINATION_COPY } from '@/config/public-content';
import { FoundingSupporterDonation } from '@/components/support/FoundingSupporterDonation';
import {
  ECOSYSTEM,
  ECOSYSTEM_LINKS,
  ECOSYSTEM_PILLARS,
  ECOSYSTEM_STACK_LINE,
} from '@/config/ecosystem';
import { PublicChapter } from '@/components/layout/PublicChapter';
import { PublicLinkList } from '@/components/layout/PublicLinkList';
import { PUBLIC_PAGE_WIDTH, PublicPageHeader } from '@/components/layout/PublicPageHeader';
import { cn } from '@/lib/utils';

export const metadata = {
  title: 'Become a founding supporter',
  description:
    'OrangeCat is building toward fully managed, permissionless AI and economic participation. Back it in Bitcoin as a founding supporter — and use Cat with your own key today.',
};

/**
 * /support — founding-supporter page. Honest framing: OrangeCat has no fiat
 * rails yet, so the "pay us" path is a Bitcoin donation (not redeemable
 * inference). BYOK is the real way to get frontier models today. Premium,
 * x.ai-aligned, on the semantic design tier (monochrome + warm accent +
 * Bitcoin Orange for the BTC-specific surface only).
 */
export default function SupportPage() {
  return (
    <div className="min-h-screen bg-surface-page">
      <div className={cn(PUBLIC_PAGE_WIDTH.wide, 'pb-16 lg:pb-24')}>
        <PublicPageHeader
          eyebrow="Founding supporters"
          title="Back the permissionless economy"
          lede={
            <>
              OrangeCat is building toward a world where anyone — any person, pseudonym, or AI — can
              earn, fund, lend, and govern without gatekeepers. Today, support for it is paid in
              Bitcoin. We&apos;re early, and we&apos;d rather be honest about it than polished about
              it.
            </>
          }
        />

        <PublicChapter
          id="what-to-support"
          title="Choose what to support"
          lede={
            <>
              One stack, three pillars: {ECOSYSTEM_STACK_LINE}.{' '}
              <Link
                href={ROUTES.ECOSYSTEM}
                className="font-medium text-fg-primary underline underline-offset-4"
              >
                See how they fit together
              </Link>
              .
            </>
          }
        >
          {/* Rows render ECOSYSTEM_PILLARS directly — the stack is described
              once, in config/ecosystem.ts, not re-typed per surface. */}
          <PublicLinkList
            rows={[
              ...ECOSYSTEM_PILLARS.map(pillar => ({
                href: pillar.fundingUrl ?? pillar.siteUrl,
                title: pillar.title,
                line: pillar.fundingBody,
              })),
              {
                href: ECOSYSTEM_LINKS.mao,
                title: `Support ${ECOSYSTEM.owner}`,
                line: 'Back the founder directly and follow what is being built across the stack.',
              },
            ]}
          />
        </PublicChapter>

        {/* Honest narrative */}
        <PublicChapter id="why-bitcoin" title="Why Bitcoin, why now">
          <div className="mt-6 max-w-2xl space-y-4 text-lg leading-relaxed text-fg-secondary">
            <p>
              {PRO_DESTINATION_COPY.before}
              <strong>{PRO_DESTINATION_COPY.emphasis}</strong>
              {PRO_DESTINATION_COPY.after}
            </p>
            <p>
              We&apos;re not there yet, and we won&apos;t pretend otherwise.{' '}
              <strong>OrangeCat has no fiat payment rails</strong> — we can&apos;t bill your francs,
              and we can&apos;t pay the inference providers in fiat. So a franc subscription
              isn&apos;t something we can honestly take your money for today.
            </p>
            <p>
              What we <em>can</em> do is build in the open and let the people who believe in it help
              fund the road there. If that&apos;s you, back OrangeCat in Bitcoin. It&apos;s a
              donation — not a subscription, not redeemable inference — and it directly funds the
              path to managed AI and a censorship-resistant economy.
            </p>
          </div>
        </PublicChapter>

        {/* Donation */}
        <section className="max-w-3xl py-10">
          <div className="rounded-lg border border-bitcoinOrange/30 bg-surface-base p-6 sm:p-8">
            <div className="mb-6 flex items-center gap-3">
              <div className="rounded-md bg-surface-raised p-2">
                <Bitcoin className="h-5 w-5 text-bitcoinOrange" />
              </div>
              <div>
                <h2 className="font-heading text-xl font-bold tracking-display text-fg-primary">
                  Support in Bitcoin
                </h2>
                <p className="text-sm text-fg-secondary">
                  Any amount. Lightning is instant and near-free; on-chain suits larger gifts.
                </p>
              </div>
            </div>
            <FoundingSupporterDonation />
          </div>

          {/* What founding supporters get */}
          <ul className="mt-6 grid gap-3 sm:grid-cols-3">
            {[
              'Recognition as a founding supporter',
              'First access the day Pro goes live',
              'You fund a permissionless economy',
            ].map(perk => (
              <li
                key={perk}
                className="flex items-start gap-2 rounded-lg border border-default bg-surface-base p-4 text-sm text-fg-primary"
              >
                <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-status-positive" />
                <span>{perk}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* BYOK — the works-today path */}
        <section className="mt-6 max-w-3xl rounded-lg border border-default bg-surface-raised p-8 text-fg-primary">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <KeyRound
                className="mt-1 h-6 w-6 flex-shrink-0 text-fg-secondary"
                aria-hidden="true"
              />
              <div>
                <h2 className="font-heading text-xl font-bold tracking-display">
                  Want frontier models right now?
                </h2>
                <p className="mt-1 max-w-md text-fg-secondary">
                  Bring your own key. Cat runs {CAT_FRONTIER_MODELS_OR} for you today — your key,
                  your bill, zero markup. No waiting on us.
                </p>
              </div>
            </div>
            <Button
              href={ROUTES.SETTINGS_AI}
              variant="accent"
              size="lg"
              className="gap-2 flex-shrink-0"
            >
              Add your key
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </section>

        {/* Footer note */}
        <p className="mt-10 max-w-2xl text-sm text-fg-secondary">
          Founding support is a voluntary Bitcoin donation to OrangeCat — non-refundable, and not a
          purchase of services. If the managed Pro tier ships, founding supporters come first; it is
          planned and has no date.
        </p>
      </div>
    </div>
  );
}
