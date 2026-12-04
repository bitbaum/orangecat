/**
 * Read per-field validation messages out of a failed API response.
 *
 * `apiValidationError(message, { fields: [{ field, message }] })` answers 422
 * with the field list under `error.details.fields`. A form that only shows
 * `error.message` ("Invalid request") leaves the person guessing which field
 * to fix; this turns the list into `{ [field]: message }` so the form can put
 * each message beside its input. The first message per field wins.
 *
 * @param payload Parsed response body.
 */
export function apiFieldErrors(payload: unknown): Record<string, string> {
  const details = (payload as { error?: { details?: unknown } } | null)?.error?.details;
  const fields = (details as { fields?: unknown } | null | undefined)?.fields;
  const out: Record<string, string> = {};
  if (!Array.isArray(fields)) {
    return out;
  }
  for (const entry of fields) {
    const { field, message } = (entry ?? {}) as { field?: unknown; message?: unknown };
    if (typeof field === 'string' && field && typeof message === 'string' && !(field in out)) {
      out[field] = message;
    }
  }
  return out;
}
