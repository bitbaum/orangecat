/**
 * Reading OpenStreetMap-style tags. In OSM the presence of a key says
 * nothing: `payment:onchain=no` is on more objects than `payment:onchain=yes`.
 * Only an explicit yes-value counts as yes.
 */

export type Tags = Readonly<Record<string, string | null | undefined>>;

/** Values that mean "yes" in OSM data, including the typos that exist. */
export const YES_VALUES: ReadonlySet<string> = new Set(['yes', 'only', 'y', 'on']);
const NO_VALUES: ReadonlySet<string> = new Set(['no', 'n', 'off', 'none']);

const clean = (value: string | null | undefined) => (value ?? '').trim().toLowerCase();

/** True only for an explicit yes-value on this key. */
export function tagIsYes(tags: Tags, key: string): boolean {
  return YES_VALUES.has(clean(tags[key]));
}

/** True only for an explicit no-value on this key. */
export function tagIsNo(tags: Tags, key: string): boolean {
  return NO_VALUES.has(clean(tags[key]));
}

/** Yes on any of the keys, unless one of them says no outright. */
export function anyTagIsYes(tags: Tags, keys: readonly string[]): boolean {
  if (keys.some(key => tagIsNo(tags, key))) {
    return false;
  }
  return keys.some(key => tagIsYes(tags, key));
}

/** The first non-empty value among the keys, trimmed. */
export function firstTag(tags: Tags, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = tags[key]?.trim();
    if (value) {
      return value;
    }
  }
  return null;
}

/** Only the named keys (and keys under the named prefixes) that have a value. */
export function pickTags(
  tags: Tags,
  keys: readonly string[],
  prefixes: readonly string[] = []
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tags)) {
    if (typeof value !== 'string' || value.trim() === '') {
      continue;
    }
    if (keys.includes(key) || prefixes.some(prefix => key.startsWith(prefix))) {
      out[key] = value.trim();
    }
  }
  return out;
}

/** A street address from addr:* tags, or null when there is none. */
export function addressFromTags(tags: Tags): string | null {
  const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
  const town = [tags['addr:postcode'], tags['addr:city']].filter(Boolean).join(' ');
  const address = [street, town].filter(Boolean).join(', ');
  return address || null;
}

/** An ISO date (YYYY-MM-DD) from a tag value, or null when it is not one. */
export function dateFromTag(value: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((value ?? '').trim());
  if (!match) {
    return null;
  }
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  return Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) ? null : iso;
}
