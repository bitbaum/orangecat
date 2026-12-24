/** The person's own calendar entries: add one, change it, take it out. */
import { z } from 'zod';
import {
  addEntry,
  changeEntry,
  NO_SUCH_ENTRY,
  removeEntry,
  SKIPPED_MAX,
  type EntryFields,
} from '@/services/planner/entry-write';
import type { WordsFrom } from '@/services/planner/result';
import { adminDb, toolError, type McpTool } from '../tool';
import { listed } from './catalog';
import {
  answer,
  changedElsewhere,
  clockOf,
  eventOf,
  eventShape,
  programId,
  repeatsInput,
  textFromInput,
  undoOf,
  undoShape,
  zoneInput,
} from './shapes';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const id = z.string().min(1).max(100).describe('The id of the entry, one with editable true.');
const start = z
  .string()
  .min(1)
  .max(80)
  .describe(
    'A date alone (2026-12-24) is a whole day. A time with no offset (2026-12-24T09:00) is the clock in `zone`. The person’s own words work too: "Friday at 9". Words that cannot be read are an error, so do not guess.'
  );
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const fields = {
  end: z
    .string()
    .max(80)
    .nullable()
    .optional()
    .describe('When it ends; for a whole day, its last day. null: no end.'),
  minutes: z.number().int().min(5).max(1440).optional().describe('How long, instead of an end.'),
  all_day: z.boolean().optional(),
  where: z.string().max(300).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  repeats: repeatsInput,
  skipped: z
    .array(day)
    .max(SKIPPED_MAX)
    .optional()
    .describe(
      'Every day a repeating entry leaves out. Undo calls use it; to leave one out, use skip.'
    ),
  text_from: textFromInput,
  zone: zoneInput,
};

/** Why this id cannot be changed here, or null when it may be one of the person's own. */
const notOwn = (entryId: string): string | null =>
  UUID.test(entryId) ? null : (changedElsewhere(entryId) ?? NO_SUCH_ENTRY);

export const addEntryTool: McpTool = {
  ...listed('orangecat_add_calendar_entry'),
  description:
    'Puts something that happens at a time, or on a whole day, in the person’s own calendar. Nobody is invited and nothing is published. Look at orangecat_agenda first when it matters whether they are free. The entry is marked as added by your program. The same title at about the same time, sent again within minutes, is not added twice: already_there is true then. The answer has "undo", the call that takes it out again.',
  inputSchema: { title: z.string().min(1).max(200), start, ...fields },
  outputSchema: {
    entry: eventShape,
    already_there: z.boolean(),
    undo: undoShape,
  },
  readOnly: false,
  async run({ zone: named, text_from: wordsFrom, ...entry }, { caller }) {
    const db = adminDb();
    const added = await addEntry(db, caller.userId, entry as EntryFields, {
      zone: await clockOf(db, caller, named),
      madeBy: programId(caller),
      wordsFrom: wordsFrom as WordsFrom | undefined,
    });
    return added.ok
      ? answer(
          added.already
            ? `"${added.entry.title}" was in the calendar already.`
            : `Added "${added.entry.title}" to the calendar.`,
          {
            entry: eventOf(added.entry),
            already_there: added.already,
            undo: undoOf(added.undo),
          }
        )
      : toolError(added.error);
  },
};

export const updateEntryTool: McpTool = {
  ...listed('orangecat_update_calendar_entry'),
  description:
    'Moves or changes one of the person’s own calendar entries; send only what changes. A new start alone keeps how long it lasts. One that repeats changes on all of its days, past ones too, so say that to the person first; `skip` leaves out a single day of it. Only entries with editable true can be changed here; for any other the error says where it is changed.',
  inputSchema: {
    id,
    title: z.string().min(1).max(200).optional(),
    start: start.optional(),
    skip: day
      .optional()
      .describe('One day a repeating entry does not happen on, as orangecat_agenda shows it.'),
    ...fields,
  },
  outputSchema: { entry: eventShape, undo: undoShape },
  readOnly: false,
  idempotent: true,
  async run({ id: entryId, zone: named, text_from: wordsFrom, ...changes }, { caller }) {
    const elsewhere = notOwn(String(entryId));
    if (elsewhere) {
      return toolError(elsewhere);
    }
    const db = adminDb();
    const changed = await changeEntry(db, caller.userId, String(entryId), changes as EntryFields, {
      zone: await clockOf(db, caller, named),
      madeBy: programId(caller),
      wordsFrom: wordsFrom as WordsFrom | undefined,
    });
    return changed.ok
      ? answer(`Changed "${changed.entry.title}" in the calendar.`, {
          entry: eventOf(changed.entry),
          undo: undoOf(changed.undo),
        })
      : toolError(changed.error);
  },
};

export const removeEntryTool: McpTool = {
  ...listed('orangecat_remove_calendar_entry'),
  description:
    'Takes one of the person’s own entries out of their calendar. One that repeats goes with all of its days, so say that first; to leave out a single day, call orangecat_update_calendar_entry with skip. The answer holds the whole entry, and the call in "undo" puts it back as a new entry with a new id.',
  inputSchema: { id, zone: zoneInput },
  outputSchema: { removed: eventShape, undo: undoShape },
  readOnly: false,
  destructive: true,
  async run(args, { caller }) {
    const elsewhere = notOwn(String(args.id));
    if (elsewhere) {
      return toolError(elsewhere);
    }
    const db = adminDb();
    const removed = await removeEntry(db, caller.userId, String(args.id), {
      zone: await clockOf(db, caller, args.zone),
    });
    return removed.ok
      ? answer(`Took "${removed.entry.title}" out of the calendar.`, {
          removed: eventOf(removed.entry),
          undo: undoOf(removed.undo),
        })
      : toolError(removed.error);
  },
};
