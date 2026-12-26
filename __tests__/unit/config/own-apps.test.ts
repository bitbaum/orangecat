/**
 * OrangeCat's separate apps (owner, 2026-11-15: "OrangeCat is so massive that
 * we need separate apps for some things"): Calendar with To-do, Messages and
 * Catbot each own their paths, wear their own bar instead of the site's
 * chrome, and install as themselves. These pin the paths, and that the files
 * scripts/generate-own-app-assets.mjs writes still match the config.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  OWN_APPS,
  ownAppFullName,
  ownAppIconPath,
  ownAppLaunchUrl,
  ownAppManifestPath,
  ownAppMetadata,
} from '@/config/own-apps';
import { ROUTES, getRouteChrome, ownAppIdFor } from '@/config/routes';

const publicFile = (path: string) => join(process.cwd(), 'public', path);

describe('which app a page belongs to', () => {
  it.each([
    [ROUTES.DASHBOARD.CALENDAR, 'calendar'],
    [ROUTES.DASHBOARD.TASKS, 'calendar'],
    [ROUTES.DASHBOARD.TASKS_NEW, 'calendar'],
    [ROUTES.DASHBOARD.TASKS_VIEW('t1'), 'calendar'],
    [ROUTES.MESSAGES, 'messages'],
    ['/messages/abc', 'messages'],
    [ROUTES.AI_ASSISTANTS.TALK, 'catbot'],
    ['/catbot', 'catbot'],
  ])('%s is the %s app', (path, id) => {
    expect(ownAppIdFor(path)).toBe(id);
    expect(getRouteChrome(path).ownApp).toBe(id);
  });

  it.each([
    '/',
    ROUTES.DASHBOARD.HOME,
    ROUTES.DASHBOARD.CAT,
    // The Studio is its own site since 2026-12-18; /studio only forwards there.
    '/studio',
    '/studios',
    '/messagesx',
    '/catbots',
    // Catbot's old address forwards; it is not the app's own page.
    '/companions/talk',
    '/dashboard/things',
  ])('%s stays in OrangeCat', path => {
    expect(ownAppIdFor(path)).toBeNull();
  });
});

describe.each(Object.values(OWN_APPS))('the $name app', app => {
  it('opens on one of its own pages, inside its own reach', () => {
    expect(ownAppIdFor(app.startUrl)).toBe(app.id);
    expect(app.startUrl.startsWith(app.scope.replace(/\/$/, ''))).toBe(true);
    for (const section of app.sections) {
      expect(ownAppIdFor(section.href)).toBe(app.id);
    }
  });

  it('installs as itself: its manifest matches the config', () => {
    const path = publicFile(ownAppManifestPath(app.id));
    expect(existsSync(path), 'run node scripts/generate-own-app-assets.mjs').toBe(true);
    const manifest = JSON.parse(readFileSync(path, 'utf8'));
    expect(manifest).toMatchObject({
      id: app.startUrl,
      name: ownAppFullName(app),
      short_name: app.name,
      // Marked, so the window knows it is the app (useLaunchedOwnApp); the
      // id stays the unmarked start page, so installed apps are not doubled.
      start_url: ownAppLaunchUrl(app),
      scope: app.scope,
      display: 'standalone',
    });
    for (const icon of manifest.icons) {
      expect(existsSync(publicFile(icon.src)), icon.src).toBe(true);
    }
  });

  it('points its pages at that manifest and its home-screen icon', () => {
    const meta = ownAppMetadata(app.id);
    expect(meta.manifest).toBe(ownAppManifestPath(app.id));
    expect(existsSync(publicFile(ownAppIconPath(app.id, 'apple')))).toBe(true);
    expect(meta.appleWebApp).toMatchObject({ title: app.name });
  });
});
