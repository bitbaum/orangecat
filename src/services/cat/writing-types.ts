import type { ArticleChart } from '@/lib/writing-next/chart';

/**
 * Shared writing-engine types — client-safe (no server imports), so both the
 * server engine and the browser composer import them from one place.
 */

export type WritingKind = 'post' | 'article';

export interface ProposedTopic {
  kind: WritingKind;
  /** The headline / topic itself. */
  title: string;
  /** One line on the angle — why it's worth writing, in their voice. */
  angle: string;
}

export interface ArticleDraft {
  title: string;
  excerpt: string;
  body: string;
}

export interface PostDraft {
  text: string;
}

/**
 * In-editor AI revision actions. Each transforms the author's own text (their
 * selection, or the whole body) rather than generating from scratch:
 * - improve   → sharpen clarity & flow, keep the meaning and voice
 * - continue  → write the next paragraph(s) from where they stopped
 * - tighten   → same idea, fewer words
 * - expand    → add depth, detail, a concrete example
 * - grammar   → fix grammar/spelling only, minimal changes
 * - clarify   → make it easier to follow: plainer words, one idea per sentence
 * - tone      → rewrite in a different register (see TonePreset)
 * - outline   → propose a section outline for a topic (seeds an empty body)
 */
export type ReviseAction =
  'improve' | 'continue' | 'tighten' | 'expand' | 'grammar' | 'clarify' | 'tone' | 'outline';

export type TonePreset = 'casual' | 'formal' | 'punchy' | 'warm';

/**
 * How an AI-drafted reply should engage the post it answers:
 * - thoughtful → substantive response that moves the conversation forward
 * - add        → a specific point/example the post didn't mention
 * - question   → one genuine question inviting the author to say more
 * - agree      → affirm and build on it with your own experience
 * - pushback   → respectful disagreement, no hostility
 */
export type ReplyIntent = 'thoughtful' | 'add' | 'question' | 'agree' | 'pushback';

/** The editor's picture/chart proposal (`/api/ai/writing/revise`, action `media`). */
export interface ArticleMediaPlan {
  kind: 'chart' | 'illustration';
  /** Offset in the body where the block would go (end of the paragraph); null = top. */
  at: number | null;
  /** The paragraph it belongs to, for the writer to recognise. */
  near: string | null;
  /** Only for `chart`, only when every value is in the writer's text. */
  chart: ArticleChart | null;
  /** For the free-photo search (cover or inline). */
  searchTerms: string[];
  /** For image generation with the writer's own key. */
  prompt: string;
}
