import { useMemo } from 'react';

/**
 * What the AI must not overwrite — only what the user actually put there.
 *
 * On create the form is already full of schema defaults ("other", "daily",
 * a currency), and the prefill service treats any non-empty value as
 * something the user typed and refuses to replace it. That silently reduced
 * "fill this form from my sentence" to "fill whichever fields happened to
 * start empty": saying "rent out my apartment in Basel for 1800 a month"
 * set Title and Location, then left Asset Type on "Other" and the rental
 * period on "daily" — contradicting the sentence they came from.
 *
 * Sending only fields that differ from their initial value keeps the
 * protection where it belongs (a value the user really did type) without
 * letting a default masquerade as one. On edit every value is genuinely the
 * entity's, so the whole record passes through unchanged.
 */
export function useAiExistingData(
  mode: 'create' | 'edit',
  data: object,
  initialFormData: object
): Record<string, unknown> {
  return useMemo(() => {
    if (mode === 'edit') {
      return data as Record<string, unknown>;
    }
    const touched: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      const initial = (initialFormData as Record<string, unknown>)[key];
      if (JSON.stringify(value) !== JSON.stringify(initial)) {
        touched[key] = value;
      }
    }
    return touched;
  }, [mode, data, initialFormData]);
}
