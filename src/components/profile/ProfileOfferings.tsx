'use client';

/**
 * ProfileOfferings — "What I can offer" on the public maker profile.
 *
 * The Cat extracts a person's latent economic value (skills, assets, what
 * people come to them for) into user_economic_profile, but until now it lived
 * only in Cat's private context and never surfaced. This renders the
 * offer-oriented signals on the profile — the "what I do / can do" answer a
 * visitor (or a potential client) actually wants — and gives the owner a
 * one-click path from a skill to the matching monetizable entity.
 *
 * Only the offer-facing fields are shown (skills, asked-for, assets, and
 * not-available-for — the scope they explicitly aren't taking on right now).
 * Private signals (constraints, motivation) are deliberately omitted — the
 * PublicEconomicProfile type this reads doesn't even carry them.
 */

import { useState, type ReactNode } from 'react';
import Link from '@/components/ui/Link';
import {
  ChevronDown,
  ChevronRight,
  MessageCircle,
  MinusCircle,
  Plus,
  Sparkles,
} from 'lucide-react';
import Button from '@/components/ui/Button';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import {
  suggestedEntityForSkill,
  type PublicEconomicProfile,
} from '@/services/cat/economic-profile';

interface ProfileOfferingsProps {
  economicProfile?: PublicEconomicProfile | null;
  isOwnProfile?: boolean;
}

/** Opens the Cat with the question already typed. */
function askCatHref(question: string): string {
  return `${ROUTES.DASHBOARD.CAT}?q=${encodeURIComponent(question)}`;
}

const DISCOVER_QUESTION =
  "Help me work out what I can offer. Ask me what I'm good at, what I own that could earn, " +
  'and what other people come to me for — then help me review my offerings.';

// The Cat can remove entries as well as add them (removeFromEconomicProfile),
// which is the only way to take something off this card. Say so, because a
// wrong entry here is wrong in public.
const CORRECT_QUESTION =
  'Go through "What I can offer" on my profile with me. Remove anything that is not right ' +
  "and help me add what's missing.";

/**
 * How many tags of a list show before "+N more". Twenty skills were a wall
 * between the bio and the tabs; six say who this is, the rest are one tap away.
 */
export const OFFERINGS_PREVIEW_COUNT = 6;

/** One tag: the single shape every list on this card uses. */
const TAG =
  'inline-flex items-center rounded-full border border-default bg-surface-base px-2.5 py-0.5 text-xs';

/**
 * Short words as small tags, the first few and then "+N more". Skills, what
 * people come for, assets and what is not taken on are all this one shape
 * (owner's phone, 2026-11-15: the skills were large two-line "+" pills, a wall
 * of buttons, while the assets under them were small tags).
 */
function TagList({
  label,
  items,
  muted = false,
  icon,
}: {
  label: string;
  items: readonly string[];
  muted?: boolean;
  icon?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  if (items.length === 0) {
    return null;
  }
  const shown = expanded ? items : items.slice(0, OFFERINGS_PREVIEW_COUNT);
  const hidden = items.length - OFFERINGS_PREVIEW_COUNT;
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-fg-tertiary">
        {icon}
        {label}
      </p>
      <ul className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0">
        {shown.map(item => (
          <li
            key={item}
            className={muted ? `${TAG} border-dashed text-fg-tertiary` : `${TAG} text-fg-primary`}
          >
            {item}
          </li>
        ))}
        {hidden > 0 && (
          <li>
            <button
              type="button"
              onClick={() => setExpanded(v => !v)}
              aria-expanded={expanded}
              className="px-1 text-xs font-medium text-fg-secondary underline-offset-2 hover:text-fg-primary hover:underline"
            >
              {expanded ? 'Show less' : `+${hidden} more`}
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

/**
 * The owner's one action on this card: make a listing from a skill. Closed it
 * is one line; open, the skills are rows of one anatomy (the skill, the kind
 * of listing it becomes), each a link to the create form seeded so the
 * AI-fill box (AIPrefillBar) can draft the listing.
 */
function ListingFromSkill({ skills }: { skills: PublicEconomicProfile['skills'] }) {
  return (
    <details className="group rounded-md border border-subtle bg-surface-base">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium text-fg-primary [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          <Plus className="h-4 w-4" aria-hidden />
          Create a listing from a skill
        </span>
        <ChevronDown
          className="h-4 w-4 text-fg-tertiary transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <ul className="m-0 list-none divide-y divide-subtle border-t border-subtle p-0">
        {skills.map(skill => {
          const meta = ENTITY_REGISTRY[suggestedEntityForSkill(skill.name)];
          const href = `${meta.createPath}?description=${encodeURIComponent(
            `I offer ${skill.name}${skill.years ? ` (${skill.years} years of experience)` : ''}.`
          )}`;
          return (
            <li key={skill.name}>
              <Link
                href={href}
                className="flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-sm text-fg-primary hover:bg-surface-raised"
              >
                <span className="min-w-0">{skill.name}</span>
                <span className="flex flex-shrink-0 items-center gap-1 text-xs text-fg-secondary">
                  {meta.name}
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function AskCatLink({ label, question }: { label: string; question: string }) {
  return (
    <Link
      href={askCatHref(question)}
      className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-fg-secondary underline-offset-2 hover:text-fg-primary hover:underline"
    >
      <MessageCircle className="h-3.5 w-3.5 flex-shrink-0" />
      {label}
    </Link>
  );
}

export default function ProfileOfferings({ economicProfile, isOwnProfile }: ProfileOfferingsProps) {
  const skills = economicProfile?.skills ?? [];
  const askedFor = economicProfile?.askedFor ?? [];
  const assets = economicProfile?.assets ?? [];
  const notAvailableFor = economicProfile?.notAvailableFor ?? [];
  const isEmpty =
    skills.length === 0 &&
    askedFor.length === 0 &&
    assets.length === 0 &&
    notAvailableFor.length === 0;

  if (isEmpty) {
    // A visitor sees nothing. The owner sees the way to fill it — an empty
    // section is the one place the invitation is most useful, and it used to
    // be the one place that rendered nothing at all.
    if (!isOwnProfile) {
      return null;
    }
    return (
      <div className="mt-4 rounded-md border border-subtle bg-surface-raised/40 p-4">
        <div className="mb-1.5 flex items-center gap-1.5">
          <Sparkles className="h-4 w-4 text-fg-secondary" />
          <h2 className="text-sm font-semibold text-fg-primary">What I can offer</h2>
        </div>
        <p className="mb-3 text-sm text-fg-secondary">
          Nothing here yet. This is the part of your profile a potential client actually reads.
        </p>
        <Button href={askCatHref(DISCOVER_QUESTION)} variant="primary" className="min-h-11">
          <MessageCircle className="mr-2 h-4 w-4" />
          Ask Cat to help me figure this out
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-md border border-subtle bg-surface-raised/40 p-4">
      <div className="mb-3 flex items-center gap-1.5">
        <Sparkles className="h-4 w-4 text-fg-secondary" />
        <h2 className="text-sm font-semibold text-fg-primary">What I can offer</h2>
      </div>

      <div className="space-y-3">
        <TagList
          label="Skills"
          items={skills.map(skill =>
            skill.years ? `${skill.name} · ${skill.years}y` : skill.name
          )}
        />
        <TagList label="People come to me for" items={askedFor} />
        <TagList label="Assets" items={assets.map(asset => asset.name)} />
        <TagList
          label="Not currently taking on"
          items={notAvailableFor}
          muted
          icon={<MinusCircle className="h-3 w-3" aria-hidden />}
        />
      </div>

      {isOwnProfile && (
        <div className="mt-4 space-y-3 border-t border-subtle pt-3">
          {skills.length > 0 && <ListingFromSkill skills={skills} />}
          <AskCatLink label="Ask Cat to fix or add to this" question={CORRECT_QUESTION} />
        </div>
      )}
    </div>
  );
}
