/**
 * `use_connection`: one tool of an MCP server the person connected
 * (services/connections/store.ts), after the person's yes for this one call.
 * The one other way a tool is called is a bot's own run of a tool its owner
 * switched to "on its own" (services/connections/alone.ts).
 *
 * What comes back was written by that server. It is shown, never followed.
 */
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { callConnection } from '@/services/connections/store';
import type { ActionHandler } from './types';

export const connectionHandlers: Record<string, ActionHandler> = {
  use_connection: async (_supabase, userId, _actorId, params) => {
    const called = await callConnection(getAdminClient() as unknown as AnySupabaseClient, userId, {
      connection: String(params.connection ?? ''),
      tool: String(params.tool ?? ''),
      arguments: params.arguments,
    });
    return called.ok
      ? { success: true, data: { text: called.text, displayMessage: called.text } }
      : { success: false, error: called.error };
  },
};
