import type { AnySupabaseClient } from '@/lib/supabase/types';

/** What the turn an action came from knows, beyond its parameters. */
export interface TurnContext {
  /** The zone the person's browser sent. */
  zone?: string | null;
}

export type ActionHandler = (
  supabase: AnySupabaseClient,
  userId: string,
  actorId: string,
  params: Record<string, unknown>,
  turn?: TurnContext
) => Promise<{ success: boolean; data?: unknown; error?: string }>;
