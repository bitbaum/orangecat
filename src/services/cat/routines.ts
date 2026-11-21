/**
 * The Cat keeps a routine: "Every morning at 8, send me the weather in
 * Zurich." One row per routine (cat_routines), private to its owner.
 *
 * The bodies behind `routine_add`, `routine_list` and `routine_remove`. The
 * runner (routine-runner.ts) is the one place a routine is carried out; this
 * module only reads and writes the row, and reaches no model.
 */

import { COUNTRY_ZONE } from '@/config/time-zones';
import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { plannerZone } from '@/services/planner/zone';
import { getProfileTimezone } from '@/services/profile/profileTimezone';
import {
  nextRoutineDue,
  parseRoutineDays,
  parseTimeLocal,
  scheduleWords,
  type RoutineState,
} from './routine-schedule';

export const ROUTINE_INSTRUCTION_MAX = 500;
/** How many routines the Cat keeps for one person. */
export const ROUTINES_PER_PERSON = 10;
/**
 * The zone when the person set none and their profile names none. OrangeCat
 * is Swiss-first (CHF is the default currency); the confirmation names the
 * zone, so a person elsewhere sees it before anything runs.
 */
export const ROUTINE_DEFAULT_ZONE = COUNTRY_ZONE.CH;

export interface CatRoutineRow {
  id: string;
  user_id: string;
  instruction: string;
  time_local: string;
  zone: string;
  days: number[];
  enabled: boolean;
  next_run_at: string;
  last_run_at: string | null;
}

export function routineState(r: CatRoutineRow): RoutineState {
  return {
    timeLocal: r.time_local,
    zone: r.zone,
    days: r.days,
    enabled: r.enabled,
    nextRunAt: r.next_run_at,
    lastRunAt: r.last_run_at,
  };
}

type Outcome = { success: boolean; data?: unknown; error?: string };

const said = (text: string, extra: Record<string, unknown> = {}): Outcome => ({
  success: true,
  data: { ...extra, text, displayMessage: text },
});

/** The zone a person's routine runs in: their own setting, their profile, else the default. */
export async function routineZone(supabase: AnySupabaseClient, userId: string): Promise<string> {
  const profile = await getProfileTimezone(supabase, userId).catch(() => null);
  return (await plannerZone(supabase, userId, profile).catch(() => null)) ?? ROUTINE_DEFAULT_ZONE;
}

export async function listCatRoutines(
  supabase: AnySupabaseClient,
  userId: string
): Promise<CatRoutineRow[] | null> {
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CAT_ROUTINES)
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(ROUTINES_PER_PERSON);
  return error ? null : ((data ?? []) as CatRoutineRow[]);
}

/** One line per routine, with the id `routine_remove` needs. Pure. */
export function routinesText(rows: readonly CatRoutineRow[]): string {
  if (rows.length === 0) {
    return 'You have no routines yet.';
  }
  return [
    'Your routines:',
    ...rows.map(
      r =>
        `- "${r.instruction}", ${scheduleWords({ timeLocal: r.time_local, zone: r.zone, days: r.days })}${r.enabled ? '' : ' (paused)'} [routine_id: ${r.id}]`
    ),
  ].join('\n');
}

/** `routine_add`: instruction, time ("08:00"), days ("daily", "weekdays", "mon,thu"). */
export async function addCatRoutine(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  now = new Date()
): Promise<Outcome> {
  const instruction = String(params.instruction ?? '')
    .trim()
    .slice(0, ROUTINE_INSTRUCTION_MAX);
  if (!instruction) {
    return {
      success: false,
      error: 'Say what the routine should do, for example "send me the weather in Zurich".',
    };
  }
  const timeLocal = parseTimeLocal(params.time);
  if (!timeLocal) {
    return { success: false, error: 'Say at what time of day, for example 08:00.' };
  }
  const days = parseRoutineDays(params.days);
  if (!days) {
    return {
      success: false,
      error: 'Say which days: every day, weekdays, or day names like Monday.',
    };
  }
  const existing = await listCatRoutines(supabase, userId);
  if (existing === null) {
    return { success: false, error: 'Your routines could not be read just now.' };
  }
  if (existing.length >= ROUTINES_PER_PERSON) {
    return {
      success: false,
      error: `You already have ${ROUTINES_PER_PERSON} routines. Remove one first.`,
    };
  }
  const zone = await routineZone(supabase, userId);
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CAT_ROUTINES)
    .insert({
      user_id: userId,
      instruction,
      time_local: timeLocal,
      zone,
      days,
      enabled: true,
      next_run_at: nextRoutineDue(now, { timeLocal, zone, days }),
    })
    .select('*')
    .single();
  if (error || !data) {
    return { success: false, error: 'The routine could not be saved just now.' };
  }
  const row = data as CatRoutineRow;
  return said(
    `Done. I will "${instruction}" ${scheduleWords({ timeLocal, zone, days })} and send it to you in Messages.`,
    { routine_id: row.id }
  );
}

/** `routine_list`. Read-only. */
export async function readCatRoutines(
  supabase: AnySupabaseClient,
  userId: string
): Promise<Outcome> {
  const rows = await listCatRoutines(supabase, userId);
  return rows === null
    ? { success: false, error: 'Your routines could not be read just now.' }
    : said(routinesText(rows));
}

/** `routine_remove`: by its routine_id. */
export async function removeCatRoutine(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>
): Promise<Outcome> {
  const id = String(params.routine_id ?? '').trim();
  if (!id) {
    return { success: false, error: 'Which routine? routine_list gives each one its id.' };
  }
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CAT_ROUTINES)
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('instruction');
  if (error) {
    return { success: false, error: 'The routine could not be removed just now.' };
  }
  const gone = (data ?? []) as Array<{ instruction: string }>;
  return gone.length === 0
    ? { success: false, error: 'No routine of yours has that id.' }
    : said(`Stopped: "${gone[0].instruction}".`);
}
