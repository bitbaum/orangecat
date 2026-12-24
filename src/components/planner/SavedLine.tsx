'use client';

/** The quiet word that a change was kept, with the way back. */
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
    <div className="flex min-h-11 items-center gap-3 text-sm text-fg-tertiary">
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
