'use client';

/**
 * What the calendar page adds: an entry (with Undo), or a to-do for a day.
 * Both end the same way: the view reloads and a line says what happened.
 * Changing one that is there is its own sheet's work.
 */

import { toast } from 'sonner';
import { formatTime, type ISODate } from '@bitbaum/whenkit';
import { API_ROUTES } from '@/config/api-routes';
import type { Attachment } from '@bitbaum/chatkit';
import type { QuickAdd as Parsed } from '@/services/planner/quick-add';
import { APP_LOCALE } from '@/utils/locale';
import { browserTimeZone } from '@/utils/timezone';
import { dayHeading } from '../days';
import { plannerCall } from '../planner-call';
import { taskAdd } from '../task-actions';
import { CALENDAR_COPY } from './copy';

export function useCalendarWrites({
  anchor,
  today,
  setBusy,
  setAnchor,
  reload,
  onTaskChanged,
}: {
  anchor: ISODate;
  today: ISODate;
  setBusy: (busy: boolean) => void;
  setAnchor: (day: ISODate) => void;
  reload: () => Promise<void>;
  /** The to-do list changed: whoever counts it counts again. */
  onTaskChanged: () => void;
}) {
  /** Write one entry; on success show it, with Undo. */
  async function add(entry: Parsed): Promise<boolean> {
    const day = entry.day ?? anchor;
    setBusy(true);
    try {
      const res = await fetch(API_ROUTES.CALENDAR.BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: entry.title,
          start: entry.time ? `${day}T${entry.time}` : day,
          minutes: entry.time ? (entry.minutes ?? 60) : null,
          where: entry.place,
          repeats: entry.repeats ?? null,
          zone: browserTimeZone(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { id?: string } };
      if (!res.ok || !json.data?.id) {
        throw new Error('not added');
      }
      const id = json.data.id;
      setAnchor(day);
      await reload();
      const when = `${dayHeading(day, today)}${entry.time ? ` · ${formatTime(entry.time, APP_LOCALE)}` : ''}`;
      toast.success(CALENDAR_COPY.added(`${entry.title} · ${when}`), {
        action: {
          label: CALENDAR_COPY.undo,
          onClick: () => void takeOut(id),
        },
      });
      return true;
    } catch {
      toast.error(CALENDAR_COPY.notAdded);
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** Undo of an entry just added: its line is gone already, so only a failure is said. */
  async function takeOut(entryId: string) {
    const gone = await plannerCall(API_ROUTES.CALENDAR.BY_ID(entryId), 'DELETE');
    if (!gone.ok) {
      toast.error(gone.error);
    }
    await reload();
  }

  /** A to-do for that day, from the calendar's own add sheet. */
  async function addTask(entry: Parsed, files: Attachment[] = []): Promise<boolean> {
    setBusy(true);
    const added = await taskAdd(entry.title, entry.day ?? anchor, files, entry);
    setBusy(false);
    if (!added) {
      toast.error(CALENDAR_COPY.notAdded);
      return false;
    }
    setAnchor(entry.day ?? anchor);
    onTaskChanged();
    await reload();
    toast.success(CALENDAR_COPY.taskAdded(entry.title));
    return true;
  }

  return { add, addTask };
}
