/** What the calendar does to one of the person's own entries, and how it is taken back. */
import { toast } from 'sonner';
import { API_ROUTES } from '@/config/api-routes';
import type { CalendarEntry } from '@/services/planner/entry-shape';
import { plannerCall } from '../planner-call';
import type { TakeBack } from '../useRecord';
import { CALENDAR_COPY as C } from './copy';

const R = API_ROUTES.CALENDAR;

export const fetchEntry = (id: string) => plannerCall<{ entry: CalendarEntry }>(R.BY_ID(id));

/** The fields a person can change; leave one out to leave it as it is. */
export type EntryEdit = {
  title?: string;
  /** A day (a whole day), or a day and a time. */
  start?: string;
  /** The last day of a whole-day entry. */
  end?: string;
  minutes?: number;
  where?: string | null;
  notes?: string | null;
  repeats?: string | null;
};

export const editEntry = (id: string, edit: EntryEdit) =>
  plannerCall<{ entry: CalendarEntry; undo: TakeBack | null }>(R.BY_ID(id), 'PATCH', edit);

/** Take an entry out, and offer to put it back. Null when it is out, else why not. */
export async function dropEntry(
  entry: { id: string; title: string },
  onChanged: () => unknown
): Promise<string | null> {
  const gone = await plannerCall<{ undo: TakeBack | null }>(R.BY_ID(entry.id), 'DELETE');
  if (!gone.ok) {
    return gone.error;
  }
  const back = gone.data.undo;
  toast.success(C.removed(entry.title), {
    ...(back ? { action: { label: C.undo, onClick: () => void putBack() } } : {}),
  });
  onChanged();
  return null;

  async function putBack() {
    const put = back ? await plannerCall(R.BASE, 'POST', back.arguments) : null;
    if (put?.ok) {
      toast.success(C.isBack(entry.title));
    } else {
      toast.error(put?.error ?? C.notAdded);
    }
    onChanged();
  }
}
