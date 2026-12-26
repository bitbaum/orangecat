/**
 * When a deal goes wrong. Both sides say what happened, both agree on one
 * person, and that person decides. OrangeCat takes no side and cannot move
 * money: what the person says is for the two of them to do.
 */

import { z } from 'zod';
import type { ReviewerRole } from './reputation';

export const DEAL_PROBLEM = {
  MAX_WORDS: 2000,
  /** How long after a deal was paid somebody can still say it went wrong. */
  OPEN_DAYS: 180,
} as const;

const words = z.string().trim().min(10).max(DEAL_PROBLEM.MAX_WORDS);

export const dealProblemOpenSchema = z.object({ story: words });

/** Every step after opening, each allowed to one of the three people. */
export const dealProblemStepSchema = z.discriminatedUnion('do', [
  z.object({ do: z.literal('answer'), story: words }),
  z.object({ do: z.literal('name'), username: z.string().trim().min(1).max(64) }),
  z.object({ do: z.literal('agree'), yes: z.boolean() }),
  z.object({ do: z.literal('accept'), yes: z.boolean() }),
  z.object({ do: z.literal('decide'), decision: words }),
  z.object({ do: z.literal('sorted') }),
]);
export type DealProblemStep = z.infer<typeof dealProblemStepSchema>;

export interface DealProblemPerson {
  name: string;
  username: string | null;
}

/** One problem as one of its three people may see it. */
export interface DealProblemView {
  id: string;
  dealTitle: string;
  me: ReviewerRole | 'helper';
  openedBy: ReviewerRole;
  people: Record<ReviewerRole, DealProblemPerson>;
  /** Null where there is none yet, or where the reader may not see it yet. */
  stories: Record<ReviewerRole, string | null>;
  helper:
    (DealProblemPerson & { namedBy: ReviewerRole; agreed: boolean; accepted: boolean }) | null;
  decision: { text: string; at: string } | null;
  sortedAt: string | null;
  /** The steps this reader can take now. */
  can: Array<DealProblemStep['do']>;
}
