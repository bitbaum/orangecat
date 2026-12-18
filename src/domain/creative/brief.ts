import { z } from 'zod';

/** One emotional starting point can be reinterpreted in several media. */
export const CREATIVE_FORMS = {
  music: { label: 'Music', detail: 'An original instrumental sketch and musical direction' },
  lyrics: { label: 'Song lyrics', detail: 'Words and structure for a song' },
  poem: { label: 'Poem', detail: 'An original poem' },
  haiku: { label: 'Haiku', detail: 'A small moment in three lines' },
  story: { label: 'Fiction', detail: 'An opening scene, rather than a whole novel' },
  image: { label: 'Artwork', detail: 'Visual direction, then an image with your own provider key' },
  film: { label: 'Film / animation', detail: 'A treatment and shot sequence, ready to develop' },
} as const;
export type CreativeForm = keyof typeof CREATIVE_FORMS;
export const musicScoreSchema = z.object({
  bpm: z.number().int().min(45).max(160),
  // MIDI notes, root-position chords. No executable model-generated code.
  chords: z
    .array(z.array(z.number().int().min(36).max(84)).min(3).max(4))
    .min(4)
    .max(8),
  melody: z.array(z.number().int().min(48).max(88).nullable()).min(8).max(32),
  texture: z.enum(['soft', 'bright', 'pulse']),
});
export type MusicScore = z.infer<typeof musicScoreSchema>;
export const creativeDraftSchema = z.object({
  title: z.string().trim().min(1).max(160),
  text: z.string().trim().min(1).max(12000),
  score: musicScoreSchema.optional(),
});
export type CreativeDraft = z.infer<typeof creativeDraftSchema>;
