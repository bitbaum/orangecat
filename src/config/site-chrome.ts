/**
 * OrangeCat's site chrome as configuration for @bitbaum/sitekit.
 *
 * The header and footer are drawn by sitekit (SiteMasthead, SiteFooter); this
 * file only says what goes in them: the name, the line under it, and the
 * navigation from config/navigation.ts in the shape sitekit reads. Nothing
 * here renders.
 */

import type { SiteChrome, SiteNavLink } from '@bitbaum/sitekit';
import type { SiteNavLinkGroup } from '@bitbaum/sitekit/react';
import { APP_NAME, APP_PROMISE, APP_TAGLINE } from '@/config/brand';
import { footerNavigation, type NavigationItem } from '@/config/navigation';

export const siteChrome: SiteChrome = {
  name: APP_NAME,
  tagline: APP_TAGLINE,
  footerNote: APP_PROMISE,
};

type NavLink = SiteNavLink & { description?: string };

const isOutside = (href: string) => /^[a-z][a-z0-9+.-]*:/i.test(href);

/**
 * One configured destination as a sitekit link: an in-site page by `path`
 * (sitekit's paths carry no leading slash, '' is home), anything on another
 * origin by `href`, used verbatim.
 */
export function toSiteNavLink(item: NavigationItem & { href: string }): NavLink {
  const description = item.description ? { description: item.description } : {};
  if (item.external || isOutside(item.href)) {
    return { href: item.href, label: item.name, ...description };
  }
  return { path: item.href.replace(/^\/+/, ''), label: item.name, ...description };
}

const hasHref = (item: NavigationItem): item is NavigationItem & { href: string } => !!item.href;

/**
 * The header's items as sitekit section panels (`menuStyle: 'panels'`): a
 * parent with children is one panel under its own name, as its dropdown was.
 * Panels hold groups only, so a plain top-level link (Pricing, Blog) joins the
 * panel before it. The first panel is `primary`: on a phone the menu shows its
 * places first, large.
 */
export function toSiteNavGroups(items: NavigationItem[]): SiteNavLinkGroup[] {
  const groups: SiteNavLinkGroup[] = [];
  const loose: NavLink[] = [];
  for (const item of items) {
    if (item.children && item.children.length > 0) {
      groups.push({
        label: item.name,
        items: item.children.filter(hasHref).map(toSiteNavLink),
        ...(groups.length === 0 ? { primary: true } : {}),
      });
    } else if (hasHref(item)) {
      const last = groups[groups.length - 1];
      if (last) {
        last.items.push(toSiteNavLink(item));
      } else {
        loose.push(toSiteNavLink(item));
      }
    }
  }
  // Plain links before any group lead the first one.
  if (loose.length > 0 && groups[0]) {
    groups[0].items.unshift(...loose);
  }
  return groups;
}

/** The footer's columns, in the order the footer has always shown them. */
const footerColumns: Array<[string, ReadonlyArray<{ name: string; href: string }>]> = [
  ['Product', footerNavigation.product],
  ['Learn', footerNavigation.learn],
  ['Support', footerNavigation.support],
  ['Ecosystem', footerNavigation.ecosystem],
  ['Legal', footerNavigation.legal],
];

export const footerGroups = footerColumns.map(([label, links]) => ({
  label,
  links: links.map(link => ({ href: link.href, label: link.name })),
}));

/** sitekit compares paths without the leading slash. */
export const toSitePath = (pathname: string | null | undefined) =>
  (pathname ?? '/').replace(/^\/+/, '');
