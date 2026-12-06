/**
 * Overpass API: a query builder for "everything tagged like this" and a
 * client that returns each element as a point with its tags. Server-side
 * only, on a slow schedule; never from a request a person is waiting on.
 */

import type { Bbox } from './bbox';
import { politeFetch, type FetchLike } from './http';

export const DEFAULT_OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';

export interface OverpassTagFilter {
  key: string;
  /** Values that match. One value becomes `=`, several a regular expression. */
  values: readonly string[];
}

export interface OverpassQueryOptions {
  filters: readonly OverpassTagFilter[];
  bbox?: Bbox;
  timeoutSeconds?: number;
  /** Server-side memory limit in bytes. */
  maxSizeBytes?: number;
}

const escapeValue = (value: string) => value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One `nwr` statement per filter, in a union; tags and a centre point out. */
export function buildOverpassQuery({
  filters,
  bbox,
  timeoutSeconds = 180,
  maxSizeBytes = 536_870_912,
}: OverpassQueryOptions): string {
  if (filters.length === 0) {
    throw new Error('An Overpass query needs at least one tag filter');
  }
  const area = bbox ? `(${bbox.south},${bbox.west},${bbox.north},${bbox.east})` : '';
  const statements = filters.map(({ key, values }) => {
    if (values.length === 0) {
      throw new Error(`Tag filter "${key}" has no values`);
    }
    const [only] = values;
    const match =
      values.length === 1 && only !== undefined
        ? `="${escapeValue(only)}"`
        : `~"^(${values.map(escapeRegex).join('|')})$"`;
    return `  nwr["${escapeValue(key)}"${match}]${area};`;
  });
  return [
    `[out:json][timeout:${timeoutSeconds}][maxsize:${maxSizeBytes}];`,
    '(',
    ...statements,
    ');',
    'out tags center qt;',
  ].join('\n');
}

export interface OverpassElement {
  /** "node:123", "way:456", "relation:789". */
  osmId: string;
  lat: number;
  lng: number;
  tags: Record<string, string>;
}

interface RawElement {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

/** Elements with a usable point. Ways and relations use their centre. */
export function parseOverpassElements(body: unknown): OverpassElement[] {
  const elements = (body as { elements?: RawElement[] } | null)?.elements;
  if (!Array.isArray(elements)) {
    throw new Error('Overpass answered without an elements list');
  }
  const out: OverpassElement[] = [];
  for (const element of elements) {
    const lat = element.lat ?? element.center?.lat;
    const lng = element.lon ?? element.center?.lon;
    if (
      !element.type ||
      typeof element.id !== 'number' ||
      typeof lat !== 'number' ||
      typeof lng !== 'number'
    ) {
      continue;
    }
    out.push({ osmId: `${element.type}:${element.id}`, lat, lng, tags: element.tags ?? {} });
  }
  return out;
}

export interface OverpassFetchOptions {
  userAgent: string;
  endpoint?: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export async function fetchOverpass(
  query: string,
  {
    userAgent,
    endpoint = DEFAULT_OVERPASS_ENDPOINT,
    fetchImpl,
    timeoutMs = 240_000,
    sleep,
  }: OverpassFetchOptions
): Promise<OverpassElement[]> {
  const response = await politeFetch(endpoint, {
    userAgent,
    fetchImpl,
    timeoutMs,
    sleep,
    retries: 1,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
    },
  });
  return parseOverpassElements(await response.json());
}
