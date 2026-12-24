'use client';

/**
 * The quiet word that a change was kept, with the way back. It stands at the
 * right of the first field's name and takes no room of its own (its height and
 * the sheet's gap are given back), so there is no empty line before a change
 * and nothing moves after one.
 */
export const SAVED_COPY = { saving: 'Saving', saved: 'Saved', undo: 'Undo' } as const;

export function SavedLine({
  saving,
  onUndo,
}: {
  saving: 'idle' | 'saving' | 'saved';
  /** Left out when there is nothing to take back. */
  onUndo?: () => void;
}) {
  return (
    <div className="-mb-14 -mt-2 flex min-h-11 items-center self-end gap-3 text-sm text-fg-tertiary">
      <span role="status">
        {saving === 'saving' ? SAVED_COPY.saving : saving === 'saved' ? SAVED_COPY.saved : ''}
      </span>
      {saving === 'saved' && onUndo && (
        <button
          type="button"
          onClick={onUndo}
          className="min-h-11 text-fg-secondary underline underline-offset-2"
        >
          {SAVED_COPY.undo}
        </button>
      )}
    </div>
  );
}
