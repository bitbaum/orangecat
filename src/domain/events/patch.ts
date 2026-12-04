/**
 * A partial event update, made whole.
 *
 * The event schema validates a complete event (it has required fields and a
 * cross-field rule about paid events). A caller that wants to change one field
 * — an agent fixing a time, setting a banner — should not have to send the
 * other forty back. So a PATCH is laid over the row as it stands and the
 * result goes through the SAME schema as a PUT: one set of rules, not two.
 */

import { eventSchema } from '@/lib/validation';

const SCHEMA_KEYS = new Set(Object.keys(eventSchema.shape));

export function mergeEventPatch(
  existing: Record<string, unknown>,
  patch: Record<string, unknown>
): Record<string, unknown> {
  const base: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(existing)) {
    // Nulls are "not set": the schema's optional fields want absence, not null.
    if (SCHEMA_KEYS.has(key) && value !== null && value !== undefined) {
      base[key] = value;
    }
  }
  return { ...base, ...patch };
}
