import { STUDIO_DOCUMENT_TAG } from './works';

/**
 * The link contract for /dashboard/things/save, which the Studio (its own site
 * since 2026-12-18) opens to keep a work in My things:
 *   ?title=&content=&tags=a,b&source=studio
 * The document saved is the one the Studio saved when it lived here
 * (studioWorkToDocument), so the Cat and the saved-works reader see no change.
 * Only `studio` is a known source; tags are short words, at most five.
 */
export interface ThingsSaveIntent {
  sourceLabel: string;
  document: {
    title: string;
    content: string;
    document_type: 'other';
    visibility: 'cat_visible';
    tags: string[];
  };
}

const SOURCES: Record<string, string> = { studio: 'the Studio' };
const TAG = /^[a-z0-9-]{1,40}$/;

export function readThingsSaveIntent(
  params: Pick<URLSearchParams, 'get'>
): ThingsSaveIntent | null {
  const source = params.get('source') ?? '';
  const title = (params.get('title') ?? '').trim().slice(0, 200);
  const content = (params.get('content') ?? '').slice(0, 20_000);
  if (!SOURCES[source] || !title || !content.trim()) {
    return null;
  }
  const tags = (params.get('tags') ?? '')
    .split(',')
    .map(t => t.trim().toLowerCase())
    .filter((t, i, all) => TAG.test(t) && all.indexOf(t) === i)
    .slice(0, 5);
  if (source === 'studio' && !tags.includes(STUDIO_DOCUMENT_TAG)) {
    tags.unshift(STUDIO_DOCUMENT_TAG);
  }
  return {
    sourceLabel: SOURCES[source],
    document: { title, content, document_type: 'other', visibility: 'cat_visible', tags },
  };
}
