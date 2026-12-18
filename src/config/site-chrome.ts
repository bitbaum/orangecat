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
 * The header's items as sitekit menu groups. A parent with children is a
 * group under its own name. sitekit's grouped menu holds groups only, so a run
 * of plain links between them becomes a group named after its links
 * ("Pricing & Blog") in the same place.
 */
export function toSiteNavGroups(items: NavigationItem[]): SiteNavLinkGroup[] {
  const groups: SiteNavLinkGroup[] = [];
  let loose: Array<NavigationItem & { href: string }> = [];
  const flush = () => {
    if (loose.length > 0) {
      groups.push({
        label: loose.map(item => item.name).join(' & '),
        items: loose.map(toSiteNavLink),
      });
      loose = [];
    }
  };
  for (const item of items) {
    if (item.children && item.children.length > 0) {
      flush();
      groups.push({ label: item.name, items: item.children.filter(hasHref).map(toSiteNavLink) });
    } else if (hasHref(item)) {
      loose.push(item);
    }
  }
  flush();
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
