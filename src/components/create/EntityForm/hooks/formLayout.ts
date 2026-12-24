/**
 * What a create form shows first, and which of its amounts carries the one
 * currency chooser. Pure, so both can be checked against every form's config.
 */
import type { FieldConfig, FieldGroup } from '../../types';

/** Fewer optional fields than this are shown: a fold would only add a tap. */
const WORTH_FOLDING = 3;

/**
 * The fields a thing cannot be saved without, and everything else. No second
 * part when there is nothing to put first, or too little to put away.
 */
export function splitFieldGroups(groups: FieldGroup[]): {
  first: FieldGroup[];
  more: FieldGroup[];
} {
  const comesFirst = (field: FieldConfig) => Boolean(field.required || field.upFront);
  const first: FieldGroup[] = [];
  const more: FieldGroup[] = [];
  let folded = 0;
  for (const group of groups) {
    const fields = group.fields ?? [];
    const needed = group.customComponent ? [] : fields.filter(comesFirst);
    if (needed.length > 0) {
      // Untitled: a heading over each one or two fields is more to read than
      // the fields themselves.
      first.push({ ...group, title: '', description: undefined, fields: needed });
    }
    const rest = group.customComponent ? fields : fields.filter(field => !comesFirst(field));
    if (group.customComponent || rest.length > 0) {
      more.push({ ...group, fields: rest });
      folded += Math.max(rest.length, 1);
    }
  }
  return first.length === 0 || folded < WORTH_FOLDING
    ? { first: groups, more: [] }
    : { first, more };
}

/**
 * The amount that carries the form's currency chooser: the first one on
 * screen. A form has one currency, so a chooser on each amount, or a separate
 * "Currency" field, was the same question asked again.
 */
export function currencyChooserField(
  groups: FieldGroup[],
  isGroupVisible: (group: FieldGroup) => boolean,
  isFieldVisible: (field: FieldConfig) => boolean
): string | null {
  for (const group of groups) {
    if (group.customComponent || !isGroupVisible(group)) {
      continue;
    }
    const amount = group.fields?.find(field => field.type === 'currency' && isFieldVisible(field));
    if (amount) {
      return amount.name;
    }
  }
  return null;
}

const isBlank = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

/** Two form values that mean the same: `null` and "not set" do, and so do equal lists. */
export function sameFormValue(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * Whether something among these fields is no longer as an untouched form has
 * it (a draft, a template, the Cat). Every kind of field counts: a ticked "Not
 * free" or a chosen place is saved just like typed words are. The currency
 * does not: it is chosen on the amount, and is not drawn here.
 */
export function hasFilledField(
  groups: FieldGroup[],
  data: Record<string, unknown>,
  untouched: Record<string, unknown>
): boolean {
  return groups.some(
    group =>
      !group.customComponent &&
      group.fields?.some(
        field =>
          field.name !== 'currency' &&
          !isBlank(data[field.name]) &&
          !sameFormValue(data[field.name], untouched[field.name])
      )
  );
}

/** Whether one of these fields is in error, those a section of its own draws included. */
export function hasFieldInError(groups: FieldGroup[], errors: Record<string, string>): boolean {
  return groups.some(group => group.fields?.some(field => Boolean(errors[field.name])));
}
