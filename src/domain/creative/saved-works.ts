import { CREATIVE_FORMS, creativeDraftSchema, musicScoreSchema, type CreativeForm } from './brief';
import {
  STUDIO_DOCUMENT_TAG,
  STUDIO_FILE_LABELS,
  STUDIO_FILE_RULE,
  STUDIO_WORKS_LIMIT,
  studioWorkSchema,
  type StudioWork,
} from './works';

/** The fields of a document the Studio reads; what GET /api/documents returns. */
export interface SavedDocument {
  id: string;
  title: string;
  content: string | null;
  tags: string[] | null;
  created_at: string;
}

const FORMS = Object.keys(CREATIVE_FORMS) as CreativeForm[];
const formFromLabel = (label: string) => FORMS.find(f => CREATIVE_FORMS[f].label === label.trim());

export const isStudioDocument = (doc: SavedDocument) =>
  Array.isArray(doc.tags) && doc.tags.includes(STUDIO_DOCUMENT_TAG);

/**
 * A work saved to My things, read back into the Studio on any device. The
 * person may have edited the document since: whatever still reads as a work
 * comes back (the text as it is now), and a document that no longer does is
 * left out rather than shown broken.
 */
export function studioWorkFromDocument(doc: SavedDocument): StudioWork | null {
  if (!isStudioDocument(doc) || !doc.content) {
    return null;
  }
  const content = doc.content.replace(/\r\n/g, '\n');
  const rule = content.lastIndexOf(`\n${STUDIO_FILE_RULE}\n`);
  const body = rule >= 0 ? content.slice(0, rule) : content;
  const meta = rule >= 0 ? content.slice(rule + STUDIO_FILE_RULE.length + 2) : '';

  const fields = new Map<string, string>();
  for (const line of meta.split('\n')) {
    const at = line.indexOf(': ');
    if (at > 0) {
      fields.set(line.slice(0, at), line.slice(at + 2));
    }
  }
  const L = STUDIO_FILE_LABELS;
  const form =
    FORMS.find(f => doc.tags?.includes(f)) ?? formFromLabel(fields.get(L.form) ?? '') ?? 'poem';

  const lines = body.trim().split('\n');
  const heading = lines[0]?.startsWith('# ') ? lines.shift()!.slice(2).trim() : '';
  let score: unknown;
  try {
    score = form === 'music' && fields.has(L.score) ? JSON.parse(fields.get(L.score)!) : undefined;
  } catch {
    score = undefined;
  }
  const draft = creativeDraftSchema.safeParse({
    title: doc.title || heading,
    text: lines.join('\n').trim(),
    ...(musicScoreSchema.safeParse(score).success ? { score } : {}),
  });
  if (!draft.success) {
    return null;
  }
  const work = studioWorkSchema.safeParse({
    id: `doc-${doc.id}`.slice(0, 64),
    createdAt: doc.created_at,
    feeling: (fields.get(L.feeling) ?? '').slice(0, 2000),
    style: (fields.get(L.style) ?? '').slice(0, 160),
    form,
    draft: draft.data,
    source: 'Saved in My things',
    documentId: doc.id,
    ...(fields.get(L.note) ? { note: fields.get(L.note)!.slice(0, 1000) } : {}),
    ...(fields.get(L.image) ? { image: fields.get(L.image) } : {}),
  });
  return work.success ? work.data : null;
}

/**
 * The works on this device, with the ones saved from other devices added.
 * A work this device already has (same document) stays as this device has it.
 * Newest first, capped like the device's own list.
 */
export function mergeSavedStudioWorks(local: StudioWork[], saved: StudioWork[]): StudioWork[] {
  const known = new Set(local.map(w => w.documentId).filter(Boolean));
  const added = saved.filter(w => w.documentId && !known.has(w.documentId));
  if (added.length === 0) {
    return local;
  }
  return [...local, ...added]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, STUDIO_WORKS_LIMIT);
}
