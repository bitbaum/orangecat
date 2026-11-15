/**
 * AI-first article writing: the writer's pile (thoughts, speech, a pasted chat,
 * links, documents, pictures) becomes one illustrated, cited article.
 *
 * The flow is `@bitbaum/writingkit`'s `composeArticle` — splitting the pile,
 * numbering sources, the prompt contract, citation and chart checks, picture
 * placement, one repair. This file only binds OrangeCat's adapters to it:
 *   read      → ai-kit `readPage` (SSRF-checked on every redirect hop)
 *   complete  → the platform serving chain (`callPlatformJson`)
 *   describe  → the same chain with the picture attached (vision routing)
 *   illustrate→ Openverse (openly licensed photos, credited)
 *   voice     → the writer's own recent posts, for style only
 */

import { readPage } from '@bitbaum/ai-kit/web';
import {
  composeArticle,
  sourcesSection,
  type ComposeDeps,
  type FailedSource,
  type IllustrationSlot,
  type PileItem,
} from '@bitbaum/writingkit';
import { callPlatformJson, describePlatformImage } from '@/services/cat/platform-llm';
import { buildVoiceContext } from '@/services/cat/writing-context';
import { searchOpenverse } from '@/services/images/openverse';
import type { AnySupabaseClient } from '@/lib/supabase/types';

/** A writer waits behind this; the free chain has no latency promise. */
const COMPOSE_TIMEOUT_MS = 90_000;
const SIDE_TIMEOUT_MS = 20_000;

export interface ComposedArticle {
  title: string;
  excerpt: string;
  body: string;
  failed: FailedSource[];
  /** Picture spots no photo was found for; their markers stay in the body. */
  illustrations: IllustrationSlot[];
}

export const composeDeps: ComposeDeps = {
  read: async (url, signal) => {
    const page = await readPage(url, { timeoutMs: 12_000, maxChars: 12_000 });
    if (signal?.aborted) {
      return { ok: false, url, reason: 'cancelled' };
    }
    return page.ok
      ? { ok: true, url: page.url, title: page.title, text: page.text }
      : { ok: false, url, reason: page.failure.reason };
  },
  complete: async messages => {
    const [system, user] = messages;
    return callPlatformJson(system?.content ?? '', user?.content ?? '', {
      longform: true,
      maxTokens: 4000,
      temperature: 0.6,
      timeoutMs: COMPOSE_TIMEOUT_MS,
    });
  },
  describe: src => describePlatformImage(src, { timeoutMs: SIDE_TIMEOUT_MS }),
  illustrate: async slot => {
    const [photo] = await searchOpenverse(slot.query, 1).catch(() => []);
    return photo
      ? {
          src: photo.fullUrl,
          alt: photo.title || slot.caption,
          ...(photo.creator ? { credit: photo.creator } : {}),
          license: photo.license.toUpperCase(),
        }
      : null;
  },
};

export type ComposeOutcome =
  { ok: true; article: ComposedArticle } | { ok: false; problem: string; failed: FailedSource[] };

/** Validated input, with absent optional fields left out rather than `undefined`. */
export type PileInput =
  | { kind: 'text'; text: string; spoken?: boolean | undefined }
  | { kind: 'link'; url: string }
  | { kind: 'document'; name: string; text: string }
  | { kind: 'image'; src: string; description?: string | undefined };

export function toPileItems(input: readonly PileInput[]): PileItem[] {
  return input.map((item): PileItem => {
    if (item.kind === 'text') {
      return { kind: 'text', text: item.text, ...(item.spoken ? { spoken: true } : {}) };
    }
    if (item.kind === 'image') {
      return {
        kind: 'image',
        src: item.src,
        ...(item.description ? { description: item.description } : {}),
      };
    }
    return item;
  });
}

export async function composeFromPile(
  supabase: AnySupabaseClient,
  userId: string,
  items: PileItem[],
  deps: ComposeDeps = composeDeps
): Promise<ComposeOutcome> {
  const { recentBlob } = await buildVoiceContext(supabase, userId);
  const result = await composeArticle(items, deps, {
    language: 'English',
    ...(recentBlob === '(none yet)' ? {} : { voice: recentBlob }),
  });
  if (!result.ok) {
    return { ok: false, problem: result.problem, failed: result.failed };
  }
  const { draft } = result;
  const sources = sourcesSection(draft.cited);
  return {
    ok: true,
    article: {
      title: draft.title,
      excerpt: draft.excerpt,
      body: sources ? `${draft.body}\n\n${sources}` : draft.body,
      failed: result.failed,
      illustrations: draft.illustrations,
    },
  };
}
