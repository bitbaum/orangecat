/**
 * Unified Route Configuration
 *
 * Single source of truth for all route categorization and detection logic
 * Eliminates scattered route detection throughout the codebase
 *
 * Created: 2025-12-12
 * Last Modified: 2026-01-30
 * Last Modified Summary: Consolidated all route definitions from headerRoutes.ts and lib/routes.ts into this single source of truth
 */

import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { publicProfilePath } from '@/config/public-profile-path';
// Type only: message-drafts reads ROUTES, so a value import would be a cycle.
import type { MessageDraftKey } from '@/config/message-drafts';

/**
 * Route contexts categorize routes by their accessibility and purpose
 */
export const ROUTE_CONTEXTS = {
  /**
   * Routes only accessible to authenticated users
   */
  authenticated: [
    '/dashboard',
    '/profile',
    '/settings',
    '/messages',
    '/catbot',
    '/timeline',
    '/project',
    '/onboarding',
  ] as const,

  /**
   * Routes accessible to everyone, typically landing/marketing pages
   */
  public: [
    '/',
    '/studio',
    '/discover',
    '/community',
    '/channel',
    '/browse',
    '/categories',
    '/events',
    '/products',
    '/services',
    '/causes',
    '/loans',
    '/investments',
    '/groups',
    '/companions',
    '/wishlists',
    '/research',
    '/assets',
    '/bitcoin-wallet-guide',
    '/study-bitcoin',
    '/how-it-works',
    '/what-you-can-do',
    '/partners',
    '/pages',
    '/wallets',
  ] as const,

  /**
   * Routes accessible to both authenticated and non-authenticated users
   * These are informational pages that don't require login
   */
  universal: [
    '/about',
    '/blog',
    '/docs',
    '/privacy',
    '/terms',
    '/faq',
    '/coming-soon',
    '/download',
  ] as const,

  /**
   * Authentication-related routes
   */
  auth: [
    '/auth',
    '/auth/callback',
    '/auth/confirm',
    '/auth/reset-password',
    '/auth/signout',
  ] as const,

  /**
   * Routes that show different content based on auth state
   * (e.g., profiles show different data for own vs others)
   */
  contextual: ['/profiles', '/post'] as const,
} as const;

/**
 * Type definitions for route contexts
 */
export type RouteContext = 'authenticated' | 'public' | 'universal' | 'auth' | 'contextual';

// =============================================================================
// SSOT — route surface classification
// =============================================================================
//
// Every shell-related decision (sidebar visibility, mobile bottom-nav
// visibility, header variant, footer visibility) MUST derive from
// `getRouteSurface(pathname)`. Do not maintain side-tables in component files.
//
// Three surfaces, mirrored in the app/ folder structure:
//   - 'app'    — `src/app/(authenticated)/` (auth-gated) plus entity routes
//                still at top level (discover, products, services, ...) that
//                are accessible signed-out but render in-app shell when
//                signed in. Show sidebar (when user) + mobile bottom nav.
//   - 'auth'   — `src/app/auth/`. Minimal chrome — no sidebar, no bottom
//                nav, no footer, no marketing top nav.
//   - 'public' — `src/app/(public)/`. Marketing / legal / informational.
//                Marketing top nav + footer. No sidebar.
//
// To add or move a route: drop the folder in the right place AND update
// the matching list below. Both layers exist so source-tree organisation
// and runtime classification can never silently drift.

export type RouteSurface = 'app' | 'public' | 'auth';

const APP_SURFACES = [
  '/dashboard',
  '/catbot',
  '/discover',
  '/profile',
  '/profiles',
  '/settings',
  '/messages',
  '/timeline',
  '/post',
  '/project',
  '/projects',
  '/products',
  '/services',
  '/causes',
  '/events',
  '/loans',
  '/investments',
  '/companions',
  '/ai-chat',
  '/wishlists',
  '/research',
  '/assets',
  '/groups',
  '/wallets',
  '/onboarding',
  '/jobs',
  '/community',
  '/create',
  '/collaborate',
  '/home',
  // Money surfaces. `/pay/<username>` is deliberately NOT here — that one is a
  // public page for the payer, who needs no account.
  '/receive',
  '/send',
  '/requests',
  // Barter: a trade with no money in between, tracked delivery by delivery.
  '/barter',
  '/gifts',
  '/matching',
  // Share on OrangeCat: the composer, prefilled from another page's link.
  '/share',
] as const;

const AUTH_SURFACES = ['/auth'] as const;

/** O(n) prefix-match against a sorted list. Pathname like `/discover/123`
 *  matches `'/discover'`. Exact `/` matches only `'/'`.
 */
function matchesPrefix(pathname: string, routes: readonly string[]): boolean {
  for (const route of routes) {
    if (pathname === route || pathname.startsWith(`${route}/`)) {
      return true;
    }
  }
  return false;
}

/** Writing requires the application shell; the article index and reader stay public. */
export function isArticleEditorPath(pathname: string): boolean {
  return (
    pathname === ROUTES.ARTICLES_NEW ||
    pathname === `${ROUTES.ARTICLES_NEW}/` ||
    /^\/articles\/[^/]+\/edit\/?$/.test(pathname)
  );
}

/**
 * Single SSOT for shell-related route classification. Sidebar, mobile nav,
 * header variant, and footer must all derive from this.
 */
export function getRouteSurface(pathname: string): RouteSurface {
  if (matchesPrefix(pathname, AUTH_SURFACES)) {
    return 'auth';
  }
  if (isArticleEditorPath(pathname) || matchesPrefix(pathname, APP_SURFACES)) {
    return 'app';
  }
  return 'public';
}

/**
 * Public pages that the app's own navigation also lists (src/config/navigation.ts):
 * signed in, they open inside the app shell, so the sidebar and tab bar do not
 * vanish on the way there and back.
 */
const SIGNED_IN_APP_PAGES: readonly string[] = ['/what-you-can-do', '/ways-to-pay'];

/**
 * getRouteSurface, given who is looking. Shell chrome (AppShell, the tab bar)
 * reads this; everything that only needs the route's own class keeps
 * getRouteSurface.
 */
export function getShellSurface(pathname: string, signedIn: boolean): RouteSurface {
  const surface = getRouteSurface(pathname);
  return surface === 'public' && signedIn && SIGNED_IN_APP_PAGES.includes(pathname)
    ? 'app'
    : surface;
}

/** Shell chrome overrides for routes that need a focused, low-distraction layout. */
export interface RouteChrome {
  hideMobileBottomNav: boolean;
  /** Fixed-height messaging reserves the bottom bar inside its own frame. */
  ownsMobileNavClearance: boolean;
  preferCollapsedSidebar: boolean;
  /** The floating Cat launcher. Hidden where a conversation IS the page. */
  hideGlobalCat: boolean;
  /**
   * On a phone the chat is the whole screen: no app header above it (its
   * own toolbar floats over the conversation and carries the way home), the
   * content height is the viewport. The ChatGPT and Claude apps' layout
   * (owner, 2026-10-21: the Cat page still wore the app header and a second
   * toolbar row). From md up the shell stays.
   */
  immersiveChat: boolean;
  /**
   * From md up the Loki feedback launcher is the slim edge tab (its host
   * contract, `data-fc-place="tab"`), not a round button over the page. False
   * beside a conversation, whose composer reaches the edge: there, and on
   * every phone, it is "Report a problem" in the account menu (FeedbackInMenu).
   */
  feedbackTab: boolean;
  /**
   * The page already has its one orange action (a pay page's "Pay CHF 20",
   * the home page's "Claim your link"), so the header's sign-up steps down to
   * outline: two orange buttons on one screen leave the person guessing which
   * one is the action.
   */
  quietHeaderSignup: boolean;
  /**
   * The separate app this route belongs to (config/own-apps.ts), or null.
   * A separate app lives at an OrangeCat address but brings its own bar, in
   * place of the site's header, sidebar, footer and tab bar (owner,
   * 2026-11-15: OrangeCat is so large that some things need to be their own
   * app, installable on their own).
   */
  ownApp: OwnAppId | null;
}

export type OwnAppId = 'calendar' | 'messages' | 'catbot';

/**
 * Catbot's address: the one list of bots, people and groups, and the open
 * chat. It was /companions/talk, which forwards here.
 */
export const CATBOT_PATH = '/catbot';

/**
 * Which separate app owns a path. The paths live here, beside the routes;
 * everything else about each app (name, mark, sections) is config/own-apps.ts.
 */
export function ownAppIdFor(pathname: string): OwnAppId | null {
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  if (under(ROUTES.DASHBOARD.CALENDAR) || under(ROUTES.DASHBOARD.TASKS)) {
    return 'calendar';
  }
  if (under(ROUTES.MESSAGES)) {
    return 'messages';
  }
  if (under(CATBOT_PATH)) {
    return 'catbot';
  }
  return null;
}

/** One person's pay page (/pay/<username>), not the /pay landing. */
export function isPayPagePath(pathname: string): boolean {
  return /^\/pay\/[^/]+\/?$/.test(pathname);
}

/** True on a profile claim link (/claim/<token>). */
export function isClaimPath(pathname: string): boolean {
  return /^\/claim\/[^/]+\/?$/.test(pathname);
}

/** True when the pathname is the Cat hub (or a sub-route of it). SSOT — do
 * not re-implement with ad-hoc `startsWith('/dashboard/cat')` checks. */
export function isCatHubPath(pathname: string): boolean {
  return pathname === '/dashboard/cat' || pathname.startsWith('/dashboard/cat/');
}

/**
 * True in Catbot (/catbot) and at its old addresses, which forward there
 * (/companions/talk, /companions/<id>/talk): the conversation is the page.
 */
export function isCompanionTalkPath(pathname: string): boolean {
  return (
    /^\/catbot\/?$/.test(pathname) ||
    /^\/companions\/talk\/?$/.test(pathname) ||
    /^\/companions\/[^/]+\/talk\/?$/.test(pathname)
  );
}

/**
 * Per-route shell chrome. Sidebar collapse, mobile nav, and similar decisions
 * must derive from this — do not branch on pathname in layout components.
 */
export function getRouteChrome(pathname: string): RouteChrome {
  const focus =
    isCatHubPath(pathname) || isCompanionTalkPath(pathname) || isArticleEditorPath(pathname);
  return {
    hideMobileBottomNav: focus,
    ownsMobileNavClearance: matchesPrefix(pathname, [ROUTES.MESSAGES]),
    preferCollapsedSidebar: focus,
    // A create/edit form has its own Cat (the "Fill with AI" bar at the top).
    // The floating button over it was a second Cat on the same screen, and it
    // sat on the right edge of the inputs and the submit row.
    // The profile editor is the exception: it has no "Fill with AI" bar, and
    // filling your profile by talking to Cat (update_profile) is the promised
    // way in — hiding the launcher there left no chat at all.
    // Messages is a conversation too, and its composer has its own "Ask Cat"
    // button (and @cat). The floating circle sat on top of Send (seen live
    // 2026-11-10 at 1366px), so it yields there as well.
    hideGlobalCat:
      focus ||
      matchesPrefix(pathname, [ROUTES.MESSAGES]) ||
      (isEntityFormPath(pathname) && !isProfileEditorPath(pathname)),
    immersiveChat: isCatHubPath(pathname),
    feedbackTab: !isCompanionTalkPath(pathname) && !matchesPrefix(pathname, [ROUTES.MESSAGES]),
    // The claim page's one orange action is "Create an account & claim it".
    quietHeaderSignup: isPayPagePath(pathname) || pathname === '/' || isClaimPath(pathname),
    ownApp: ownAppIdFor(pathname),
  };
}

/** The own-profile editor (/dashboard/info/edit). */
export function isProfileEditorPath(pathname: string): boolean {
  return /^\/dashboard\/info\/edit\/?$/.test(pathname);
}

/** A create or edit form: /…/create, /…/<id>/edit. */
export function isEntityFormPath(pathname: string): boolean {
  return /\/(create|edit)\/?$/.test(pathname);
}

// =============================================================================
// Back-compat wrappers — prefer getRouteSurface in new code.
// These exist so we don't have to rename every caller in one PR.
// =============================================================================

/**
 * Returns the legacy five-bucket classifier. Prefer `getRouteSurface`.
 */
export function getRouteContext(pathname: string): RouteContext {
  const surface = getRouteSurface(pathname);
  if (surface === 'auth') {
    return 'auth';
  }
  if (surface === 'app') {
    return 'authenticated';
  }
  if (matchesPrefix(pathname, ROUTE_CONTEXTS.universal)) {
    return 'universal';
  }
  if (matchesPrefix(pathname, ROUTE_CONTEXTS.contextual)) {
    return 'contextual';
  }
  return 'public';
}

/**
 * In-app routes that make no sense signed out: the edge middleware sends a
 * signed-out visitor to sign in before the page renders. Every other 'app'
 * surface (discover, products, events, /collaborate's open-roles board…)
 * stays browsable signed out and gates its own actions.
 *
 * Prefix match, so `/profile/` (trailing slash) is the own-profile editor and
 * leaves the public `/profiles` alone.
 */
export const SIGN_IN_REQUIRED_PREFIXES = [
  '/dashboard',
  '/settings',
  '/timeline',
  '/messages',
  // Not '/post': a public post is readable signed out at /post/<id>, the URL
  // people share. What a post shows a reader is decided by the database
  // (timeline_events RLS), not by this list.
  '/ai-chat',
  '/profile/',
  // The "Following" feed: signed out it can only say "Please sign in".
  '/home',
] as const;

/**
 * Which form a signed-out person meets when sign-in is required.
 *
 * Sign-in by default: someone opening /dashboard, /settings or /messages
 * without a session is almost always a returning person on a new device or
 * after a timeout. Sign-up only where a newcomer is the likely visitor:
 *   - a create form ("Create your account" is what they are doing);
 *   - the Cat, which the public "What do you want to do?" box sends a sentence
 *     to, when this browser has never held a session (no `sb-*` cookie).
 */
export function signInModeFor(pathname: string, hasHeldSession: boolean): 'login' | 'register' {
  if (/\/create(\/|$)/.test(pathname)) {
    return 'register';
  }
  if (!hasHeldSession && pathname.startsWith(ROUTES.DASHBOARD.CAT)) {
    return 'register';
  }
  return 'login';
}

/** True when the middleware must see a signed-in user before the page renders. */
export function requiresSignIn(pathname: string): boolean {
  return (
    getRouteSurface(pathname) === 'app' &&
    SIGN_IN_REQUIRED_PREFIXES.some(route => pathname.startsWith(route))
  );
}

/**
 * True for in-app surfaces. Prefer `getRouteSurface(p) === 'app'`.
 */
export function isAuthenticatedRoute(pathname: string): boolean {
  return getRouteSurface(pathname) === 'app';
}

/**
 * Footer is shown only on public/marketing routes — not in-app, not auth.
 * Derives from the surface SSOT.
 */
export function shouldShowFooter(pathname: string): boolean {
  return getRouteSurface(pathname) === 'public';
}

/**
 * Sidebar shows on in-app surfaces. Prefer `getRouteSurface(p) === 'app'`.
 */
export function shouldShowSidebar(pathname: string): boolean {
  return getRouteSurface(pathname) === 'app';
}

/**
 * True for marketing/auth routes. Prefer `getRouteSurface(p) !== 'app'`.
 */
export function isPublicRoute(pathname: string): boolean {
  return getRouteSurface(pathname) !== 'app';
}

/**
 * DOM id of a category card on the Cat permissions page.
 *
 * Both ends of the deep link derive from here — the page renders this id, and
 * ROUTES.DASHBOARD.CAT_PERMISSIONS_CATEGORY builds the href — so a renamed or
 * added category can never leave a failure notice pointing at an anchor that
 * does not exist.
 */
export function catPermissionAnchorId(category: string): string {
  return `category-${category}`;
}

/**
 * Route Constants
 *
 * Centralized route definitions for programmatic route generation.
 * Use these constants instead of hardcoded strings throughout the application.
 */
export const ROUTES = {
  // Public routes
  HOME: '/',
  AUTH: '/auth',
  AUTH_LOGIN: '/auth?mode=login',
  AUTH_REGISTER: '/auth?mode=register',
  AUTH_FORGOT_PASSWORD: '/auth?mode=forgot',
  AUTH_RESET_PASSWORD: '/auth/reset-password',
  /** Catbot's desktop app signing in through the browser (config/catbot-desktop.ts). */
  AUTH_DESKTOP: '/auth/desktop',
  AUTH_DESKTOP_START: '/auth/desktop/start',
  AUTH_DESKTOP_FINISH: '/auth/desktop/finish',
  /** The recovery branch for a person who cannot reach their inbox. */
  AUTH_NO_EMAIL: '/auth/cant-get-email',
  AUTH_CALLBACK: '/auth/callback',
  AUTH_SIGNOUT: '/auth/signout',
  DISCOVER: '/discover',
  CREATE: '/create',
  STUDIO: '/studio',
  /** Say what you need; the Cat prices it and drafts the page. */
  RAISE: '/raise',
  STUDY_BITCOIN: '/study-bitcoin',
  BITCOIN_WALLET_GUIDE: '/bitcoin-wallet-guide',
  ONBOARDING: {
    // The live surface is INTELLIGENT — the standard multi-step wizard
    // was removed on 2026-06-05. Bare /onboarding is a 308 to it in
    // next.config.js (old bookmarks), not a page.
    INTELLIGENT: '/onboarding/intelligent',
  },
  COMMUNITY: '/community',
  GOVERNANCE: '/governance',
  ECOSYSTEM: '/ecosystem',
  ABOUT: '/about',
  /** The studio behind OrangeCat (bitbaum). */
  HOW_IT_WORKS: '/how-it-works',
  /** The map: every capability in the visitor's words, with a Start on each. */
  WHAT_YOU_CAN_DO: '/what-you-can-do',
  /** Redirects to bitbaum's builder directory — builders live there (ECOSYSTEM.studio.buildersUrl). */
  BUILDERS: '/builders',
  /** The old address of BUILDERS, kept because it was linked; same redirect. */
  PARTNERS: '/partners',
  BLOG: '/blog',
  RSS: '/rss.xml',
  CHANGELOG: '/changelog',
  ROADMAP: '/roadmap',
  WHITEPAPER: '/whitepaper',
  ARTICLES: '/articles',
  ARTICLES_NEW: '/articles/new',
  ARTICLE: (slug: string) => `/articles/${slug}`,
  ARTICLE_EDIT: (slug: string) => `/articles/${slug}/edit`,
  /** A wall post and its thread; public posts are readable signed out. */
  POST: (id: string) => `/post/${id}`,
  DOCS: '/docs',
  /** Canonical explanation of the four ways Cat can be powered. */
  HOW_CAT_RUNS: '/docs/how-cat-runs',
  /** For developers: add "Sign in with OrangeCat" to any site. */
  SIGN_IN_WITH_ORANGECAT: '/docs/sign-in-with-orangecat',
  FAQ: '/faq',
  /** Catbot as an app for a computer (config/catbot-desktop.ts). */
  DOWNLOAD: '/download',
  FEEDBACK: '/feedback',
  PRICING: '/pricing',
  SUPPORT: '/support',
  PRIVACY: '/privacy',
  TERMS: '/terms',
  STATUS: '/status',
  SECURITY: '/security',
  /** "Steal the cat": use it, or take the MIT code and own your copy. */
  STEAL: '/steal',
  DISCOVER_TYPE: (type: string) => `/discover?type=${type}`,
  DISCOVER_TRENDING: '/discover?trending=true',

  // Project routes
  PROJECTS: {
    LIST: ENTITY_REGISTRY['project'].publicBasePath,
    CREATE: ENTITY_REGISTRY['project'].createPath,
    VIEW: (id: string) => `${ENTITY_REGISTRY['project'].publicBasePath}/${id}`,
    EDIT: (id: string) => `${ENTITY_REGISTRY['project'].createPath}?edit=${id}`,
    /** The owner's side of the investor room (ADR-0012). */
    ROOM: (id: string) => `${ENTITY_REGISTRY['project'].publicBasePath}/${id}/room`,
    /** The owner's deck editor (@bitbaum/deckkit). */
    ROOM_DECK: (id: string) => `${ENTITY_REGISTRY['project'].publicBasePath}/${id}/room/deck`,
  },

  // Public entity routes
  PRODUCTS: {
    VIEW: (id: string) => `${ENTITY_REGISTRY['product'].publicBasePath}/${id}`,
  },
  SERVICES: {
    VIEW: (id: string) => `${ENTITY_REGISTRY['service'].publicBasePath}/${id}`,
  },
  CAUSES: {
    VIEW: (id: string) => `${ENTITY_REGISTRY['cause'].publicBasePath}/${id}`,
  },
  CIRCLES: {
    VIEW: (id: string) => `${ENTITY_REGISTRY['circle'].publicBasePath}/${id}`,
  },
  LOANS: {
    VIEW: (id: string) => `${ENTITY_REGISTRY['loan'].publicBasePath}/${id}`,
  },
  INVESTMENTS: {
    VIEW: (id: string) => `${ENTITY_REGISTRY['investment'].publicBasePath}/${id}`,
  },
  EVENTS: {
    VIEW: (id: string) => `${ENTITY_REGISTRY['event'].publicBasePath}/${id}`,
  },
  WISHLISTS: {
    VIEW: (id: string) => `${ENTITY_REGISTRY['wishlist'].publicBasePath}/${id}`,
  },
  RESEARCH: {
    VIEW: (id: string) => `${ENTITY_REGISTRY['research'].publicBasePath}/${id}`,
  },
  AI_ASSISTANTS: {
    VIEW: (id: string) => `${ENTITY_REGISTRY['ai_assistant'].publicBasePath}/${id}`,
    /** Catbot: every bot, person and group in one list, and the open chat beside it. */
    TALK: CATBOT_PATH,
    /** The Cat, as the first row of the list. */
    TALK_CAT: `${CATBOT_PATH}?with=cat`,
    TALK_WITH: (id: string) => `${CATBOT_PATH}?with=${encodeURIComponent(id)}`,
    /** The list with the sheet that makes a bot already open: a name, a picture, done. */
    TALK_NEW: `${CATBOT_PATH}?new=bot`,
    TALK_ROOM: (roomId: string) => `${CATBOT_PATH}?room=${encodeURIComponent(roomId)}`,
    TALK_FLEET: (slug: string) => `${CATBOT_PATH}?with=fleet:${encodeURIComponent(slug)}`,
    /** A conversation with a person, or a group with people in it. */
    TALK_PEOPLE: (conversationId: string) =>
      `${CATBOT_PATH}?c=${encodeURIComponent(conversationId)}`,
  },
  ASSETS: {
    VIEW: (id: string) => `${ENTITY_REGISTRY['asset'].publicBasePath}/${id}`,
  },
  // `/wallets` is the "get a Bitcoin wallet" education page; `/wallets/<id>` is
  // one wallet's own page. The registry has declared publicBasePath for the
  // wallet entity all along — only the detail route was missing.
  WALLETS: {
    LIST: ENTITY_REGISTRY['wallet'].publicBasePath,
    VIEW: (id: string) => `${ENTITY_REGISTRY['wallet'].publicBasePath}/${id}`,
  },
  // One entity's own money: what came in for it, what is still held, what was
  // spent — even when its wallet also receives for other things.
  LEDGERS: {
    VIEW: (entityType: string, entityId: string) => `/ledgers/${entityType}/${entityId}`,
  },
  GROUPS: {
    LIST: ENTITY_REGISTRY['group'].publicBasePath,
    VIEW: (slug: string) => `${ENTITY_REGISTRY['group'].publicBasePath}/${slug}`,
  },

  /** The back office, for the people who run OrangeCat. A 404 for everybody else. */
  MANAGE: '/manage',

  // Dashboard routes
  DASHBOARD: {
    HOME: '/dashboard',
    PROJECTS: ENTITY_REGISTRY['project'].basePath,
    PROJECTS_CREATE: ENTITY_REGISTRY['project'].createPath,
    ANALYTICS: '/dashboard/analytics',
    INFO: '/dashboard/info',
    INFO_EDIT: '/dashboard/info/edit',
    PEOPLE: '/dashboard/people',
    WALLETS: ENTITY_REGISTRY['wallet'].basePath,
    WALLETS_CREATE: ENTITY_REGISTRY['wallet'].createPath,
    /** Opens the wallet form on the connection field, for someone who came to send. */
    WALLETS_FOR_SEND: `${ENTITY_REGISTRY['wallet'].basePath}?for=send`,
    GROUPS: ENTITY_REGISTRY['group'].basePath,
    GROUPS_CREATE: ENTITY_REGISTRY['group'].createPath,
    ASSETS: ENTITY_REGISTRY['asset'].basePath,
    ASSETS_CREATE: ENTITY_REGISTRY['asset'].createPath,
    LOANS: ENTITY_REGISTRY['loan'].basePath,
    LOANS_CREATE: ENTITY_REGISTRY['loan'].createPath,
    INVESTMENTS: ENTITY_REGISTRY['investment'].basePath,
    INVESTMENTS_CREATE: ENTITY_REGISTRY['investment'].createPath,
    EVENTS: ENTITY_REGISTRY['event'].basePath,
    EVENTS_CREATE: ENTITY_REGISTRY['event'].createPath,
    STORE: ENTITY_REGISTRY['product'].basePath,
    STORE_CREATE: ENTITY_REGISTRY['product'].createPath,
    SERVICES: ENTITY_REGISTRY['service'].basePath,
    SERVICES_CREATE: ENTITY_REGISTRY['service'].createPath,
    CAUSES: ENTITY_REGISTRY['cause'].basePath,
    CAUSES_CREATE: ENTITY_REGISTRY['cause'].createPath,
    CIRCLES: ENTITY_REGISTRY['circle'].basePath,
    CIRCLES_CREATE: ENTITY_REGISTRY['circle'].createPath,
    AI_ASSISTANTS: ENTITY_REGISTRY['ai_assistant'].basePath,
    AI_ASSISTANTS_CREATE: ENTITY_REGISTRY['ai_assistant'].createPath,
    WISHLISTS: ENTITY_REGISTRY['wishlist'].basePath,
    /** Your own calendar: entries, what falls due, a connected Google calendar. */
    CALENDAR: '/dashboard/calendar',
    TASKS: '/dashboard/tasks',
    TASKS_NEW: '/dashboard/tasks/new',
    TASKS_VIEW: (id: string) => `/dashboard/tasks/${id}`,
    TASKS_ANALYTICS: '/dashboard/tasks/analytics',
    RESEARCH: ENTITY_REGISTRY['research'].basePath,
    BOOKINGS: '/dashboard/bookings',
    BOOKINGS_VIEW: (id: string) => `/dashboard/bookings/${id}`,
    CAT: '/dashboard/cat',
    /** Everything about Cat in one page: knows · sees · can do · runs on. */
    CAT_SETTINGS: '/dashboard/cat/settings',
    CAT_PERMISSIONS: '/dashboard/cat/permissions',
    /** Deep link straight to one category's card (see catPermissionAnchorId). */
    CAT_PERMISSIONS_CATEGORY: (category: string) =>
      `/dashboard/cat/permissions#${catPermissionAnchorId(category)}`,
    DOCUMENTS: ENTITY_REGISTRY['document'].basePath,
    DOCUMENTS_CREATE: ENTITY_REGISTRY['document'].createPath,
    /** Everything the person made or joined, in one list. */
    THINGS: '/dashboard/things',
    /** Income, debts, the civic split and a labelled tax estimate, in one place. */
    FINANCES: '/dashboard/finances',
    /** Every deal you were part of, and reviewing the other side (ADR-0010). */
    DEALS: '/dashboard/deals',
    /** One deal that went wrong: its two sides and the person they chose. */
    DEAL_PROBLEM: (id: string) => `/dashboard/deals/problems/${id}`,
    /** Every paid order you are a side of: who, what, their note, the reference. */
    ORDERS: '/dashboard/orders',
    /** Where a person declares how they would split their public money. */
    CIVIC_SPLIT: '/dashboard/civic-split',
    /** Where an invitee answers a group invitation (the notification links here). */
    INVITATION: (id: string) => `/dashboard/invitations/${encodeURIComponent(id)}`,
    PROFILE_CLAIMS: '/dashboard/profile-claims',
    PROFILE_CLAIMS_NEW: '/dashboard/profile-claims/new',
    /** Where creating for someone else lands: the link, and a way to send it. */
    PROFILE_CLAIMS_SHARE: (claimId: string) =>
      `/dashboard/profile-claims/${encodeURIComponent(claimId)}/share`,
    // Note: there is no /dashboard/settings page. Account settings live at
    // ROUTES.SETTINGS; AI settings at ROUTES.SETTINGS_AI.
  },

  // Profile routes (authenticated - own profile)
  PROFILE: {
    SELF: '/profile',
    VIEW: (username: string) => `/profile/${username}`,
    EDIT: '/dashboard/info',
    // Note: there is no /profile/settings page; account settings live at
    // ROUTES.SETTINGS.
  },

  // Public profile routes (shareable)
  PROFILES: {
    VIEW: publicProfilePath,
    ME: '/profiles/me',
  },

  /** Public, no-account-needed landing for a pre-drafted profile. */
  // Takes the claim TOKEN, not the row id: the id addresses a claim for its
  // creator, the token is the credential that travels in the link.
  CLAIM: (claimToken: string) => `/claim/${encodeURIComponent(claimToken)}`,
  GROUPS_JOIN: (token: string) => `/groups/join/${encodeURIComponent(token)}`,
  /** An investor room, as the person it was sent to opens it (ADR-0012). */
  ROOM: (token: string) => `/room/${encodeURIComponent(token)}`,
  /** The room's deck, presented, as the person the link was sent to sees it. */
  ROOM_DECK: (token: string) => `/room/${encodeURIComponent(token)}/deck`,
  /** Something inside a room, followed through the room so the open is seen. */
  ROOM_OPEN: (token: string, what: string, index?: number) =>
    `/room/${encodeURIComponent(token)}/open/${what}${index === undefined ? '' : `?n=${index}`}`,

  // Timeline routes
  TIMELINE: '/timeline',
  /** Share on OrangeCat — the composer, prefilled from ?url&title&text (config/share.ts). */
  SHARE: '/share',
  /** Owner's "get paid" screen — one tap to a scannable QR. */
  RECEIVE: '/receive',
  /** Receive with the "add a way to be paid" sheet open on one rail. */
  RECEIVE_ADD: (method: string) => `/receive?add=${encodeURIComponent(method)}`,
  /** Public, account-free page a payer lands on. The shareable half of RECEIVE. */
  PAY_LANDING: '/pay',
  PAY: (username: string) => `/pay/${encodeURIComponent(username)}`,
  /** Outbound half of the money surface — pay a person or a pasted invoice. */
  SEND: '/send',
  /** Person-to-person asks for money, both directions. */
  REQUESTS: '/requests',
  /** Trades with no money in between: the list, a new proposal, one barter. */
  /** Things and help people give away. No price, nothing owed. */
  GIFTS: '/gifts',
  /** Money somebody adds on top of what others give to a few projects. */
  MATCHING: '/matching',
  MATCHING_POT: (id: string) => `/matching/${encodeURIComponent(id)}`,
  BARTER: '/barter',
  BARTER_NEW: '/barter/new',
  BARTER_DETAIL: (id: string) => `/barter/${encodeURIComponent(id)}`,
  /** Every way people pay each other: what it is, who runs it, how to start. */
  WAYS_TO_PAY: '/ways-to-pay',
  // Personalized "Following" home feed (people/projects you follow)
  FEED: '/home',
  // Open-roles collaborator board (project_roles)
  COLLABORATE: '/collaborate',

  // Messages routes
  MESSAGES: '/messages',
  MESSAGE_CONVERSATION: (conversationId: string) => `/messages/${conversationId}`,
  // Same conversation via query param (keeps the split-pane list view mounted)
  MESSAGES_WITH_CONVERSATION: (conversationId: string) => `/messages?id=${conversationId}`,
  /** Open (or start) the conversation with one person — the profile's Message button and the pay page's Ask. */
  MESSAGES_TO: (profileId: string, draft?: MessageDraftKey) =>
    `/messages?to=${encodeURIComponent(profileId)}${draft ? `&draft=${draft}` : ''}`,

  // Settings routes
  SETTINGS: '/settings',
  SETTINGS_AI: '/settings/ai',
  SETTINGS_AI_ONBOARDING: '/settings/ai/onboarding',
  SETTINGS_INTEGRATIONS: '/settings/integrations',
  SETTINGS_NOTIFICATIONS: '/settings/notifications',
  SETTINGS_MEMORY: '/settings/memory',
  SETTINGS_USAGE: '/settings/usage',
  SETTINGS_PREFERENCES: '/settings/preferences',
} as const;
