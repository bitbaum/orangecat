/**
 * Keeping a written profile true to the place it describes: read the source,
 * say what in the text no longer matches, remember what was read.
 *
 * This folder knows nothing of the app around it (no database, no framework,
 * no types from outside), so it can become a package of its own when a second
 * product needs it. The app hands in how to fetch and which model to ask.
 */

/** Where a profile's facts come from. */
export type SourceRef =
  | { kind: 'github'; url: string; repo: string }
  /** A page of a register that also answers as data (Loki's project pages). */
  | { kind: 'listing'; url: string; listing: string; slug: string }
  | { kind: 'website'; url: string };

/** What was read, as plain text. */
export interface SourceReading {
  ref: SourceRef;
  text: string;
}

export type ReadResult =
  | { ok: true; reading: SourceReading }
  /** `message` is said to a person. */
  | { ok: false; message: string };

/** One text of the profile that may be compared with the source. */
export interface ProfileText {
  name: string;
  label: string;
  /** What belongs in this field, for the model. */
  about: string;
  maxLength: number;
  /** What the profile says now; '' when it says nothing. */
  current: string;
}

export interface ProposedText {
  name: string;
  label: string;
  current: string;
  proposed: string;
  /** Why, in one sentence. */
  reason: string;
  /** Words of the source, only when they were found in it. */
  quote: string | null;
}

export interface Proposal {
  changes: ProposedText[];
  /** Labels of proposals left out because they said something the source does not show. */
  leftOut: string[];
}
