import { BrandMarkIcon } from '@/components/shell/BrandMarkIcon';
import { Bot, Landmark } from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';
import { publicProfilePath } from './public-profile-path';
import { SOLON_BASE_URL_DEFAULT } from './solon';

const DEFAULT_ORANGECAT_ORIGIN = 'https://www.orangecat.ch';

function publicUrl(name: string, fallback: string): URL {
  const value = process.env[name] ?? fallback;
  try {
    return new URL(value);
  } catch {
    throw new Error(`${name} must be an absolute URL`);
  }
}

const orangeCatOrigin = publicUrl('NEXT_PUBLIC_ORANGECAT_URL', DEFAULT_ORANGECAT_ORIGIN);
const lokiOrigin = publicUrl('NEXT_PUBLIC_LOKI_URL', 'https://loki.orangecat.ch');
const solonOrigin = publicUrl('NEXT_PUBLIC_SOLON_URL', SOLON_BASE_URL_DEFAULT);
const biasLensOrigin = publicUrl('NEXT_PUBLIC_BIASLENS_URL', 'https://biaslens.orangecat.ch');
const creativeStudioOrigin = publicUrl('NEXT_PUBLIC_STUDIO_URL', 'https://studio.orangecat.ch');
const nerdOrigin = publicUrl('NEXT_PUBLIC_NERD_URL', 'https://nerd.orangecat.ch');

function orangeCatPage(path: string): string {
  return new URL(path, orangeCatOrigin).toString();
}

/** Canonical public identities used by support and sibling-product surfaces. */
export const ECOSYSTEM = {
  owner: 'Cato',
  orangeCat: {
    title: 'OrangeCat',
    projectId:
      process.env.NEXT_PUBLIC_ORANGECAT_PROJECT_ID ?? 'cb093f00-8745-4579-98df-050ebfb37181',
    siteUrl: orangeCatOrigin.toString(),
    profileUrl: orangeCatPage(publicProfilePath('cato')),
  },
  loki: {
    title: 'Loki',
    projectId:
      process.env.NEXT_PUBLIC_LOKI_ORANGECAT_PROJECT_ID ?? '8130c927-114a-45b7-8cc2-99efd5224025',
    siteUrl: lokiOrigin.toString(),
  },
  solon: {
    title: 'Solon',
    siteUrl: solonOrigin.toString(),
  },
  biasLens: {
    title: 'BiasLens',
    siteUrl: biasLensOrigin.toString(),
  },
  creativeStudio: {
    title: 'Studio',
    siteUrl: creativeStudioOrigin.toString(),
  },
  nerd: {
    title: 'Nerd',
    siteUrl: nerdOrigin.toString(),
  },
  /** The studio. bitbaum.com never resolved; this is where the studio lives. */
  studio: {
    title: 'bitbaum',
    siteUrl: 'https://bitbaum.orangecat.ch/',
    hireUrl: 'https://bitbaum.orangecat.ch/hire/',
    /**
     * Builders live on bitbaum: independent people the studio approves on
     * their shipped work, who watch over Loki's work (called partners until
     * 2026-10-30). Its directory is the one list — OrangeCat's /builders and
     * the old /partners redirect here rather than keeping a second definition.
     */
    buildersUrl: 'https://bitbaum.orangecat.ch/builders/',
  },
  support: {
    // Was orangecat@getalby.com, which 404s — the Alby account behind it no
    // longer exists, and prod does not override this env var, so the "support
    // the ecosystem" address could not be paid by anyone. Verified 2026-09-07:
    // getalby.com/.well-known/lnurlp/orangecat returns a 404 HTML page, while
    // coinos.io/.well-known/lnurlp/orangecat returns a payRequest, mints a real
    // invoice, and supports LUD-21 verify (so settlement is detectable).
    lightningAddress: process.env.NEXT_PUBLIC_ECOSYSTEM_LIGHTNING_ADDRESS ?? 'orangecat@coinos.io',
    bitcoinAddress:
      process.env.NEXT_PUBLIC_ECOSYSTEM_BITCOIN_ADDRESS ??
      'bc1q3hh4yklcmwtpnqmxyksw36yedg7zyfy6tzzqwz',
  },
} as const;

/**
 * The stack in one breath, for surfaces that introduce all three products
 * before naming any of them (/ecosystem's metadata, /support's section lead).
 * It was typed out twice, identically, so renaming a pillar meant remembering
 * both — and on 2026-09-20 one of the two would have kept calling Loki "the
 * engineering that builds it" after the other stopped.
 */
export const ECOSYSTEM_STACK_LINE =
  'the economy, the execution that gets the work done, and the governance that keeps both honest';

/**
 * Endpoints OrangeCat calls ON a sibling product.
 *
 * Here for the same reason API_ROUTES exists one file over — a path typed at
 * the call site is a path nobody can find when it moves — and here rather than
 * there because these are somebody else's routes, answering to somebody else's
 * release. The origin they hang off is already in ECOSYSTEM above.
 */
export const LOKI_ENDPOINTS = {
  /** "Is this OrangeCat project already being built in Loki?" — public, cached. */
  projectLink: '/api/orangecat/project-link',
  /** "What is happening to this person's projects?" — signed, per actor (Cat). */
  actorStatus: '/api/orangecat/actor-status',
  /** "What are this person's agent sessions doing, and what did they say?" — signed, per actor. */
  sessions: '/api/orangecat/sessions',
  /** File a finding into a project's feedback inbox, or read where one is — signed, per actor. */
  feedback: '/api/orangecat/feedback',
  /** Walk a live site in Loki's browser: per page, what is wrong — signed, per actor. */
  siteWalk: '/api/orangecat/site-walk',
  /** One step in a bot's own browser: open, click, type, look — signed, per actor and bot. */
  browser: '/api/orangecat/browser',
  /** The person's keys held on Loki: list, switch on for bots, answer on one — signed, per actor. */
  model: '/api/orangecat/model',
  /** The Cat's answer to a message that came from the person's Telegram — signed, per actor. */
  telegramReply: '/api/orangecat/telegram-reply',
  /** Every studio project: identity, roadmap, changelog, links — public, cached 5 min. */
  fleetMap: '/api/fleet/map',
} as const;

/**
 * Loki PAGES the Cat sends a person to. Loki owns "what the day holds"
 * (ECOSYSTEM_PILLARS below), so the Cat links there rather than keeping a
 * second day of its own.
 */
export const LOKI_PAGES = {
  /** The day: greeting, what needs you, calendar, habits, commitments. */
  today: '/today',
  /** Their projects; whoever is not signed in signs in first and lands there. */
  projects: '/sign-in?callbackUrl=%2Fprojects',
  /**
   * A bot's browser, live: watch it and take the wheel. Loki's own deep link
   * (its `useTerminalView`); whoever is not signed in signs in first and
   * lands there with the view kept.
   */
  botBrowser: '/terminal?view=browser',
} as const;

/** An absolute Loki page URL, off the configured Loki origin. */
export function lokiPageUrl(path: (typeof LOKI_PAGES)[keyof typeof LOKI_PAGES]): string {
  return new URL(path, ECOSYSTEM.loki.siteUrl).toString();
}

/** An address another program gave, when it is a page of Loki's; anything else is null. Pure. */
export function lokiAddress(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  try {
    const url = new URL(value);
    return url.origin === lokiOrigin.origin ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Open any public OrangeCat article inside BiasLens for examination, perspective rewriting and Q&A. */
export function biasLensExamineUrl(articleUrl: string): string {
  return `${ECOSYSTEM.biasLens.siteUrl.replace(/\/+$/, '')}/${articleUrl}`;
}

export const ECOSYSTEM_LINKS = {
  mao: ECOSYSTEM.orangeCat.profileUrl,
  orangeCat: orangeCatPage(`/projects/${ECOSYSTEM.orangeCat.projectId}`),
  loki: orangeCatPage(`/projects/${ECOSYSTEM.loki.projectId}`),
} as const;

export const ORANGECAT_LOKI_INTEGRATION = {
  customer: ECOSYSTEM.loki.title,
  owner: ECOSYSTEM.owner,
  orangeCat: { title: ECOSYSTEM.orangeCat.title, id: ECOSYSTEM.orangeCat.projectId },
  loki: {
    title: ECOSYSTEM.loki.title,
    id: ECOSYSTEM.loki.projectId,
    site: ECOSYSTEM.loki.siteUrl,
  },
  wallet: {
    btc: ECOSYSTEM.support.bitcoinAddress,
    lightning: ECOSYSTEM.support.lightningAddress,
  },
  relation: 'Loki is a customer of OrangeCat.',
  note: 'OrangeCat is the public funding layer; Loki is the execution layer where the work gets done.',
} as const;

export interface EcosystemPillar {
  key: 'orangecat' | 'loki' | 'solon';
  /** Product name. */
  title: string;
  /** The one word that makes this pillar different from the other two. */
  role: string;
  /** Half-line for dense surfaces (nav dropdowns, menus). */
  tagline: string;
  /** What this pillar is, in one sentence, for a first-time reader. */
  summary: string;
  /** Why it is a separate product — the boundary it owns. */
  boundary: string;
  /** The product's own home. */
  siteUrl: string;
  /** Where it can be backed on OrangeCat, when it has a public page. */
  fundingUrl?: string;
  /** What backing this pillar pays for. */
  fundingBody: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** True for the pillar this codebase *is* — surfaces link inward, not out. */
  isSelf?: boolean;
}

/**
 * The three-pillar stack, and the SSOT for every surface that presents it
 * (/ecosystem, /support, the footer). One stack, three products: they stay
 * separate because public economic coordination, agent execution, and
 * rule-making have different security boundaries — and they are bound by
 * real seams, not by a diagram:
 *
 *   - OrangeCat → Loki: a signed, owner-approved build handoff
 *     (src/services/loki/build-intent.ts).
 *   - Solon → OrangeCat: the platform allocation policy changes only via a
 *     Bitcoin-signed Solon vote whose decision document OrangeCat re-verifies
 *     locally against its own pinned keys
 *     (src/services/solon/decision-verify.ts) — a Solon decision is evidence,
 *     not authority.
 */
export const ECOSYSTEM_PILLARS: readonly EcosystemPillar[] = [
  {
    key: 'orangecat',
    title: ECOSYSTEM.orangeCat.title,
    role: 'Economy',
    tagline: 'Fund, offer, and get paid directly',
    summary:
      'The public economic layer: where a person, project, group, product, or service is explained, shared, supported, offered, or joined, and paid directly.',
    boundary:
      'Public by design. Everything here is a page someone can read, share, and settle against without an account.',
    siteUrl: ECOSYSTEM.orangeCat.siteUrl,
    fundingUrl: ECOSYSTEM_LINKS.orangeCat,
    fundingBody:
      'Fund the public economic layer for people, projects, groups, products, and services.',
    icon: BrandMarkIcon,
    isSelf: true,
  },
  {
    key: 'loki',
    title: ECOSYSTEM.loki.title,
    // "Engineering" until 2026-09-20, which named the deepest capability and
    // not the product. Loki is where an operator's work actually gets done —
    // agent fleets and projects, yes, but also the people they work with, what
    // they owe, and what the day holds. Calling that "engineering" made the
    // rest read as clutter and invited a recurring proposal to move it
    // somewhere else. There is nowhere else: these surfaces exist only here.
    //
    // The axis that separates the three is not category but AUDIENCE, which is
    // what the header comment above means by different security boundaries:
    // OrangeCat is public by design, Loki is private by default, Solon is
    // shared with members.
    role: 'Execution',
    tagline: 'Get the work done — agents, projects, people, money',
    summary:
      "The execution layer: an operator's own workspace for getting work done — agent fleets and the projects they build, alongside the people, commitments and spending that the work runs on.",
    boundary:
      'Private by default, and execution stays behind an approval boundary. Funding never dispatches an agent — the owner approves each plan and each real-world action, and nothing here is published without them saying so.',
    siteUrl: ECOSYSTEM.loki.siteUrl,
    fundingUrl: ECOSYSTEM_LINKS.loki,
    fundingBody:
      'Fund Loki, supervised agent fleets, and the execution layer that turns plans into working systems.',
    icon: Bot,
  },
  {
    key: 'solon',
    title: ECOSYSTEM.solon.title,
    role: 'Governance',
    tagline: 'Bitcoin-signed governance — where the stack decides',
    summary:
      'The governance layer: where platform-level rules are proposed, voted on with Bitcoin-signed messages, and published as decision documents anyone can re-verify.',
    boundary:
      'Shared with members, and it decides rather than executes. OrangeCat re-verifies every vote signature against its own pinned keys before a decision changes anything.',
    siteUrl: ECOSYSTEM.solon.siteUrl,
    fundingBody:
      'Back Bitcoin-signed voting and independently verifiable decisions for the whole stack.',
    icon: Landmark,
  },
];
