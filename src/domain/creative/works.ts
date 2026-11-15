import { z } from 'zod';
import { webUrl } from '@/lib/validation/base';
import { slugify } from '@/utils/string';
import {
  CREATIVE_FORMS,
  creativeDraftSchema,
  type CreativeDraft,
  type CreativeForm,
} from './brief';

/**
 * A work in the Studio: one draft, the brief it came from, and the work it
 * revised. Every draft is kept, so a revision or another form never throws
 * the last one away, and a reload does not lose the afternoon's works.
 */
export const studioWorkSchema = z.object({
  id: z.string().min(1).max(64),
  createdAt: z.string().min(1).max(40),
  feeling: z.string().max(2000),
  style: z.string().max(160),
  form: z.enum(Object.keys(CREATIVE_FORMS) as [CreativeForm, ...CreativeForm[]]),
  draft: creativeDraftSchema,
  source: z.string().max(80),
  /** The work this one revised, when it is a revision. */
  parentId: z.string().max(64).optional(),
  /** The note the person gave for this revision. */
  note: z.string().max(1000).optional(),
  /** A generated image's public URL (Artwork only). */
  image: webUrl({ max: 2000 }).optional(),
  /** The document it was saved to in My things, once saved. */
  documentId: z.string().max(64).optional(),
});
export type StudioWork = z.infer<typeof studioWorkSchema>;

/** Kept on this device. Enough for a long session; the oldest drop off first. */
export const STUDIO_WORKS_LIMIT = 60;

export interface NewWorkInput {
  feeling: string;
  style: string;
  form: CreativeForm;
  draft: CreativeDraft;
  source: string;
  parentId?: string;
  note?: string;
}

export function newStudioWork(input: NewWorkInput, now = new Date(), id?: string): StudioWork {
  return {
    ...input,
    id: id ?? `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: now.toISOString(),
  };
}

/** Newest first, capped. A work already in the list is replaced in place. */
export function addStudioWork(works: StudioWork[], work: StudioWork): StudioWork[] {
  return [work, ...works.filter(w => w.id !== work.id)].slice(0, STUDIO_WORKS_LIMIT);
}

/**
 * Works read back from storage. Anything that no longer fits the shape (an
 * older build, a hand edit) is dropped one by one, never the whole list.
 */
export function readStoredStudioWorks(raw: string | null): StudioWork[] {
  if (!raw) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed
    .map(item => studioWorkSchema.safeParse(item))
    .filter(result => result.success)
    .map(result => result.data as StudioWork)
    .slice(0, STUDIO_WORKS_LIMIT);
}

/** How many revisions deep a work is: the original is version 1. */
export function studioWorkVersion(works: StudioWork[], work: StudioWork): number {
  const byId = new Map(works.map(w => [w.id, w]));
  let version = 1;
  let parent = work.parentId ? byId.get(work.parentId) : undefined;
  while (parent && version < STUDIO_WORKS_LIMIT) {
    version++;
    parent = parent.parentId ? byId.get(parent.parentId) : undefined;
  }
  return version;
}

/** A file name a person can read: "rain-on-hot-asphalt". */
export function studioFileName(title: string): string {
  return slugify(title, { maxLength: 60 }).replace(/-+$/, '') || 'studio-work';
}

/**
 * The work as a text file a person can open anywhere: the title, the work,
 * then where it came from. The brief travels with it, as it did in the JSON.
 */
export function studioWorkToMarkdown(work: StudioWork): string {
  const lines = [`# ${work.draft.title}`, '', work.draft.text.trim(), '', '---', ''];
  lines.push(`Form: ${CREATIVE_FORMS[work.form].label}`);
  lines.push(`Started from: ${work.feeling.trim()}`);
  if (work.style.trim()) {
    lines.push(`Style: ${work.style.trim()}`);
  }
  if (work.note?.trim()) {
    lines.push(`Revised with: ${work.note.trim()}`);
  }
  if (work.image) {
    lines.push(`Image: ${work.image}`);
  }
  lines.push(`Made in the OrangeCat Studio, ${work.createdAt.slice(0, 10)}`);
  return `${lines.join('\n')}\n`;
}

/** What a saved work becomes in My things: a document the Cat can read. */
export function studioWorkToDocument(work: StudioWork) {
  return {
    title: work.draft.title.slice(0, 200),
    content: studioWorkToMarkdown(work),
    document_type: 'other' as const,
    visibility: 'cat_visible' as const,
    tags: ['studio', work.form],
  };
}
