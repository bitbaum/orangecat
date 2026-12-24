/**
 * Words that came from outside (an app's name for itself, a person's name for
 * their computer) made safe to show: one line, bounded, and nothing in them
 * that could make the text read as something it is not. Control and
 * direction-changing characters become spaces before trimming, and so does half
 * of a split emoji, which the database refuses to store.
 *
 * The length counts whole characters, so the cut never lands inside one.
 */
export function cleanDisplayText(raw: unknown, maxLength: number, fallback: string): string {
  if (typeof raw !== 'string') {
    return fallback;
  }
  const oneLine = raw
    .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(oneLine).slice(0, maxLength).join('').trim() || fallback;
}
