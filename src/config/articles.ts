import { formatNumber } from '@/utils/locale';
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

/** What a draft without a title is called, on every screen that lists it. */
export const UNTITLED_ARTICLE = 'Untitled';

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
    bodyPlaceholder: 'Write your article — type / to add a heading, photo, chart, or numbers…',
    coverLabel: 'Cover image URL (optional)',
    publish: 'Publish',
    publishing: 'Publishing…',
    /** "Only me" publishes nothing: the button must not say Publish. */
    savePrivately: 'Save as a draft',
    savingPrivately: 'Saving…',
    cancel: 'Cancel',
    /** The microphone over the text. What is said goes in where the cursor was. */
    voice: {
      speak: 'Speak your text',
      listening: 'Listening. Tap when you are done.',
      transcribing: 'Writing it down…',
      notHeard: 'No words were heard, so nothing was added. Try again, or type it.',
      micBlocked: 'The microphone is blocked. Allow it for this site, or type it instead.',
    },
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
    subheading: 'Your changes are kept here. Readers see them after you press Update.',
    save: 'Update',
    saving: 'Updating…',
    draftHeading: 'Edit draft',
    draftSubheading: 'Only you can see this draft until you publish it.',
    /** Changes to a published article that readers do not have yet. */
    pending: 'You have changes that readers do not see yet.',
    dropPending: 'Go back to the published text',
    dropConfirm: 'Throw away your changes and go back to the published text?',
  },
  /** Whether what was written is kept, always in sight in the editor. */
  save: {
    idle: 'Saves by itself',
    saving: 'Saving',
    saved: 'Saved',
    offline: 'Not saved: no connection.',
    notSavedYet: 'This did not go through. Your writing is still here. Try again.',
    signedOut: 'Not saved: you are signed out.',
    failed: 'Not saved. It tries again by itself.',
    onDevice: 'A copy is kept on this device.',
    nowhere: 'Copy your writing before you leave.',
    leave: 'Your latest changes are not saved. Leave anyway?',
    otherCopy:
      'This device has a copy with changes that were never saved. The text here is newer or was changed somewhere else.',
    useOther: 'Use the copy from this device',
    deleteOther: 'Delete that copy',
  },
  reader: {
    back: 'All articles',
    byUnknown: 'Unknown',
    privateNotice: 'A draft. Only you can see it.',
    followersNotice: 'Visible to your followers.',
    publicNotice: 'Everyone can read this.',
    /** The author's row at the top: publishing a draft without opening the editor. */
    publishFor: 'Publish for',
    everyone: 'Everyone',
    followers: 'Followers',
    edit: 'Edit',
    delete: 'Delete',
    deleting: 'Deleting…',
    deleteConfirm: 'Delete this article? This cannot be undone.',
  },
  /** "Change this" on the reading page: the author edits by saying it, a reader suggests. */
  change: {
    author: {
      open: 'Change something',
      openSelected: 'Change this',
      heading: 'What should change here?',
      placeholder:
        'Say or type it: "soften this", "add an example after it", "cut the last sentence"',
      submit: 'Show me the change',
      working: 'Cat is rewriting this part…',
      saved: 'Changed. The article is updated.',
      undo: 'Undo',
      undone: 'Put back as it was.',
    },
    reader: {
      open: 'Suggest a change',
      openSelected: 'Suggest a change here',
      heading: 'What would you change here?',
      placeholder: 'Say or type your suggestion. The author sees it next to this part.',
      submit: 'Send to the author',
      working: 'Sending…',
      sent: 'Sent. The author sees it under the article, next to the part you chose.',
      sentDraft: 'Sent. Only you and the author can see it.',
    },
    part: 'This part:',
    more: (count: number) =>
      count === 1 ? ' and the next paragraph' : ` and ${count} more paragraphs`,
    noTarget:
      'No text is on screen to change. Scroll to the paragraph you mean, or select its words, and try again.',
    aim: 'To aim at one sentence or paragraph, select its words first.',
    nothing: 'Cat changed nothing. Say it another way, or select the exact words you mean.',
    moved: 'The article changed since this was suggested, so nothing was saved. Ask again.',
    close: 'Close',
    cancel: 'Cancel',
    /** A reader's suggestion in the discussion. */
    suggested: 'Suggests a change to',
    apply: 'Make this change',
    gone: 'The part this pointed at has been rewritten since.',
  },
  /** Talking with your own article on the reading page. */
  ask: {
    tabs: { change: 'Change', ask: 'Ask' },
    heading: 'Ask about this article',
    intro:
      'Cat has read the whole article and knows which part is on your screen. It changes nothing unless you say so.',
    placeholder: 'Ask anything about it',
    thinking: 'Cat is reading…',
    failed: 'Cat could not answer. Try again.',
    makeChange: 'Make this change',
    starters: [
      'What is the weakest part of this?',
      'What would a sceptical reader push back on?',
      'Is the part on my screen clear?',
      'What is missing?',
    ],
  },
  /** The author's earlier versions of an article. */
  versions: {
    heading: 'Earlier versions',
    about:
      'Every time this article is saved, the version before it is kept here. Only you can see them. Open one to see what putting it back would change.',
    none: 'No earlier versions yet. The first one appears after the next change.',
    words: (count: number) => `${formatNumber(count)} words`,
    opening: 'Opening…',
    putBack: 'Put this version back',
    same: 'This version says the same as the article does now.',
    restored: 'Put back. The version it replaced is kept here too.',
    failed: 'The earlier versions could not be loaded. Try again.',
  },
  /** A draft's invite link: people read it and send notes before it is released. */
  invite: {
    heading: 'Invite people to this draft',
    off: 'Send a private link to the people whose thoughts you want before you release this. They read the draft and send you notes on the part they mean. Nobody else can open it.',
    on: 'Anyone with this link can read the draft. Signed-in readers can send you notes, which only you and the person who wrote each one can see.',
    start: 'Create an invite link',
    copy: 'Copy link',
    copied: 'Copied',
    stop: 'Stop sharing',
    failed: 'The invite link could not be changed. Try again.',
    copyFailed: 'Could not copy. Select the link and copy it yourself.',
    invitedNotice: 'A draft, not released. You were invited to read it.',
    signIn: 'Sign in to suggest a change',
  },
  /** In a list, what tells an article not everyone can read from one they can. */
  marks: { private: 'Draft', followers: 'Followers' },
  drafts: {
    heading: (count: number) => (count === 1 ? 'Your draft' : `Your ${count} drafts`),
    onlyYou: 'Only you see these',
    where: 'Saved on your account. Only you can see them.',
    unread: 'The drafts on your account could not be read. Close this and open it again.',
    deviceOnly: 'on this device only',
    last: (title: string) => `You have a draft: ${title}`,
    goOn: 'Go on with it',
    minutes: 'min read',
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
  // A fenced block (a chart, code) or a lone picture is not the opening line.
  const prose = body.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, '');
  const firstBlock =
    prose
      .split(/\n\s*\n/)
      .find(b => b.trim().length > 0 && !/^\s*!\[[^\]]*\]\([^)]*\)\s*$/.test(b)) ?? '';
  const plain = firstBlock
    .replace(/[#>*_`~]/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // links/images → text
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > ARTICLE_LIMITS.excerpt
    ? `${plain.slice(0, ARTICLE_LIMITS.excerpt - 1).trimEnd()}…`
    : plain;
}
