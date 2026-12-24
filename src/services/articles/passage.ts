/**
 * The part of an article to rework. A short article is reworked whole; a long
 * one is not, because the writing model answers with the full passage and a
 * long answer comes back cut off, which would cut off the article.
 */
export const PASSAGE_LIMIT = 6000;

/** The nearest paragraph break at or after `from`, or `from` itself when there is none before `until`. */
function breakAfter(body: string, from: number, until: number): number {
  const at = body.indexOf('\n\n', from);
  return at === -1 || at + 2 >= until ? from : at + 2;
}

/** `where` is "start", "end", or some words from the passage. */
export function pickPassage(
  body: string,
  where?: string
): { start: number; end: number } | { error: string } {
  if (body.length <= PASSAGE_LIMIT) {
    return { start: 0, end: body.length };
  }
  const place = where?.trim().toLowerCase();
  if (!place) {
    return {
      error:
        'This article is too long to change in one go. Say where: the start, the end, or a few words from the passage.',
    };
  }
  let start = 0;
  if (place === 'end') {
    start = breakAfter(body, body.length - PASSAGE_LIMIT, body.length);
    return { start, end: body.length };
  }
  if (place !== 'start') {
    const at = body.toLowerCase().indexOf(place);
    if (at === -1) {
      return { error: `The words "${where?.trim()}" are not in this article.` };
    }
    const from = at - PASSAGE_LIMIT / 2;
    start = from <= 0 ? 0 : breakAfter(body, from, at);
  }
  const limit = start + PASSAGE_LIMIT;
  if (limit >= body.length) {
    return { start, end: body.length };
  }
  const end = body.lastIndexOf('\n\n', limit);
  return { start, end: end > start + PASSAGE_LIMIT / 2 ? end : limit };
}
