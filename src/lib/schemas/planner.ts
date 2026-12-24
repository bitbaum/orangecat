/**
 * What the planner's routes accept. Words are only bounded here; whether a
 * date or a repeat can be read is for the planner to say, in its own sentence.
 */
import { z } from 'zod';

const words = (max: number) => z.string().trim().max(max);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A day looks like 2026-12-24.');
const zone = z.string().max(64).optional().nullable();

/** The fields of a to-do; leave one out to leave it as it is. */
export const todoFieldsSchema = z.object({
  notes: words(5000).nullable().optional(),
  /** A day alone. `due` takes a day, a time, or words. */
  day: day.nullable().optional(),
  due: words(80).nullable().optional(),
  priority: words(20).optional(),
  reminder: z.boolean().optional(),
  /** A rule ("FREQ=DAILY") or words ("every Monday"). */
  repeats: words(200).nullable().optional(),
  zone,
});

export const todoPatchSchema = todoFieldsSchema.extend({
  title: words(200).optional(),
  done: z.boolean().optional(),
  /** False puts a deleted one back. */
  removed: z.boolean().optional(),
});

export const todoTickSchema = z.object({
  /** The day it was due on the screen it was ticked off from. */
  due_day: day.nullable().optional(),
  notes: words(1000).nullable().optional(),
  zone,
});

export const todoAnswerSchema = z.object({
  answer: z.enum(['accept', 'decline']),
  message: words(500).nullable().optional(),
  zone,
});

export const todoLokiSchema = z.object({
  /** One of the person's own projects in Loki, by its name. */
  project: words(200).min(1, 'Choose a project.'),
  /** Send it although an earlier run has not ended. */
  again: z.boolean().optional(),
  zone,
});

export const todoZoneSchema = z.object({ zone });

const entryFields = {
  end: words(80).nullable().optional(),
  /** How long, instead of an end. */
  minutes: z.number().int().min(5).max(1440).optional().nullable(),
  where: words(300).nullable().optional(),
  /** The older name for `where`. */
  location: words(300).nullable().optional(),
  notes: words(2000).nullable().optional(),
  all_day: z.boolean().optional(),
  repeats: words(200).nullable().optional(),
  /** The days a repeating one leaves out: an undo sends them back. */
  skipped: z.array(day).max(400).optional(),
  zone,
};

export const entryAddSchema = z.object({
  title: words(200).min(1, 'A calendar entry needs a title.'),
  /** A day (all day), a day and a wall time, or words. */
  start: words(80).min(1, 'A calendar entry needs a day.'),
  ...entryFields,
  /** Putting one back: who wrote it, and whose words it is. */
  made_by: words(64).optional(),
  text_from: z.enum(['me', 'cat', 'bot', 'others']).optional(),
});

export const entryPatchSchema = z.object({
  title: words(200).optional(),
  start: words(80).optional(),
  /** One more day a repeating one leaves out. */
  skip: day.optional(),
  ...entryFields,
});

export const calendarShareSchema = z.object({ todos: z.boolean() });
