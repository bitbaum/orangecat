/**
 * The devices a person is told on (push_subscriptions, service role only).
 *
 * A device belongs to whoever is signed in on it now: when a second person
 * signs in on the same browser and says yes, the row moves to them, so the
 * first one's messages stop arriving on a phone that is no longer theirs.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { fromTable } from '@/lib/supabase/untyped';

/** "Firefox on Linux": enough to tell two devices apart, and nothing more. */
export function deviceLabel(userAgent: string | null | undefined): string | null {
  const ua = userAgent ?? '';
  if (!ua) {
    return null;
  }
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const system = /iPhone|iPad/.test(ua)
    ? 'iPhone'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X/.test(ua)
        ? 'Mac'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : null;
  return system ? `${browser} on ${system}` : browser;
}

export async function keepDevice(
  admin: SupabaseClient,
  userId: string,
  device: { endpoint: string; p256dh: string; auth: string; userAgent?: string | null }
): Promise<void> {
  const { error } = await fromTable(admin, DATABASE_TABLES.PUSH_SUBSCRIPTIONS).upsert(
    {
      user_id: userId,
      endpoint: device.endpoint,
      p256dh: device.p256dh,
      auth: device.auth,
      device: deviceLabel(device.userAgent),
    },
    { onConflict: 'endpoint' }
  );
  if (error) {
    throw new Error(`The device could not be kept: ${error.message}`);
  }
}

export async function forgetDevice(
  admin: SupabaseClient,
  userId: string,
  endpoint: string
): Promise<void> {
  const { error } = await fromTable(admin, DATABASE_TABLES.PUSH_SUBSCRIPTIONS)
    .delete()
    .eq('user_id', userId)
    .eq('endpoint', endpoint);
  if (error) {
    throw new Error(`The device could not be forgotten: ${error.message}`);
  }
}
