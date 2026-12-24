'use client';

import { INSERT_BLOCK_OPTIONS, type InsertBlockKind } from './rich-blocks';

const option =
  'min-h-11 rounded-md border border-subtle bg-surface-page px-2.5 text-left text-xs font-medium text-fg-primary hover:bg-surface-raised';

/** What `/` and "Add block" offer. */
export default function InsertBlockMenu({
  onInsert,
  onPhoto,
}: {
  onInsert: (kind: InsertBlockKind) => void;
  onPhoto?: () => void;
}) {
  return (
    <div
      role="menu"
      aria-label="Insert block"
      className="grid grid-cols-2 gap-1.5 border-b border-subtle bg-surface-raised/40 p-3 sm:grid-cols-4"
    >
      {INSERT_BLOCK_OPTIONS.map(([kind, label]) => (
        <button
          key={kind}
          type="button"
          role="menuitem"
          onClick={() => onInsert(kind)}
          className={option}
        >
          {label}
        </button>
      ))}
      {onPhoto && (
        <button type="button" role="menuitem" onClick={onPhoto} className={option}>
          Photo
        </button>
      )}
    </div>
  );
}
