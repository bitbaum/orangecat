/**
 * /ecosystem — the canonical answer to "what is OrangeCat part of?".
 *
 * The three-pillar story lived in three places that each told a piece of it:
 * the whitepaper (prose), /support (three cards, hand-copied), and the footer
 * (two bare links). This page is the one surface that shows the stack whole —
 * three products that stay different, and the seams that actually bind them.
 *
 * Every pillar fact comes from ECOSYSTEM_PILLARS (config/ecosystem.ts); this
 * page renders, it does not restate.
 */
import { Metadata } from 'next';
import { ExternalLink } from 'lucide-react';
import { ProjectMark } from '@/components/brand/ProjectMark';
import { StudioFleetGrid } from '@/components/ecosystem/StudioFleetGrid';
import { LAYER_LABELS, groupFleetByLayer } from '@/components/ecosystem/studio-fleet';
import {
  ECOSYSTEM,
  ECOSYSTEM_LINKS,
  ECOSYSTEM_PILLARS,
  ECOSYSTEM_STACK_LINE,
} from '@/config/ecosystem';
import { ROUTES } from '@/config/routes';
import { SOLON_BASE_URL_DEFAULT } from '@/config/solon';
import { pageMetadata } from '@/lib/seo/metadata';
import { fetchStudioMapForPublicPage } from '@/services/loki/studio-fleet-map';
import { PublicChapter, PublicPoints } from '@/components/layout/PublicChapter';
import { PublicLinkList } from '@/components/layout/PublicLinkList';
import { PUBLIC_PAGE_WIDTH, PublicPageHeader } from '@/components/layout/PublicPageHeader';
import { cn } from '@/lib/utils';

/**
 * The studio list is Loki's fleet map, which is itself cached five minutes.
 * Without this the page was prerendered once per OrangeCat deploy and served
 * that copy for a year: on 2026-10-19 it kept naming a retired host for over an
 * hour after the map had been corrected, until something else was deployed.
 */
export const revalidate = 300;

export const metadata: Metadata = pageMetadata({
  title: 'The stack',
  shareTitle: 'One stack, three pillars',
  description: `OrangeCat, Loki, and Solon are one stack and three products: ${ECOSYSTEM_STACK_LINE}.`,
  shareDescription:
    'Fund what is being built, build what people choose to fund, and govern both in the open.',
  path: ROUTES.ECOSYSTEM,
});

const solonBase = process.env.SOLON_BASE_URL || SOLON_BASE_URL_DEFAULT;

/**
 * The two seams that make this a stack rather than three logos on a page.
 * Both are code, and both are pointed at deliberately: a reader can go read
 * the mechanism instead of trusting the claim.
 */
const SEAMS = [
  {
    title: 'OrangeCat to Loki: a signed handoff',
    line: 'An owner can send a public OrangeCat entity to Loki as a short-lived, signed build intent. The signature binds the handoff to the owner who approved it. Funding never dispatches an agent on its own — settlement, planning, and execution stay separate events.',
  },
  {
    title: 'Solon to OrangeCat: verified, not trusted',
    line: 'The ceiling on what the Cat may spend changes only through a Bitcoin-signed Solon vote. OrangeCat re-verifies every signature against its own pinned keys, re-derives each signed message, and recomputes the tally before a policy activates. A Solon decision is evidence, not authority.',
  },
] as const;

export default async function EcosystemPage() {
  // The live projects in the studio, grouped by layer, from Loki's fleet map —
  // the one list, never a copy kept here. Absent when the map is unreachable.
  const fleet = groupFleetByLayer(await fetchStudioMapForPublicPage());

  return (
    <div className="min-h-screen bg-surface-page">
      <div className={cn(PUBLIC_PAGE_WIDTH.wide, 'pb-16')}>
        <PublicPageHeader
          title="One stack, three pillars"
          lede="Fund what is being built, build what people choose to fund, and govern both in the open. Three products, deliberately kept apart — and bound where it counts."
        />

        {/* The pillars — different, in their own words */}
        <section>
          <div className="grid gap-4 md:grid-cols-3">
            {ECOSYSTEM_PILLARS.map(pillar => {
              return (
                <div
                  key={pillar.key}
                  className="flex flex-col rounded-lg border border-default bg-surface-base p-6"
                >
                  <span className="oc-studio-pillar-mark" aria-hidden="true">
                    <ProjectMark slug={pillar.key} name={pillar.title} size={44} animated />
                  </span>
                  <h2 className="mt-4 font-heading text-xl font-semibold text-fg-primary">
                    {pillar.title}
                    {pillar.isSelf && (
                      <span className="ml-2 align-middle text-xs font-normal text-fg-tertiary">
                        you are here
                      </span>
                    )}
                  </h2>
                  <p className="text-xs font-medium uppercase tracking-caps text-fg-tertiary">
                    {pillar.role}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-fg-secondary">{pillar.summary}</p>
                  <p className="mt-3 border-t border-subtle pt-3 text-sm leading-relaxed text-fg-tertiary">
                    {pillar.boundary}
                  </p>
                  {!pillar.isSelf && (
                    <a
                      href={pillar.siteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-medium text-fg-primary hover:underline"
                    >
                      Visit {pillar.title} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* The seams — one */}
        <PublicChapter
          id="seams"
          title="What binds them"
          lede="They stay separate products because public economic coordination, agent execution, and rule-making have different security boundaries. They are one stack because two of those boundaries are crossed by code you can inspect."
          className="mt-6"
        >
          <PublicPoints points={SEAMS} />
        </PublicChapter>

        {/* Everything on the stack — the fleet, with its real faces */}
        {fleet.length > 0 && (
          <section className="oc-chapter" aria-labelledby="fleet-heading">
            <h2 id="fleet-heading" className="oc-chapter-title">
              Everything built on it
            </h2>
            <p className="oc-chapter-lede">
              Every product the studio has live, and the client work built on it, as Loki&apos;s
              fleet map records it — what it is and when it last moved.
            </p>
            {fleet.map(group => (
              <div key={group.layer} className="mt-8">
                <h3 className="mb-3 text-sm font-medium uppercase tracking-caps text-fg-tertiary">
                  {LAYER_LABELS[group.layer] ?? group.layer}
                </h3>
                <StudioFleetGrid tiles={group.tiles} />
              </div>
            ))}
          </section>
        )}

        {/* Verify it — the claims above are links, not assertions */}
        <PublicChapter
          id="check-it"
          title="Check it yourself"
          lede="Don't take this page's word for any of it. The governed state of the stack is published, versioned, and hashed."
        >
          <PublicLinkList
            rows={[
              {
                href: ROUTES.GOVERNANCE,
                title: 'Platform governance',
                line: "Every version of the Cat's spending policy, its content hash, and the Solon decision that legitimated it.",
              },
              {
                href: `${solonBase}/proposals`,
                title: 'Solon decisions',
                line: 'Every proposal and how its vote went, published by Solon.',
              },
              {
                href: `${solonBase}/ecosystem`,
                title: 'Live governed state',
                line: 'The whole stack as Solon currently sees it.',
              },
            ]}
          />
        </PublicChapter>

        <PublicChapter
          id="back-it"
          title="Back a pillar"
          lede="Each pillar can be supported on its own. Or back the founder and follow everything being built across the stack."
        >
          <PublicLinkList
            rows={[
              {
                href: ROUTES.SUPPORT,
                title: 'Choose what to support',
                line: 'One of the three, or all of them.',
              },
              {
                href: ECOSYSTEM_LINKS.mao,
                title: `Support ${ECOSYSTEM.owner}`,
                line: 'The person building all three.',
              },
            ]}
          />
        </PublicChapter>
      </div>
    </div>
  );
}
