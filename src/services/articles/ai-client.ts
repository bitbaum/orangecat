/**
 * Browser client for the AI writing endpoints. Thin fetch wrappers that return
 * typed drafts/topics, or throw a friendly Error the composer can surface.
 */

import type { PileItem } from '@bitbaum/writingkit';
import type { PileResult } from '@bitbaum/writingkit/react';
import { API_ROUTES } from '@/config/api-routes';
import type {
  ArticleDraft,
  ArticleMediaPlan,
  PostDraft,
  ProposedTopic,
  ReplyIntent,
  ReviseAction,
  TonePreset,
  WritingKind,
} from '@/services/cat/writing-types';

async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    signal: signal ?? null,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    // Standard API errors carry `error: { code, message }`; tolerate a bare string too.
    const err = json?.error;
    const message =
      (typeof err === 'string' ? err : err?.message) ||
      'The AI writer is unavailable right now. Please try again.';
    throw new Error(message);
  }
  return json.data as T;
}

/** AI-first: the writer's pile becomes an illustrated, cited article. */
export function composeArticleFromPile(
  items: PileItem[],
  signal?: AbortSignal
): Promise<PileResult> {
  return postJson<PileResult>(API_ROUTES.AI.WRITING.COMPOSE, { items }, signal);
}

export function fetchWritingTopics(
  opts: {
    kind?: WritingKind | 'any';
    count?: number;
    focus?: string;
  },
  signal?: AbortSignal
): Promise<ProposedTopic[]> {
  return postJson<{ topics: ProposedTopic[] }>(API_ROUTES.AI.WRITING.TOPICS, opts, signal).then(
    d => d.topics
  );
}

export function fetchArticleDraft(
  opts: { topic?: string; focus?: string },
  signal?: AbortSignal
): Promise<ArticleDraft> {
  return postJson<{ draft: ArticleDraft }>(
    API_ROUTES.AI.WRITING.DRAFT,
    {
      mode: 'article',
      ...opts,
    },
    signal
  ).then(d => d.draft);
}

export function fetchPostDraft(opts: { topic?: string; focus?: string }): Promise<PostDraft> {
  return postJson<{ draft: PostDraft }>(API_ROUTES.AI.WRITING.DRAFT, {
    mode: 'post',
    ...opts,
  }).then(d => d.draft);
}

/**
 * Draft a reply to someone else's post, grounded in that post + the user's own
 * context and voice. `intent` steers how it engages (add a point, ask, push back…).
 */
export function fetchReplyDraft(opts: {
  parentText: string;
  parentAuthor?: string;
  intent?: ReplyIntent;
}): Promise<PostDraft> {
  return postJson<{ draft: PostDraft }>(API_ROUTES.AI.WRITING.DRAFT, {
    mode: 'reply',
    ...opts,
  }).then(d => d.draft);
}

/**
 * Transform the author's own article text (improve / continue / tighten / expand
 * / grammar / tone) or seed an outline. Returns the revised markdown.
 */
export function reviseArticleText(
  opts: {
    action: ReviseAction;
    text?: string;
    tone?: TonePreset;
    title?: string;
    topic?: string;
    instruction?: string;
    /** 'post' for short timeline posts (short + length-clamped); default 'article'. */
    kind?: 'post' | 'article';
  },
  signal?: AbortSignal
): Promise<string> {
  return postJson<{ result: string }>(API_ROUTES.AI.WRITING.REVISE, opts, signal).then(
    d => d.result
  );
}

/** Change a passage the way the author said to ("soften this", "add an example after it"). */
export function instructArticleEdit(
  opts: { text: string; instruction: string; title?: string },
  signal?: AbortSignal
): Promise<string> {
  return postJson<{ result: string }>(
    API_ROUTES.AI.WRITING.REVISE,
    { action: 'instruct', ...opts },
    signal
  ).then(d => d.result);
}

/** Ask about the article; the answer may carry one edit as an instruction. */
export function askAboutArticle(
  opts: {
    title?: string;
    text: string;
    focus?: string;
    messages: { role: 'user' | 'assistant'; content: string }[];
  },
  signal?: AbortSignal
): Promise<{ answer: string; change: string }> {
  return postJson<{ answer: string; change: string }>(API_ROUTES.AI.WRITING.DISCUSS, opts, signal);
}

/** Suggest sharper headline options grounded in the article body. */
export function suggestArticleTitles(body: string, signal?: AbortSignal): Promise<string[]> {
  return postJson<{ suggestions: string[] }>(
    API_ROUTES.AI.WRITING.REVISE,
    {
      action: 'title',
      text: body,
    },
    signal
  ).then(d => d.suggestions);
}

/** Generate a one-line excerpt/hook from the article body. */
export function generateArticleExcerpt(
  body: string,
  title?: string,
  signal?: AbortSignal
): Promise<string> {
  return postJson<{ result: string }>(
    API_ROUTES.AI.WRITING.REVISE,
    {
      action: 'excerpt',
      text: body,
      title,
    },
    signal
  ).then(d => d.result);
}

/** Title options and a one-line summary together, from the body. */
export function suggestArticleHeadline(
  body: string,
  title?: string,
  signal?: AbortSignal
): Promise<{ suggestions: string[]; excerpt: string }> {
  return postJson<{ suggestions: string[]; excerpt: string }>(
    API_ROUTES.AI.WRITING.REVISE,
    { action: 'headline', text: body, title },
    signal
  );
}

/** Where a chart (the writer's own numbers) or an illustration would help, and what to search or generate. */
export function planArticleMedia(
  body: string,
  title?: string,
  signal?: AbortSignal
): Promise<ArticleMediaPlan> {
  return postJson<{ plan: ArticleMediaPlan }>(
    API_ROUTES.AI.WRITING.REVISE,
    { action: 'media', text: body, title },
    signal
  ).then(d => d.plan);
}
