/**
 * Which OrangeCat page a link in a post points at — so the timeline can draw
 * the page's own card from our own data instead of printing a truncated URL.
 *
 * Sharing an article to the timeline used to post its title and a bare
 * "orangecat.ch/articles/scythia-notes-towa…" right above the publish post's
 * proper ARTICLE card: the same article, two looks (orangecat.ch,
 * 2026-11-15). A link to one of our pages is now read here, resolved from the
 * database (src/services/unfurl), and drawn as the same card.
 *
 * Pure: no I/O, no React. Tested.
 */

import { APP_DOMAIN, SITE_URL } from '@/config/brand';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { ENTITY_CARD_TYPES, type EntityCardType } from '@/lib/og/entity-card-types';

export type InternalLink =
  | { kind: 'article'; slug: string }
  | { kind: 'post'; id: string }
  | { kind: 'profile'; username: string }
  | { kind: 'pay'; username: string }
  | { kind: 'project'; id: string }
  | { kind: 'group'; slug: string }
  | { kind: 'entity'; type: EntityCardType; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A handle or slug as a URL segment carries it; anything else is not ours to read. */
const SEGMENT = /^[\w.+-]{1,120}$/;

/** Hosts that are this site. */
function ownHosts(siteUrl: string): Set<string> {
  const hosts = new Set([APP_DOMAIN, `www.${APP_DOMAIN}`]);
  try {
    hosts.add(new URL(siteUrl).host);
  } catch {
    /* a malformed NEXT_PUBLIC_SITE_URL adds nothing */
  }
  return hosts;
}

/** Entity kinds by the first path segment of their public page. */
const ENTITY_BY_BASE = new Map<string, EntityCardType>(
  ENTITY_CARD_TYPES.map(type => [ENTITY_REGISTRY[type].publicBasePath.replace(/^\//, ''), type])
);

const RESERVED = new Set(['new', 'create', 'me', 'edit']);

/** The page an absolute URL points at, when it is one of ours that has a card. */
export function parseInternalLink(raw: string, siteUrl: string = SITE_URL): InternalLink | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || !ownHosts(siteUrl).has(url.host)) {
    return null;
  }
  const parts = url.pathname
    .split('/')
    .filter(Boolean)
    .map(part => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
  if (parts.length !== 2) {
    return null;
  }
  const [base, key] = parts as [string, string];
  if (!SEGMENT.test(key) || RESERVED.has(key)) {
    return null;
  }
  switch (base) {
    case 'articles':
      return { kind: 'article', slug: key };
    case 'post':
      return UUID.test(key) ? { kind: 'post', id: key } : null;
    case 'profiles':
      return { kind: 'profile', username: key };
    case 'pay':
      return { kind: 'pay', username: key };
    case 'projects':
      return UUID.test(key) ? { kind: 'project', id: key } : null;
    case 'groups':
      return { kind: 'group', slug: key };
  }
  const type = ENTITY_BY_BASE.get(base);
  return type && UUID.test(key) ? { kind: 'entity', type, id: key } : null;
}

/** Bare URLs as the post renderer finds them (src/utils/markdown/inline.tsx). */
const URL_IN_TEXT = /https?:\/\/[^\s<>[\]{}|\\^`"']+/g;

/** A URL as written, without the sentence's closing punctuation. */
function trimUrl(url: string): string {
  return url.replace(/[.,;:!?)]+$/, '');
}

/** The first link in a post that points at one of our pages, and what it is. */
export function findInternalLink(
  text: string,
  siteUrl: string = SITE_URL
): { url: string; link: InternalLink } | null {
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const url = trimUrl(match[0]);
    const link = parseInternalLink(url, siteUrl);
    if (link) {
      return { url, link };
    }
  }
  return null;
}

/**
 * The post's words once the card shows the link: the URL taken out, and the
 * blank lines it leaves. A post that said only the page's title (what "Post on
 * OrangeCat" used to prefill) says nothing the card does not, so it is empty.
 */
export function wordsBesideCard(text: string, url: string, cardTitle?: string | null): string {
  const rest = text
    .split(url)
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (cardTitle && normalize(rest) === normalize(cardTitle)) {
    return '';
  }
  return rest;
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * A link as a person would print it: the host without "www.", then the path,
 * cut at a "/" or "-" with an ellipsis rather than mid-word. The old renderer
 * cut every URL at 40 characters wherever that fell ("scythia-notes-towa...").
 */
export function displayUrl(raw: string, max = 38): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw.length > max ? `${raw.slice(0, max - 1)}…` : raw;
  }
  const host = url.host.replace(/^www\./, '');
  const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
  const shown = `${host}${path}`;
  if (shown.length <= max) {
    return shown;
  }
  const cut = shown.slice(0, max - 1);
  const at = Math.max(cut.lastIndexOf('/'), cut.lastIndexOf('-'));
  return `${at > host.length ? cut.slice(0, at) : cut}…`;
}
