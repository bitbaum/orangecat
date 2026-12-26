/**
 * Gifts: something to give away, or a hand to lend.
 *
 * No price, no value, no count of who gave how much, and no reminder to say
 * thank you. A gift that is billed or counted stops being one (Mauss).
 */

import { z } from 'zod';
import type { ShownPerson } from '@/domain/profile/shownPeople';

export const GIFTS = { MAX_OPEN: 20, LIST: 60 } as const;

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform(v => v || null);

export const giftSchema = z.object({
  what: z.string().trim().min(2).max(120),
  details: optional(1000),
  place: optional(80),
});
export type NewGift = z.infer<typeof giftSchema>;

export const giftStepSchema = z.discriminatedUnion('do', [
  z.object({ do: z.literal('ask'), note: optional(300) }),
  z.object({ do: z.literal('unask') }),
  z.object({ do: z.literal('give'), user_id: z.string().uuid() }),
  z.object({ do: z.literal('close') }),
  z.object({ do: z.literal('thank'), words: z.string().trim().min(2).max(500) }),
]);
export type GiftStep = z.infer<typeof giftStepSchema>;

export interface GiftView {
  id: string;
  what: string;
  details: string | null;
  place: string | null;
  giver: ShownPerson;
  given: boolean;
  mine: boolean;
  asked: boolean;
  /** The giver alone sees who asked, and what they wrote. */
  asks: Array<ShownPerson & { note: string | null }>;
  /** The giver and the one who got it. */
  givenTo: ShownPerson | null;
  thanks: string | null;
}

export interface GiftLists {
  /** What others give away now, newest first. */
  open: GiftView[];
  mine: GiftView[];
  toMe: GiftView[];
}
