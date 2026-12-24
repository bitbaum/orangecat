'use client';

import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';

const button =
  'flex min-h-11 min-w-11 items-center justify-center rounded-md text-fg-tertiary hover:bg-surface-raised hover:text-fg-primary disabled:opacity-30';

/** Move or remove the current block. */
export default function BlockControls({
  disabled,
  first,
  last,
  onMove,
  onRemove,
}: {
  disabled?: boolean;
  first: boolean;
  last: boolean;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <div className="mt-1 flex items-center justify-end gap-1">
      <button
        type="button"
        disabled={disabled || first}
        onClick={() => onMove(-1)}
        aria-label="Move block up"
        className={button}
      >
        <ArrowUp className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        disabled={disabled || last}
        onClick={() => onMove(1)}
        aria-label="Move block down"
        className={button}
      >
        <ArrowDown className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onRemove}
        aria-label="Remove block"
        className={button}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
