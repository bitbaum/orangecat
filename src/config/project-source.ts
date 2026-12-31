/**
 * A project's source: the place its facts are kept. The owner enters it, the
 * page shows it as a link, and "Update from source" compares the page with it.
 *
 * What a source is and how it is compared lives in @bitbaum/bip-kit/source,
 * which knows nothing of OrangeCat (it was written here and moved there). This file is what OrangeCat adds: which register
 * it can read, which texts may be proposed, and what travels between the page
 * and the server.
 */

import { z } from 'zod';
import { ECOSYSTEM } from '@/config/ecosystem';
import type { AiErrorCode } from '@/config/ai-errors';
import {
  parseSource,
  sourceAddress,
  type Listing,
  type ProposedText,
  type SourceRef,
  type SourceState,
} from '@bitbaum/bip-kit/source';

/** Loki's public project pages, whose content its fleet map answers as data. */
const LISTINGS: readonly Listing[] = [
  { name: ECOSYSTEM.loki.title, origin: ECOSYSTEM.loki.siteUrl, path: '/fleet' },
];

export function projectSourceRef(url: string | null | undefined): SourceRef | null {
  return url ? parseSource(url, LISTINGS) : null;
}

/**
 * Where a project's facts are read: its source, and its website when it names
 * one that is another place. Both together are the facts ("Update from
 * source" compares the page with the union, never with the thinner of the
 * two). Null when the project has no source.
 */
export function projectFactRefs(project: {
  source_url?: unknown;
  website_url?: unknown;
}): { source: SourceRef; website: SourceRef | null } | null {
  const address = (value: unknown) => (typeof value === 'string' ? value : null);
  const source = projectSourceRef(address(project.source_url));
  if (!source) {
    return null;
  }
  const website = projectSourceRef(address(project.website_url));
  return {
    source,
    website: website && sourceAddress(website) !== sourceAddress(source) ? website : null,
  };
}

/**
 * The only fields a source may propose text for. Never what is asked for, where
 * money goes or what it is used for: those are the owner's promises, not facts
 * a source can state.
 */
export const SOURCE_TEXT_FIELDS = [
  {
    name: 'title',
    label: 'Title',
    about: "The project's name. Change it only when the project has another name now.",
    maxLength: 100,
  },
  {
    name: 'description',
    label: 'Description',
    about: 'What the project is, for whom, and what it does. A few short paragraphs at most.',
    maxLength: 2000,
  },
  {
    name: 'work_status',
    label: 'Current status',
    about: 'Where the work stands now, in one or two sentences.',
    maxLength: 280,
  },
] as const;

export type SourceTextField = (typeof SOURCE_TEXT_FIELDS)[number]['name'];

/** What the owner's page knows before anything is read. */
export interface SourceView {
  state: SourceState;
}

export type SourceCheck =
  /** The source says the same as when the page was last confirmed. No model was asked. */
  | { outcome: 'unchanged'; at: string; fingerprint: string }
  /**
   * The source was read; `changes` is empty when nothing in it contradicts the
   * page or is new. `read` and `notRead` are the places as a person reads
   * them ("github.com/acme/well"): what the comparison rests on, and a
   * website that did not answer.
   */
  | {
      outcome: 'compared';
      fingerprint: string;
      changes: ProposedText[];
      leftOut: string[];
      read: string[];
      notRead: string[];
    }
  /** The source was read, and no model could compare it. */
  | { outcome: 'failed'; code: AiErrorCode };

/** `again`: compare even though the source has not changed since it was confirmed. */
export const sourceCheckSchema = z.object({ again: z.boolean().optional() });

export const sourceConfirmSchema = z.object({
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  accepted: z
    .array(
      z.object({
        field: z.enum(
          SOURCE_TEXT_FIELDS.map(f => f.name) as [SourceTextField, ...SourceTextField[]]
        ),
        /** What the page said when the owner looked, so a newer text is never written over. */
        from: z.string().max(5000),
        to: z.string().min(1).max(2000),
      })
    )
    .max(SOURCE_TEXT_FIELDS.length),
});

export type SourceConfirmation = z.infer<typeof sourceConfirmSchema>;
