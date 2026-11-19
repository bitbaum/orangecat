/**
 * AI route input: briefs are fitted to the model's budget, never refused, and a
 * request that truly cannot be used answers with a sentence naming the field
 * and the fix. Both rules are owned by `@bitbaum/ai-kit` (`fitPromptText`,
 * `explainInputIssues`); this file only binds them to zod and our responses.
 *
 * Why: on 15 Nov 2026 a pasted chat in Ask Cat's "What would you like to write
 * about?" box hit a 300-character `.max()` and answered "Invalid request".
 */

import { z } from 'zod';
import { explainInputIssues, fitPromptText, PROMPT_TEXT_MAX_CHARS } from '@bitbaum/ai-kit';
import { apiBadRequest } from '@/lib/api/standardResponse';

/** Free text sent to a model: any length accepted, fitted to `max` characters. */
export const promptText = (max: number = PROMPT_TEXT_MAX_CHARS) =>
  z.string().transform(value => fitPromptText(value, max).text);

/** 400 with an actionable message (field, limit, fix) and the issues for tooling. */
export function apiInvalidInput(
  error: z.ZodError,
  input: unknown,
  labels?: Readonly<Record<string, string>>
) {
  return apiBadRequest(
    explainInputIssues(error, { input, ...(labels ? { labels } : {}) }),
    error.issues
  );
}
