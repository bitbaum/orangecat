/**
 * OrangeCat's separate apps: one entry per app, the single source for its
 * name, mark, sections and install manifest. Which paths belong to which app
 * is ownAppIdFor (config/routes.ts).
 *
 * Each app is BOTH a part of OrangeCat and an app of its own (owner,
 * 2026-11-16: "by all means let's have a separate app, but people should be
 * able to view it in OrangeCat"). Opened from OrangeCat — a link, the
 * sidebar, a typed /messages — its pages wear OrangeCat's chrome like any
 * other page. Only a window launched as the installed app (its manifest's
 * start_url carries OWN_APP_LAUNCH_PARAM, remembered for that window by
 * useLaunchedOwnApp) gets the app's own bar (OwnAppBar) instead. Each app's
 * layout takes its metadata from ownAppMetadata, and
 * scripts/generate-own-app-assets.mjs writes its manifest and icons.
 */

import type { Metadata } from 'next';
import { APP_NAME } from './brand';
import { CALENDAR_MARK, CATBOT_MARK, MESSAGES_MARK } from './app-marks';
import { ROUTES, ownAppIdFor, type OwnAppId } from './routes';
import type { MarkDefinition } from './marks/types';

export interface OwnAppSection {
  name: string;
  href: string;
}

export interface OwnApp {
  id: OwnAppId;
  /** On the home screen and in the app's bar. */
  name: string;
  /** A name that stands without OrangeCat's in front of it ("Catbot"). */
  ownName?: boolean;
  description: string;
  mark: MarkDefinition;
  /** Where the installed app opens. */
  startUrl: string;
  /** The installed app's reach: links inside it stay in its window. */
  scope: string;
  /** Parts of the app, shown as tabs in its bar (none for a one-screen app). */
  sections: readonly OwnAppSection[];
  categories: readonly string[];
}

export const OWN_APPS: Record<OwnAppId, OwnApp> = {
  calendar: {
    id: 'calendar',
    name: 'Calendar',
    description: 'Your days, the calendars you linked, and your to-do list, in one place.',
    mark: CALENDAR_MARK,
    startUrl: ROUTES.DASHBOARD.CALENDAR,
    // Calendar and To-do are two paths under /dashboard; the scope that holds
    // both is /dashboard/, so the other dashboard pages open in this window
    // too, under its bar, with the way back to OrangeCat in reach.
    scope: '/dashboard/',
    sections: [
      { name: 'Calendar', href: ROUTES.DASHBOARD.CALENDAR },
      { name: 'To-do', href: ROUTES.DASHBOARD.TASKS },
    ],
    categories: ['productivity', 'lifestyle'],
  },
  messages: {
    id: 'messages',
    name: 'Messages',
    description: 'Private messages with people, groups and your bots.',
    mark: MESSAGES_MARK,
    startUrl: ROUTES.MESSAGES,
    scope: ROUTES.MESSAGES,
    sections: [],
    categories: ['social', 'communication'],
  },
  catbot: {
    id: 'catbot',
    name: 'Catbot',
    ownName: true,
    description: 'Your bots, the people you write to and your groups, in one list.',
    mark: CATBOT_MARK,
    startUrl: ROUTES.AI_ASSISTANTS.TALK,
    scope: ROUTES.AI_ASSISTANTS.TALK,
    sections: [],
    categories: ['productivity', 'communication'],
  },
};

/**
 * The query parameter the installed app opens with (`/messages?app=messages`).
 * It is what tells a window it is the separate app and not an OrangeCat tab:
 * display-mode alone cannot, because OrangeCat itself installs standalone too.
 */
export const OWN_APP_LAUNCH_PARAM = 'app';

/** Where the installed app opens: its start page, marked as the app. */
export const ownAppLaunchUrl = (app: OwnApp) => `${app.startUrl}?${OWN_APP_LAUNCH_PARAM}=${app.id}`;

/**
 * The separate app a sign-in leads back to, if it has a name of its own
 * (Catbot): its sign-in screen then says that name, so a person who opened
 * Catbot is not asked to sign in to something else. `from` is the return
 * path the sign-in page was given; only a path on this site counts.
 */
export function ownAppForReturnPath(from: string | null | undefined): OwnApp | null {
  if (!from || !from.startsWith('/') || from.startsWith('//')) {
    return null;
  }
  const id = ownAppIdFor(from.split(/[?#]/)[0] ?? '');
  const app = id ? OWN_APPS[id] : null;
  return app?.ownName ? app : null;
}

export const isOwnAppId = (value: string | null | undefined): value is OwnAppId =>
  !!value && Object.prototype.hasOwnProperty.call(OWN_APPS, value);

/** Where each app's install manifest is served from. */
export const ownAppManifestPath = (id: OwnAppId) => `/${id}.webmanifest`;
/** Each app's icons, written by scripts/generate-own-app-assets.mjs. */
export const ownAppIconPath = (id: OwnAppId, variant: '192' | '512' | '512-maskable' | 'apple') =>
  `/icons/${id}-${variant}.png`;

/**
 * The metadata that makes a route install as its app, not as OrangeCat: its
 * own manifest, home-screen name and icon. Spread into the app's layout or
 * page metadata.
 */
export function ownAppMetadata(id: OwnAppId): Pick<Metadata, 'manifest' | 'icons' | 'appleWebApp'> {
  const app = OWN_APPS[id];
  return {
    manifest: ownAppManifestPath(id),
    icons: { apple: ownAppIconPath(id, 'apple') },
    appleWebApp: { capable: true, title: app.name, statusBarStyle: 'black-translucent' },
  };
}

/** The app's full name, for a manifest: "OrangeCat Messages", or "Catbot". */
export const ownAppFullName = (app: OwnApp) => (app.ownName ? app.name : `${APP_NAME} ${app.name}`);
