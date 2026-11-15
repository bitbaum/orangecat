/**
 * Page → Cat context: turns the URL the user is currently on into a small,
 * safe descriptor Cat can reason about ("they're looking at project abc123").
 * This is what makes the global Cat launcher page-AWARE instead of generic —
 * open it on a project and Cat knows the project, open it on an article and it
 * knows the article. Client- and server-safe (no imports beyond types).
 *
 * Deliberately conservative: we only claim an entity for routes we recognise,
 * and never treat create/edit sub-routes as an entity ref.
 */

export interface CatPageEntity {
  /** Entity kind, e.g. 'project', 'article', 'profile'. */
  type: string;
  /** The id or slug from the URL. */
  ref: string;
}

export interface CatPageDescriptor {
  /** The absolute in-app path (same-origin). */
  path: string;
  /** Human phrase for UI ("a project", "your dashboard"). */
  label?: string;
  /** Recognised entity when the path is an entity view. */
  entity?: CatPageEntity;
  /**
   * What a person on this page is most likely to ask, in their own voice.
   * The launcher's panel offers these first, so the Cat opens differently
   * on the calendar than on the wallet. Each must be something the Cat can
   * answer or do from this page; `__tests__/unit/config/cat-page-starters`
   * holds them to that shape.
   */
  starters?: readonly string[];
}

/** Page starters shown at most; the person's own suggestions follow them. */
export const PAGE_STARTERS_MAX = 3;

/** Sub-route segments that are actions, not entity refs. */
const RESERVED_REFS = new Set(['new', 'create', 'edit', 'settings']);

interface Pattern {
  re: RegExp;
  type: string;
  label: string;
  starters: readonly string[];
}

// Ordered most-specific first. `([^/]+)` captures the id/slug.
const ENTITY_PATTERNS: Pattern[] = [
  {
    re: /^\/projects\/([^/]+)/,
    type: 'project',
    label: 'a project',
    starters: [
      'Summarise this project',
      'What has it raised, and from whom?',
      'How can I back it?',
    ],
  },
  {
    re: /^\/profiles\/([^/]+)/,
    type: 'profile',
    label: "a member's profile",
    starters: ['Who is this?', 'What do they offer?', 'Write them a first message'],
  },
  {
    re: /^\/(?:articles|blog)\/([^/]+)/,
    type: 'article',
    label: 'an article',
    starters: ['Summarise this article', 'What is its main claim?', 'What should I read next?'],
  },
  {
    re: /^\/groups\/([^/]+)/,
    type: 'group',
    label: 'a group',
    starters: ['What is this group for?', 'What is it deciding right now?', 'How do I join?'],
  },
  {
    re: /^\/events\/([^/]+)/,
    type: 'event',
    label: 'an event',
    starters: ['When and where is this?', 'Put this in my calendar', 'What does a ticket cost?'],
  },
  {
    re: /^\/causes\/([^/]+)/,
    type: 'cause',
    label: 'a cause',
    starters: ['What is this cause about?', 'Where does the money go?', 'How can I back it?'],
  },
  {
    re: /^\/assets\/([^/]+)/,
    type: 'asset',
    label: 'an asset',
    starters: [
      'What is this, and what does it cost?',
      'When is it free?',
      'Ask the owner a question',
    ],
  },
];

// Non-entity areas worth naming so Cat knows the surface the user is on.
const AREA_LABELS: Array<{ re: RegExp; label: string; starters?: readonly string[] }> = [
  {
    re: /^\/dashboard\/info\/edit/,
    label: 'your profile editor',
    starters: [
      'What is missing from my profile?',
      'Write me a short bio',
      'How does my profile look to a stranger?',
    ],
  },
  {
    re: /^\/dashboard\/calendar/,
    label: 'your calendar',
    starters: [
      'What is on this week?',
      'When am I free tomorrow?',
      'Put lunch with Anna on Friday at 12 in my calendar',
    ],
  },
  {
    re: /^\/dashboard\/bookings/,
    label: 'your bookings',
    starters: [
      'Which bookings are waiting for my answer?',
      'What is booked this week?',
      'When is my next booking?',
    ],
  },
  {
    re: /^\/dashboard\/tasks/,
    label: 'your to-do list',
    starters: [
      'What is due today?',
      'What have I been putting off?',
      'Remind me tomorrow at 9 to call the bank',
    ],
  },
  {
    re: /^\/dashboard\/store/,
    label: 'your store',
    starters: [
      'Which of my products are live?',
      'Write a better description for one of my products',
      'What should I add next?',
    ],
  },
  {
    re: /^\/dashboard\/services/,
    label: 'your services',
    starters: [
      'Which of my services are live?',
      'Help me set my opening hours',
      'Write a clearer description for a service',
    ],
  },
  {
    re: /^\/dashboard\/events/,
    label: 'your events',
    starters: [
      'What is coming up?',
      'Help me plan a new event',
      'Write an invitation for my next event',
    ],
  },
  {
    re: /^\/dashboard\/(orders|deals)/,
    label: 'your orders',
    starters: [
      'Which orders still need something from me?',
      'What came in this week?',
      'Who should I thank?',
    ],
  },
  {
    re: /^\/dashboard\/finances/,
    label: 'your finances',
    starters: [
      'What came in this month?',
      'What do I owe, and to whom?',
      'Explain the tax estimate',
    ],
  },
  {
    re: /^\/dashboard\/wallet/,
    label: 'your wallet',
    starters: [
      'What came in this week?',
      'How do I get paid in Bitcoin?',
      'Help me connect a wallet',
    ],
  },
  {
    re: /^\/(receive|send|requests)(\/|$)/,
    label: 'your money',
    starters: [
      'Who still owes me?',
      'How do I ask someone to pay me?',
      'What did I receive this week?',
    ],
  },
  {
    re: /^\/dashboard(\/|$)/,
    label: 'your dashboard',
  },
  {
    re: /^\/discover/,
    label: 'the discover feed',
    starters: [
      'What here is close to what I do?',
      'Find projects I could back',
      'Who should I meet?',
    ],
  },
  {
    re: /^\/timeline/,
    label: 'the timeline',
    starters: ['What did I miss?', 'Help me write a post', 'Who is talking about my work?'],
  },
  {
    re: /^\/search/,
    label: 'search',
  },
  {
    re: /^\/settings/,
    label: 'your settings',
    starters: [
      'What does this page change?',
      'Is my account secure?',
      'How do I change what I am notified about?',
    ],
  },
  {
    re: /^\/pricing/,
    label: 'the pricing page',
  },
];

/**
 * Character cap for the visible-page excerpt sent alongside currentPath.
 * ~450 tokens: enough for a settings page's headings and copy, small enough
 * to never crowd out the rest of the context budget. Client trims to this;
 * the server schema enforces it again.
 */
export const PAGE_EXCERPT_MAX_CHARS = 1800;

/**
 * Capture what the user can actually SEE on the current page, so Cat helps
 * with the real page instead of hallucinating a plausible one. Path labels
 * alone ("your settings") tell Cat WHERE the user is but not WHAT is there —
 * and app surfaces (unlike entities) have no lookup tool, so without this
 * excerpt the model invents sections that don't exist.
 *
 * Reads `<main>` only — the Cat overlay and navigation mount outside it, so
 * the excerpt never captures the chat conversation itself. Client-only;
 * returns undefined during SSR or when there's nothing readable.
 */
export function readPageExcerptForCat(): string | undefined {
  if (typeof document === 'undefined') {
    return undefined;
  }
  const root = document.querySelector<HTMLElement>('main');
  if (!root) {
    return undefined;
  }
  const clean = (root.innerText ?? '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
  if (!clean) {
    return undefined;
  }
  return clean.length > PAGE_EXCERPT_MAX_CHARS
    ? `${clean.slice(0, PAGE_EXCERPT_MAX_CHARS)}…`
    : clean;
}

/**
 * Describe the current page for Cat. Returns undefined for anything that isn't a
 * safe same-origin path (so callers can simply skip sending page context).
 */
export function describePageForCat(pathname: string | null | undefined): CatPageDescriptor | null {
  if (!pathname || !pathname.startsWith('/')) {
    return null;
  }
  const path = pathname.slice(0, 200);

  for (const p of ENTITY_PATTERNS) {
    const m = path.match(p.re);
    if (m) {
      const ref = decodeURIComponent(m[1]);
      const isEntity = !RESERVED_REFS.has(ref.toLowerCase());
      return {
        path,
        label: isEntity ? p.label : `creating ${p.label}`,
        entity: isEntity ? { type: p.type, ref } : undefined,
        ...(isEntity ? { starters: p.starters } : {}),
      };
    }
  }

  for (const a of AREA_LABELS) {
    if (a.re.test(path)) {
      return { path, label: a.label, ...(a.starters ? { starters: a.starters } : {}) };
    }
  }

  return { path };
}
