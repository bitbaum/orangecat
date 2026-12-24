/**
 * What a link card says — the one shape every OrangeCat page takes when it is
 * linked from a post: the ARTICLE card a publish post shows, and the same
 * frame for a project, a product, a profile, a pay link or another post.
 */

import { ROUTES } from '@/config/routes';

/** The page kinds a card is drawn for. */
export type LinkCardKind = 'article' | 'post' | 'profile' | 'pay' | 'project' | 'group' | 'entity';

export interface LinkCardData {
  kind: LinkCardKind;
  /** The kind as a person reads it, e.g. "Article", "Product" (registry names). */
  label: string;
  title: string;
  /** One line about it (an article's dek, a project's first sentence). */
  line: string | null;
  /** Who made it, printed beside the label; null prints nothing. */
  byline: string | null;
  /** Where the card goes: a path on this site. */
  href: string;
  /** An https picture (a cover, an avatar), or null. */
  image: string | null;
  /** The picture is a face (a person, a companion): drawn round. */
  round: boolean;
  /** What tapping does, e.g. "Read article". */
  action: string;
}

/**
 * An article's cover, wherever the writer stored it. The publish path writes
 * `cover_image`; a newer writer may write `cover_image_url`. Either, https only.
 */
export function articleCover(article: unknown): string | null {
  if (!article || typeof article !== 'object') {
    return null;
  }
  const a = article as { cover_image?: unknown; cover_image_url?: unknown };
  for (const candidate of [a.cover_image_url, a.cover_image]) {
    if (typeof candidate === 'string' && /^https:\/\//i.test(candidate.trim())) {
      return candidate.trim();
    }
  }
  return null;
}

/** The address part of the article a post is, or null when it is not an article. */
export function articleSlugFromPost(post: {
  metadata?: { is_article?: unknown; article?: unknown } | null;
}): string | null {
  const article = post.metadata?.is_article ? post.metadata.article : null;
  const slug =
    article && typeof article === 'object' ? (article as { slug?: unknown }).slug : undefined;
  return typeof slug === 'string' && slug ? slug : null;
}

/**
 * The card a publish post shows for its own article, from the post itself
 * (no read needed: the post IS the article). Null for any other post.
 */
export function articleCardFromPost(post: {
  title?: string | null;
  description?: string | null;
  metadata?: { is_article?: unknown; article?: unknown } | null;
}): LinkCardData | null {
  const slug = articleSlugFromPost(post);
  if (!slug) {
    return null;
  }
  return {
    kind: 'article',
    label: 'Article',
    title: post.title?.trim() || 'Untitled',
    line: post.description?.trim() || null,
    // The post's own header already names its author.
    byline: null,
    href: ROUTES.ARTICLE(slug),
    image: articleCover(post.metadata?.article),
    round: false,
    action: 'Read article',
  };
}
