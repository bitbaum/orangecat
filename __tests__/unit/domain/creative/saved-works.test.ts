/**
 * A work saved to My things on one device opens in the Studio on another: the
 * document it became is read back into a work, the brief and a music sketch's
 * score included, and merged into the device's own list without doubles.
 */
import { mergeSavedStudioWorks, studioWorkFromDocument } from '@/domain/creative/saved-works';
import { newStudioWork, studioWorkToDocument, type StudioWork } from '@/domain/creative/works';

const score = {
  bpm: 72,
  chords: [
    [57, 60, 64],
    [53, 57, 60],
    [48, 52, 55],
    [55, 59, 62],
  ],
  melody: [69, 67, null, 64, 65, 67, 69, 72],
  texture: 'soft' as const,
};

const work = (id: string, extra: Partial<StudioWork> = {}): StudioWork => ({
  ...newStudioWork(
    {
      feeling: 'Rain on hot asphalt,\nmy grandfather',
      style: 'spare',
      form: 'haiku',
      draft: { title: 'Hot road', text: 'Hot road, sudden rain\nhis hand lets go\nstill riding' },
      source: 'AI-assisted draft',
      note: 'end on the bell',
    },
    new Date('2026-11-15T10:00:00Z'),
    id
  ),
  ...extra,
});

/** The document as the documents API hands it back. */
const asSaved = (w: StudioWork, id: string, created = '2026-11-15T10:00:00Z') => {
  const doc = studioWorkToDocument(w);
  return { id, title: doc.title, content: doc.content, tags: doc.tags, created_at: created };
};

describe('a saved work read back from My things', () => {
  it('comes back as the work it was', () => {
    const back = studioWorkFromDocument(asSaved(work('a'), 'd1'));
    expect(back).toMatchObject({
      id: 'doc-d1',
      documentId: 'd1',
      form: 'haiku',
      feeling: 'Rain on hot asphalt, my grandfather',
      style: 'spare',
      note: 'end on the bell',
      draft: { title: 'Hot road', text: 'Hot road, sudden rain\nhis hand lets go\nstill riding' },
    });
  });

  it('brings a music sketch back playable', () => {
    const music = work('m', {
      form: 'music',
      draft: { title: 'Morning', text: 'A hesitant melody.', score },
    });
    expect(studioWorkFromDocument(asSaved(music, 'd2'))?.draft.score).toEqual(score);
  });

  it('keeps the text as the person edited it, and survives a lost footer', () => {
    const doc = { ...asSaved(work('a'), 'd3'), content: '# Hot road\n\nA new last line' };
    expect(studioWorkFromDocument(doc)?.draft.text).toBe('A new last line');
  });

  it('ignores documents that are not Studio works, or empty', () => {
    expect(studioWorkFromDocument({ ...asSaved(work('a'), 'd4'), tags: ['notes'] })).toBeNull();
    expect(studioWorkFromDocument({ ...asSaved(work('a'), 'd5'), content: null })).toBeNull();
    expect(
      studioWorkFromDocument({ ...asSaved(work('a'), 'd6'), content: '# Title only' })
    ).toBeNull();
  });
});

describe('saved works merged into this device', () => {
  it('adds what this device lacks, newest first, and keeps its own copy', () => {
    const mine = work('local', { documentId: 'd1', createdAt: '2026-11-15T09:00:00Z' });
    const savedHere = studioWorkFromDocument(asSaved(work('x'), 'd1'))!;
    const fromPhone = studioWorkFromDocument(asSaved(work('y'), 'd2', '2026-11-15T11:00:00Z'))!;
    const merged = mergeSavedStudioWorks([mine], [savedHere, fromPhone]);
    expect(merged.map(w => w.id)).toEqual(['doc-d2', 'local']);
  });

  it('returns the same list when nothing is new', () => {
    const mine = [work('local', { documentId: 'd1' })];
    expect(mergeSavedStudioWorks(mine, [])).toBe(mine);
  });
});
