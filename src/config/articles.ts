/**
 * Articles — SSOT for the long-form text-expression surface.
 *
 * An article is NOT a new ENTITY_REGISTRY entity. It is a long-form POST on
 * `timeline_events`: one row, created through the same `createEventWithVisibility`
 * pipeline as a short post, carrying its long-form payload in `metadata.article`.
 * This gives SSOT (no duplicate table), free feed distribution, and ~¼ the code
 * of a new entity. See the text-expression architecture note.
 *
 * Storage shape (metadata.article on the timeline_events row):
 *   { slug, cover_image?, reading_time, body }   // body = raw markdown
 * plus `metadata.is_article = true` as the discriminator, `title` = article
 * title, and `description` = excerpt (feed + SEO). The feed-distribution RPC
 * (`create_post_with_visibility`) is used UNCHANGED — hence the payload rides in
 * `metadata`, which the RPC persists verbatim. No migration required.
 */

import { slugify } from '@/utils/string';

export const ARTICLE_EVENT_TYPE = 'status_update' as const;

/** Discriminator stored at `metadata.is_article`. */
export const ARTICLE_METADATA_FLAG = 'is_article' as const;

/** Words-per-minute used to estimate reading time. */
const WORDS_PER_MINUTE = 200;

export const ARTICLE_LIMITS = {
  /** Article title. Longer than a post title (120) — a headline, not a snippet. */
  title: 140,
  /** Excerpt / subtitle shown in the feed and SEO description. */
  excerpt: 280,
  /** Markdown body. Generous — this is the whole point of long-form. */
  body: 100_000,
  /** Minimum body length before publishing is allowed. */
  bodyMin: 1,
} as const;

export const ARTICLE_COPY = {
  new: {
    heading: 'Write an article',
    subheading: 'Long-form, Bitcoin-native, free to publish. Yours to keep.',
    titlePlaceholder: 'Title',
    excerptPlaceholder: 'A one-line summary (optional — shown in the feed and previews)',
    bodyPlaceholder: 'Write your article in Markdown…',
    coverLabel: 'Cover image URL (optional)',
    publish: 'Publish',
    publishing: 'Publishing…',
    cancel: 'Cancel',
    /** "Also post on" — the walls of the writer's own projects. */
    projects: {
      add: 'Also post on a project',
      one: (title: string) => `Also posting on ${title}`,
      many: (count: number) => `Also posting on ${count} projects`,
      linkNotYours: 'The project in your link is not one of yours, so it is not chosen.',
    },
  },
  edit: {
    heading: 'Edit article',
    subheading: 'Update your article. Changes go live immediately.',
    save: 'Save changes',
    saving: 'Saving…',
  },
  reader: {
    back: 'All articles',
    byUnknown: 'Unknown',
    privateNotice: 'Only you can see this article.',
    followersNotice: 'Visible to your followers.',
    edit: 'Edit',
    delete: 'Delete',
    deleting: 'Deleting…',
    deleteConfirm: 'Delete this article? This cannot be undone.',
  },
  index: {
    heading: 'Articles',
    subheading: 'Long-form thinking from the OrangeCat community.',
    empty: 'No articles published yet.',
    write: 'Write an article',
  },
} as const;

/**
 * Estimate reading time in whole minutes (>= 1) from raw markdown.
 * Strips markdown punctuation loosely — good enough for a "5 min read" badge.
 */
export function estimateReadingTime(markdown: string): number {
  const words = markdown
    .replace(/[#>*_`~\-!\[\]()]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

/**
 * Build a URL-safe base slug from a title. Not unique on its own — always pair
 * with a suffix via {@link buildArticleSlug}.
 */
export function slugifyTitle(title: string): string {
  return slugify(title, { maxLength: 80 }) || 'article';
}

/**
 * Deterministic-enough unique slug: `title-base-<suffix>`. The suffix is a short
 * random token so two same-titled articles never collide. Generated client-side
 * at publish time (before the row exists), so it lives in `metadata.article.slug`.
 */
export function buildArticleSlug(title: string, suffix: string): string {
  return `${slugifyTitle(title)}-${suffix}`;
}

/** The unique suffix token of an article slug, if the slug carries a valid one. */
export function articleSlugToken(slug: string): string | null {
  const token = slug.slice(slug.lastIndexOf('-') + 1);
  return slug.includes('-') && /^[a-z0-9]{4,12}$/.test(token) ? token : null;
}

/**
 * The slug an article should have after its title changes: the new title's
 * base with the SAME token. The token is the article's identity, so every
 * earlier URL still resolves through it (see `getArticleBySlug`) and redirects
 * here — the URL follows the title without breaking a single shared link.
 */
export function retitledArticleSlug(slug: string, title: string): string {
  const token = articleSlugToken(slug);
  return token ? buildArticleSlug(title, token) : slug;
}

/**
 * True when a stored excerpt is just the one derived from the body — the author
 * never wrote their own. The editor treats such an excerpt as "automatic" and
 * re-derives it on save; otherwise an edited article kept the summary of its
 * FIRST version forever, because the editor sent the stale derived text back
 * as if the author had typed it.
 */
export function isDerivedExcerpt(excerpt: string, body: string): boolean {
  return excerpt.trim() === deriveExcerpt(body.trim());
}

/**
 * The excerpt to seed the editor with: an edited article's own excerpt, or
 * empty (= automatic) when it was only derived; otherwise the import prefill.
 */
export function editableExcerpt(
  article: { excerpt: string; body: string } | undefined,
  prefill = ''
): string {
  if (!article) {
    return prefill;
  }
  return isDerivedExcerpt(article.excerpt, article.body) ? '' : article.excerpt;
}

/** A short, URL-safe random token for slug uniqueness. */
export function shortToken(length = 6): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

/**
 * Derive an excerpt from the body when the author leaves it blank: first
 * paragraph, markdown stripped, clamped to the excerpt limit.
 */
export function deriveExcerpt(body: string): string {
  const firstBlock = body.split(/\n\s*\n/).find(b => b.trim().length > 0) ?? '';
  const plain = firstBlock
    .replace(/[#>*_`~]/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // links/images → text
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > ARTICLE_LIMITS.excerpt
    ? `${plain.slice(0, ARTICLE_LIMITS.excerpt - 1).trimEnd()}…`
    : plain;
}
