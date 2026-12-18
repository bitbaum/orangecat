import { STUDIO_WORKS_LIMIT, type StudioWork } from './works';

/**
 * The Studio moved to its own site (owner, 2026-12-18: "a separate startup").
 * Works kept only on a device here live in this origin's localStorage, which
 * the new site cannot read, so /studio carries them over once in the address
 * fragment: `<studio>/#import=<base64url JSON>`. A fragment never reaches a
 * server. The Studio validates every work as it validates its own (bitbaum/studio
 * lib/creative/import.ts reads this format), and clears the fragment.
 */
export const STUDIO_IMPORT_PREFIX = '#import=';

function base64url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Where /studio sends the person: the Studio, with this device's works if any. */
export function studioMoveUrl(studioOrigin: string, works: readonly StudioWork[]): string {
  const base = new URL('/', studioOrigin).toString();
  const kept = works.slice(0, STUDIO_WORKS_LIMIT);
  return kept.length ? `${base}${STUDIO_IMPORT_PREFIX}${base64url(JSON.stringify(kept))}` : base;
}
