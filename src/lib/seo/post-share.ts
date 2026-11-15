/**
 * What "Share" on a wall post sends out: which URL, and the words beside it.
 *
 * Sharing the publish post of an article to X used to send
 * `Cato: “An experiment I want to try one day. A modern network state that…”
 * orangecat.ch/post/769cbf77-…` — the post's URL instead of the article's,
 * and the author's own name put in front of his own words, the way a
 * stranger quoting him would (orangecat.ch, 2026-11-15). Now:
 *
 *   - a post that IS an article (or says nothing but a link to one of our
 *     pages) shares that page: its URL, so X, Bluesky and WhatsApp draw the
 *     page's own card, and its title and one line as the words;
 *   - your own post shares your words as you wrote them;
 *   - someone else's post is quoted and credited: “…” — Name.
 *
 * Only a PUBLIC post's words travel (isPublicPost); anything else shares its
 * link alone, which only people who can already see it can open.
 *
 * Pure. Tested.
 */

import { firstWords } from '@/lib/og/post-card-data';
import { metaDescription, xPostText } from '@/lib/og/share-line';
import { isPublicPost, postUrl } from '@/lib/seo/post-metadata';
import { wordsBesideCard } from '@/lib/unfurl/internal-link';
import { articleCardFromPost, type LinkCardData } from '@/lib/unfurl/link-card';

export interface PostShareSource {
  id: string;
  visibility: string | null | undefined;
  title?: string | null;
  /** The words the post shows (for a simple repost, the original's). */
  text: string;
  metadata?: { is_article?: unknown; article?: unknown } | null;
  /** Who wrote the words, as the post's byline prints them. */
  authorName: string;
  /** The person sharing wrote these words themselves. */
  viewerIsAuthor: boolean;
  /** A link in the post to one of our pages, and its card once resolved. */
  linked?: { url: string; card: LinkCardData | null | undefined } | null;
}

export interface PostShareTarget {
  url: string;
  /** Hacker News title, email subject, share-sheet title. */
  title: string;
  /** The words beside the link on X, Bluesky, WhatsApp, Telegram. */
  text: string;
  /** Email body / longer description. */
  summary?: string;
  audience: 'public' | 'restricted';
}

const QUOTE_MAX = 200;

function pageTarget(siteUrl: string, card: LinkCardData): PostShareTarget {
  return {
    url: `${siteUrl.replace(/\/+$/, '')}${card.href}`,
    title: card.title,
    text: xPostText(card.title, card.line),
    ...(card.line ? { summary: card.line } : {}),
    audience: 'public',
  };
}

export function postShareTarget(post: PostShareSource, siteUrl: string): PostShareTarget {
  const own = postUrl(siteUrl, post.id);
  if (!isPublicPost(post.visibility)) {
    return { url: own, title: '', text: '', audience: 'restricted' };
  }

  const article = articleCardFromPost({ ...post, description: post.text });
  if (article) {
    return pageTarget(siteUrl, article);
  }

  const linked = post.linked;
  if (linked?.card && !wordsBesideCard(post.text, linked.url, linked.card.title)) {
    return pageTarget(siteUrl, linked.card);
  }

  const words = metaDescription(post.text, QUOTE_MAX);
  const headline = firstWords(post.text) || words;
  const author = post.authorName.trim();
  const text = post.viewerIsAuthor || !author ? words : `“${words}” — ${author}`;
  return {
    url: own,
    title: post.viewerIsAuthor || !author ? headline : `${author}: “${headline}”`,
    text: xPostText(text, null),
    ...(words ? { summary: words } : {}),
    audience: 'public',
  };
}
