/**
 * "What picture, and where?" for an article in the editor.
 *
 * The local rule decides first (`suggestMedia`): a paragraph with three or more
 * figures gets a chart proposed beside it, otherwise an illustration after the
 * opening. The model then fills in what a rule cannot: a chart spec built from
 * that paragraph, search terms for the free-photo search, a prompt for image
 * generation. A chart that draws a number the writer did not write is dropped,
 * never shown — nothing made up. Never throws; null when the model is down.
 */

import type { AnySupabaseClient } from '@/lib/supabase/types';
import { IMAGE_PROMPT_LIMITS, IMAGE_SEARCH_QUERY_MAX } from '@/config/images';
import {
  chartValuesNotInText,
  parseChartBlock,
  suggestMedia,
  type ArticleChart,
} from '@bitbaum/writingkit';
import { callPlatformJson, parseJsonLoose } from './platform-llm';
import type { ArticleMediaPlan } from './writing-types';
import { logger } from '@/utils/logger';

const MAX_INPUT_CHARS = 8000;

export async function planArticleMedia(
  _supabase: AnySupabaseClient,
  _userId: string,
  input: { title?: string; body: string }
): Promise<ArticleMediaPlan | null> {
  const body = input.body.slice(0, 100_000);
  if (!body.trim()) {
    return null;
  }
  const hint = suggestMedia(body);
  const paragraph = hint.paragraph;
  const wantsChart = hint.kind === 'chart' && !!paragraph;

  const system = `You help a writer choose pictures for their own article. You never invent facts or numbers.
Return ONLY JSON with keys:
- "searchTerms": 2 or 3 short, concrete photo-search phrases (2–4 words each) for a free stock-photo library, describing something photographable that fits the article.
- "prompt": one sentence (under ${IMAGE_PROMPT_LIMITS.max} characters) describing an illustration for the article's cover; no words or letters in the image, no real people's likenesses.
${
  wantsChart
    ? `- "chart": a chart of the numbers in the PARAGRAPH, as {"kind":"bar"|"ranking"|"line"|"area","title":"what the numbers show","unit":"optional unit","series":[{"name":"...","points":[["label", number], ...]}]}. Use ONLY numbers written in the paragraph, exactly as written. Use "line" only for values over time, "ranking" for comparing named things, otherwise "bar". If the numbers do not form a sensible chart, set "chart" to null.`
    : ''
}`;
  const user = `${input.title ? `Title: ${input.title}\n` : ''}ARTICLE:
"""
${body.slice(0, MAX_INPUT_CHARS)}
"""
${wantsChart ? `\nPARAGRAPH WITH THE NUMBERS:\n"""\n${paragraph!.text}\n"""\n` : ''}
Return the JSON.`;

  const raw = await callPlatformJson(system, user, {
    temperature: 0.4,
    maxTokens: 900,
    timeoutMs: 30_000,
  });
  const parsed = parseJsonLoose<{ searchTerms?: unknown; prompt?: unknown; chart?: unknown }>(raw);
  if (!parsed) {
    logger.warn('writing-media: no answer', {}, 'WritingMedia');
    return null;
  }

  const searchTerms = (Array.isArray(parsed.searchTerms) ? parsed.searchTerms : [])
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .map(t => t.trim().slice(0, IMAGE_SEARCH_QUERY_MAX))
    .slice(0, 3);
  const prompt =
    typeof parsed.prompt === 'string' ? parsed.prompt.trim().slice(0, IMAGE_PROMPT_LIMITS.max) : '';

  let chart: ArticleChart | null = null;
  if (wantsChart && parsed.chart && typeof parsed.chart === 'object') {
    const checked = parseChartBlock(JSON.stringify(parsed.chart));
    if (checked.ok && chartValuesNotInText(checked.chart, paragraph!.text).length === 0) {
      chart = checked.chart;
    } else {
      logger.info('writing-media: chart dropped', { ok: checked.ok }, 'WritingMedia');
    }
  }

  return {
    kind: chart ? 'chart' : 'illustration',
    at: chart ? paragraph!.end : (hint.paragraph?.end ?? null),
    near: (chart ? paragraph!.text : hint.paragraph?.text)?.slice(0, 160) ?? null,
    chart,
    searchTerms,
    prompt,
  };
}
