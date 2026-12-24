import type { EntityConfig } from '../../types';

/**
 * A field left empty comes back from the database as null. Where the form's own
 * rule takes "not there" but not null, the thing could never be edited again: a
 * group without a description answered every Save with an error. Such a field
 * starts as it does on an empty form. Pure.
 */
export function withoutRefusedNulls<T extends Record<string, unknown>>(
  config: Pick<EntityConfig<T>, 'defaultValues' | 'validationSchema'>,
  data: T
): T {
  if (!Object.values(data).includes(null)) {
    return data;
  }
  const result = config.validationSchema?.safeParse(data);
  if (!result || result.success) {
    return data;
  }
  const mended: Record<string, unknown> = { ...data };
  for (const issue of result.error.issues) {
    const name = String(issue.path[0]);
    if (mended[name] === null) {
      mended[name] = config.defaultValues?.[name as keyof T] ?? undefined;
    }
  }
  return mended as T;
}
