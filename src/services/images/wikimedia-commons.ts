/**
 * Wikimedia Commons image search — the fallback when Openverse will not serve us.
 *
 * Why it exists: since at least 2026-11-18 Openverse answers 403 to every request
 * from the production box (any User-Agent, even its bare /v1/ root) while the
 * same query from a home connection answers 200 — a block on the server's IP,
 * not an outage, so "try again in a minute" could never succeed. Commons is
 * free, keyless and answers the box in well under a second.
 *
 * Same legal rule as Openverse: only public-domain and CC0 files, because a
 * cover has no caption slot for an attribution line.
 */

import type { StockImage } from './types';
import { ImageSearchUnavailableError } from './openverse';
import { logger } from '@/utils/logger';

const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const COMMONS_TIMEOUT_MS = 10_000;
/** Commons only serves thumbnails at standard widths; these two are among them. */
const FULL_WIDTH = 1920;
const THUMB_WIDTH = 330;

type ExtMetadata = Record<string, { value?: string } | undefined>;

interface CommonsPage {
  pageid?: number;
  title?: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    descriptionurl?: string;
    extmetadata?: ExtMetadata;
  }>;
}

const stripTags = (html: string): string =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Public domain or CC0 only — never a licence that needs an attribution line. */
export function isNoAttributionLicense(meta: ExtMetadata | undefined): boolean {
  const machine = (meta?.License?.value ?? '').toLowerCase();
  const short = (meta?.LicenseShortName?.value ?? '').toLowerCase();
  return (
    machine === 'cc0' ||
    machine === 'pd' ||
    machine.startsWith('pd-') ||
    short === 'cc0' ||
    short.startsWith('public domain')
  );
}

/** A thumbnail URL at another standard width, or the same URL for small originals. */
export function commonsThumbAt(thumburl: string, width: number): string {
  return thumburl.replace(/\/\d+px-([^/]+)$/, `/${width}px-$1`);
}

export function commonsPagesToImages(pages: CommonsPage[]): StockImage[] {
  return pages.flatMap((page): StockImage[] => {
    const info = page.imageinfo?.[0];
    const full = info?.thumburl ?? info?.url;
    if (!page.pageid || !full || !isNoAttributionLicense(info?.extmetadata)) {
      return [];
    }
    const meta = info?.extmetadata;
    const title = (meta?.ObjectName?.value ?? page.title ?? 'Untitled')
      .replace(/^File:/, '')
      .replace(/\.[a-z0-9]+$/i, '');
    return [
      {
        id: `commons-${page.pageid}`,
        thumbUrl: info?.thumburl ? commonsThumbAt(info.thumburl, THUMB_WIDTH) : full,
        fullUrl: full,
        title: stripTags(title).slice(0, 120) || 'Untitled',
        creator: meta?.Artist?.value ? stripTags(meta.Artist.value).slice(0, 120) || null : null,
        license: (meta?.LicenseShortName?.value ?? 'Public domain').toLowerCase(),
        sourceUrl: info?.descriptionurl ?? null,
      },
    ];
  });
}

export async function searchWikimediaCommons(query: string, count = 8): Promise<StockImage[]> {
  const q = query.trim();
  if (!q) {
    return [];
  }
  // Over-fetch: the licence filter drops the CC BY / BY-SA majority.
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `${q} filetype:bitmap`,
    gsrlimit: String(Math.min(Math.max(count * 4, 8), 50)),
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: String(FULL_WIDTH),
    iiextmetadatafilter: 'License|LicenseShortName|Artist|ObjectName',
    origin: '*',
  });
  let res: Response;
  try {
    res = await fetch(`${COMMONS_API}?${params.toString()}`, {
      headers: {
        Accept: 'application/json',
        // Wikimedia's API policy asks every client to identify itself.
        'User-Agent': 'OrangeCat/1.0 (+https://orangecat.ch)',
      },
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(COMMONS_TIMEOUT_MS),
    });
  } catch (err) {
    logger.warn('commons: search did not answer', { err: String(err) }, 'Commons');
    throw new ImageSearchUnavailableError();
  }
  if (!res.ok) {
    logger.warn('commons: search failed', { status: res.status }, 'Commons');
    throw new ImageSearchUnavailableError(res.status);
  }
  let json: { query?: { pages?: CommonsPage[] } };
  try {
    json = (await res.json()) as { query?: { pages?: CommonsPage[] } };
  } catch (err) {
    logger.warn('commons: unreadable answer', { err: String(err) }, 'Commons');
    throw new ImageSearchUnavailableError(res.status);
  }
  return commonsPagesToImages(json.query?.pages ?? []).slice(0, count);
}
