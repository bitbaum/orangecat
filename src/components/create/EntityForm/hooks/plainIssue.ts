import type { z } from 'zod';

/** What zod says when a schema brought no words of its own. */
const DEVELOPER_TEXT = /^(Invalid|Too (small|big)|Unrecognized|Expected|Required$)/;

const isMissing = (value: unknown) => value === undefined || value === null || value === '';

/**
 * The line under a field. A schema's own words stand; "Invalid input: expected
 * number, received null" under an empty amount becomes something to do. Pure.
 */
export function plainIssue(issue: z.core.$ZodIssue, data: Record<string, unknown>): string {
  if (!DEVELOPER_TEXT.test(issue.message)) {
    return issue.message;
  }
  if (isMissing(data[String(issue.path[0])])) {
    return 'This is needed.';
  }
  return issue.code === 'invalid_value' ? 'Choose one of the options.' : 'This does not fit here.';
}
