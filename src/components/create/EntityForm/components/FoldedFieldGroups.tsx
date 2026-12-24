'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  currencyChooserField,
  hasFieldInError,
  hasFilledField,
  splitFieldGroups,
} from '../hooks/formLayout';
import { FormFieldGroups, type FormFieldGroupsProps } from './FormFieldGroups';

interface FoldedFieldGroupsProps<T extends Record<string, unknown>> extends Omit<
  FormFieldGroupsProps<T>,
  'chooserField'
> {
  /** The values this form has before anybody or anything fills it in. */
  untouched: T;
}

/**
 * A new thing's form: what it cannot be saved without, then one closed line
 * with the rest. A product asked for thirteen things before its first save and
 * needs two.
 *
 * The rest is always on the page, only closed: the wallet picker still
 * chooses the person's main wallet, and a draft keeps every field. It opens by
 * itself when something in it is already filled in, so nothing is saved that
 * was not seen, and when something in it is in error: a picture, a choice or
 * the wallet has no field of its own name for focusFirstInvalidField to find.
 */
export function FoldedFieldGroups<T extends Record<string, unknown>>({
  untouched,
  ...props
}: FoldedFieldGroupsProps<T>) {
  const { visibleFieldGroups, isGroupVisible, isFieldVisible, formState } = props;
  const { first, more } = useMemo(() => splitFieldGroups(visibleFieldGroups), [visibleFieldGroups]);
  const filled = hasFilledField(more, formState.data, untouched);
  const inError = hasFieldInError(more, formState.errors);
  const [open, setOpen] = useState(filled);
  useEffect(() => {
    if (filled || inError) {
      setOpen(true);
    }
  }, [filled, inError]);
  const chooserField = currencyChooserField([...first, ...more], isGroupVisible, isFieldVisible);

  return (
    <>
      <FormFieldGroups {...props} visibleFieldGroups={first} chooserField={chooserField} />
      {more.length > 0 && (
        <details
          open={open}
          onToggle={event => setOpen(event.currentTarget.open)}
          className="group rounded-md border border-subtle"
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium text-fg-primary [&::-webkit-details-marker]:hidden">
            <span className="flex-1">
              More details
              <span className="block text-xs font-normal text-fg-secondary">
                All optional. You can add them later.
              </span>
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="space-y-8 border-t border-subtle p-3">
            <FormFieldGroups {...props} visibleFieldGroups={more} chooserField={chooserField} />
          </div>
        </details>
      )}
    </>
  );
}
