'use client';

import { useId, useState, type ReactNode } from 'react';

/**
 * The kinds with few items, behind one chip. Opening it adds their chips to
 * the row in place, so they scroll with the others; a popover would be cut off
 * by the row's sideways scroll on a phone.
 */
export function DiscoverMoreChips({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(value => !value)}
        className="oc-discover-chip"
      >
        {open ? 'Fewer kinds' : 'More kinds'}
      </button>
      <span id={id} hidden={!open} className="contents">
        {children}
      </span>
    </>
  );
}
