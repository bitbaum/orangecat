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
import { APP_DOMAIN, APP_NAME, APP_PROMISE, APP_TAGLINE } from '@/config/brand';
import { footerNavigation, type NavigationItem } from '@/config/navigation';

export const siteChrome: SiteChrome = {
  name: APP_NAME,
  tagline: APP_TAGLINE,
  footerNote: APP_PROMISE,
};

/**
 * OrangeCat and its sibling apps on its own domain: links to them open in the
 * same tab, like any page of the site. Every other outside link opens a new one.
 */
export const SAME_TAB_HOSTS = [APP_DOMAIN, `*.${APP_DOMAIN}`];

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
 * On a wide screen a plain top-level link (Pricing, Blog) is a link beside the
 * panels (toSiteNavItems); the phone sheet shows groups only, so there it
 * joins the group before it. The first group is `primary`: on a phone the
 * menu shows its places first, large.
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

/** The header's plain top-level links (Pricing, Blog), shown beside the panels. */
export function toSiteNavItems(items: NavigationItem[]): NavLink[] {
  return items
    .filter(item => !(item.children && item.children.length > 0))
    .filter(hasHref)
    .map(toSiteNavLink);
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
