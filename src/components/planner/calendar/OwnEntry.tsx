'use client';

/** An entry of your own, changed where it stands; leaving a field keeps it. */
import { useCallback, useState } from 'react';
import type { ISODate } from '@bitbaum/whenkit';
import Button from '@/components/ui/Button';
import type { CalendarEntry } from '@/services/planner/entry-shape';
import { dayHeading } from '../days';
import { LoadingRows } from '../LoadingRows';
import { SavedLine } from '../SavedLine';
import { SavedText } from '../SavedText';
import { TryAgain } from '../TryAgain';
import { useRecord } from '../useRecord';
import { CALENDAR_COPY as C } from './copy';
import { dropEntry, editEntry, fetchEntry, type EntryEdit } from './entry-calls';
import { EntryWhen } from './EntryWhen';

export function OwnEntry({
  id,
  day: tapped,
  today,
  onChanged,
  onClose,
}: {
  id: string;
  /** The day it was opened on. */
  day: ISODate;
  today: ISODate;
  onChanged: () => unknown;
  onClose: () => void;
}) {
  const read = useCallback(() => fetchEntry(id), [id]);
  const change = useCallback((edit: EntryEdit) => editEntry(id, edit), [id]);
  const { record, state, saving, save, retry, canTakeBack, takeBack } = useRecord<
    { entry: CalendarEntry },
    EntryEdit
  >(read, change, onChanged);
  const [shown, setShown] = useState(tapped);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state === 'loading') {
    return <LoadingRows label={C.opening} />;
  }
  if (state === 'failed') {
    return <TryAgain message={C.entryFailed} onRetry={retry} />;
  }
  if (state === 'gone' || !record) {
    return <p className="mb-0 text-base text-fg-secondary">{C.entryGone}</p>;
  }
  const { entry } = record;
  // One that happens once is on its own day, also when it was opened on its second.
  const day = entry.repeats ? shown : entry.start.slice(0, 10);

  async function remove(only?: ISODate) {
    setBusy(true);
    const refused = await dropEntry({ id, title: entry.title, day: only }, onChanged);
    setBusy(false);
    setError(refused);
    if (!refused) {
      onClose();
    }
  }

  return (
    <>
      <SavedLine
        saving={saving}
        onUndo={
          canTakeBack
            ? () => {
                setShown(tapped);
                void takeBack().then(setError);
              }
            : undefined
        }
      />
      <SavedText
        label={C.what}
        value={entry.title}
        maxLength={200}
        needed={C.whatNeeded}
        onSave={title => save({ title })}
      />
      <EntryWhen entry={entry} day={day} today={today} onDay={setShown} save={save} />
      <SavedText
        label={C.where}
        value={entry.where ?? ''}
        maxLength={300}
        onSave={where => save({ where: where || null })}
      />
      <SavedText
        label={C.notes}
        value={entry.notes ?? ''}
        maxLength={2000}
        multiline
        onSave={notes => save({ notes: notes || null })}
      />
      {error && (
        <p role="alert" className="mb-0 text-sm text-status-negative">
          {error}
        </p>
      )}
      {entry.repeats && (
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={() => void remove(day)}
          className="self-start text-status-negative"
        >
          {C.removeDay(dayHeading(day, today))}
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        disabled={busy}
        onClick={() => void remove()}
        className="self-start text-status-negative"
      >
        {entry.repeats ? C.removeAll : C.remove}
      </Button>
    </>
  );
}
