/**
 * A tool of a connection, called by a bot without a yes for this one call.
 *
 * Only a tool its owner switched to "on its own" (store.ts, `mayRunAlone`):
 * one the server marks as reading only. The call itself checks the switch
 * again, so a step decided earlier in the turn cannot outlive a switch the
 * owner has since turned back.
 *
 * Nothing here is hidden from the owner: the line the thread keeps says which
 * tool was asked and with which arguments, before what came back.
 */

import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { NAME_MAX, callConnection, mayRunAlone, oneLine, type Connection } from './store';

/** As much of the arguments as the thread shows. */
const ARGS_SHOWN = 300;

/**
 * Would this call go through without a yes? Read from the list the turn
 * already holds, to decide between running it and showing a card. Pure.
 */
export function callRunsAlone(
  connections: readonly Connection[],
  params: Record<string, unknown>
): boolean {
  const wanted = oneLine(params.connection, NAME_MAX).toLowerCase();
  const tool = connections
    .find(c => c.name.toLowerCase() === wanted)
    ?.tools.find(t => t.name === params.tool);
  return Boolean(tool && mayRunAlone(tool));
}

/** What was asked, for the thread: the connection, the tool, what was sent. Pure. */
export function askedLine(params: Record<string, unknown>): string {
  const sent =
    typeof params.arguments === 'string'
      ? params.arguments
      : JSON.stringify(params.arguments ?? '');
  const args = oneLine(sent === '""' || sent === '{}' ? '' : sent, ARGS_SHOWN);
  const who = `${oneLine(params.tool, 80)} of ${oneLine(params.connection, NAME_MAX)}`;
  return args ? `Asked ${who}, sending ${args}` : `Asked ${who}`;
}

export async function useConnectionAlone(
  userId: string,
  params: Record<string, unknown>
): Promise<{ success: boolean; data?: unknown; error?: string }> {
  const called = await callConnection(
    getAdminClient() as unknown as AnySupabaseClient,
    userId,
    {
      connection: String(params.connection ?? ''),
      tool: String(params.tool ?? ''),
      arguments: params.arguments,
    },
    { alone: true }
  );
  return called.ok
    ? {
        success: true,
        data: { text: called.text, displayMessage: `${askedLine(params)}\n\n${called.text}` },
      }
    : { success: false, error: called.error };
}
