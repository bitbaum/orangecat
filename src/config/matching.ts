/**
 * Matching money that counts people. Somebody promises a sum on top of what
 * others give to a few projects, until a day. It is divided by how many people
 * gave to each, more than by how much they gave, so ten who give 10 count for
 * more than one who gives 100.
 *
 * OrangeCat never holds the sum. When it ends, everybody can see each
 * project's part, and whoever promised it pays each project directly.
 */

import { z } from 'zod';
import type { ShownPerson } from '@/domain/profile/shownPeople';
import { CURRENCY_CODES } from './currencies';

const DAY_MS = 24 * 60 * 60 * 1000;

export const MATCHING = {
  MIN_PROJECTS: 2,
  MAX_PROJECTS: 20,
  MAX_OPEN_DAYS: 180,
  /** One person's running ones. */
  MAX_RUNNING: 5,
  /** After the last day owners have this long to confirm what they received. */
  SETTLE_MS: 3 * DAY_MS,
} as const;

export const matchingSchema = z.object({
  amount: z.number().positive().max(1_000_000_000),
  currency: z.enum(CURRENCY_CODES),
  closes_at: z.string().datetime({ offset: true }),
  /** Links to projects, or their ids: whatever people paste. */
  projects: z.array(z.string().trim().max(500)).min(1).max(60),
});
export type NewMatching = z.infer<typeof matchingSchema>;

export interface MatchingShare {
  projectId: string;
  title: string;
  people: number;
  share: number;
  /** Once it is settled: whether whoever promised it has paid this project. */
  paid: 'no' | 'reported' | 'yes';
}

export interface MatchingView {
  id: string;
  sponsor: ShownPerson;
  mine: boolean;
  amount: number;
  currency: string;
  closesAt: string;
  /** open: people still give. counting: the last payments are confirmed. settled: fixed. */
  state: 'open' | 'counting' | 'settled';
  projects: MatchingShare[];
}
