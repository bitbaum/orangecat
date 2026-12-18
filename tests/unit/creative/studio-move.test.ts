import { describe, expect, it } from 'vitest';
import { studioMoveUrl } from '@/domain/creative/move';
import { readThingsSaveIntent } from '@/domain/creative/save-intent';
import { newStudioWork, studioWorkToDocument, type StudioWork } from '@/domain/creative/works';

const STUDIO = 'https://studio.orangecat.ch/';

const work = (title: string): StudioWork =>
  newStudioWork(
    {
      feeling: 'Früh im Frühling — 初恋',
      form: 'poem',
      style: '',
      source: 'AI-assisted draft',
      draft: { title, text: 'line one\nline two' },
    },
    new Date('2026-12-10T09:00:00Z')
  );

/** What bitbaum/studio lib/creative/import.ts does with the fragment. */
function readFragment(url: string): unknown {
  const b64 = new URL(url).hash.slice('#import='.length).replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

describe('/studio sends the works along', () => {
  it('opens the Studio bare when this device kept nothing', () => {
    expect(studioMoveUrl(STUDIO, [])).toBe(STUDIO);
  });

  it('carries every work, accents and all, in the fragment only', () => {
    const works = [work('Tram, November'), work('Zwei')];
    const url = studioMoveUrl(STUDIO, works);
    expect(new URL(url).pathname).toBe('/');
    expect(new URL(url).search).toBe('');
    expect(readFragment(url)).toEqual(works);
  });
});

describe('the Studio saves to My things through a link', () => {
  const params = (doc: ReturnType<typeof studioWorkToDocument>) =>
    new URLSearchParams({
      title: doc.title,
      content: doc.content,
      tags: doc.tags.join(','),
      source: 'studio',
    });

  it('saves the same document the Studio saved when it lived here', () => {
    const doc = studioWorkToDocument(work('Tram, November'));
    expect(readThingsSaveIntent(params(doc))?.document).toEqual(doc);
  });

  it('refuses an unknown source or an empty work, and cleans the tags', () => {
    const doc = studioWorkToDocument(work('Tram'));
    const unknown = params(doc);
    unknown.set('source', 'elsewhere');
    expect(readThingsSaveIntent(unknown)).toBeNull();
    const empty = params(doc);
    empty.set('content', '  ');
    expect(readThingsSaveIntent(empty)).toBeNull();
    const odd = params(doc);
    odd.set('tags', 'poem,<script>,Studio,poem');
    expect(readThingsSaveIntent(odd)?.document.tags).toEqual(['poem', 'studio']);
    odd.set('tags', 'poem');
    expect(readThingsSaveIntent(odd)?.document.tags).toEqual(['studio', 'poem']);
  });
});
