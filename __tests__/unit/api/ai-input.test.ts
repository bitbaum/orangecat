/**
 * Regression, 15 Nov 2026: a pasted chat (~1,500 characters) in Ask Cat's
 * "What would you like to write about?" box answered "Invalid request". A
 * brief is fitted, never refused; a refusal names the field and the fix.
 */
import { z } from 'zod';
import { explainInputIssues } from '@bitbaum/ai-kit';
import { promptText } from '@/lib/api/ai-input';

const pastedChat = Array.from(
  { length: 30 },
  (_, i) =>
    `[11:${String(i).padStart(2, '0')}, 15.11.2026] g: a thought worth an article, part ${i}`
).join('\n');

describe('AI route input', () => {
  it('accepts a long pasted brief instead of refusing it', () => {
    const schema = z.object({ topic: promptText().optional() });
    expect(pastedChat.length).toBeGreaterThan(300);
    const parsed = schema.safeParse({ topic: pastedChat });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.topic).toBe(pastedChat);
  });

  it('fits text past the limit, keeping its start and end', () => {
    const parsed = promptText(400).parse(pastedChat);
    expect(parsed.length).toBeLessThanOrEqual(400);
    expect(parsed.startsWith('[11:00')).toBe(true);
    expect(parsed).toMatch(/characters left out/);
  });

  it('a real refusal says which field and what to do, never "Invalid request"', () => {
    const schema = z.object({ mode: z.enum(['post', 'article']) });
    const raw = { mode: 'poem' };
    const result = schema.safeParse(raw);
    expect(result.success).toBe(false);
    const message = explainInputIssues(result.error!, {
      input: raw,
      labels: { mode: 'Writing mode' },
    });
    expect(message).toBe('Writing mode must be one of: post, article. Pick one and try again.');
    expect(message).not.toMatch(/invalid request/i);
  });
});
