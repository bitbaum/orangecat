'use client';

/**
 * Everything the calendar page writes: an entry added (with Undo) or
 * removed, a to-do added for a day, a task ticked off or moved. Each ends
 * the same way: the view reloads and a line says what happened.
 */

import { toast } from 'sonner';
import { formatTime, type ISODate } from '@bitbaum/whenkit';
import { API_ROUTES } from '@/config/api-routes';
import type { CalendarPageRow } from '@/services/planner/calendar-page';
import type { Attachment } from '@bitbaum/chatkit';
import type { QuickAdd as Parsed } from '@/services/planner/quick-add';
import { APP_LOCALE } from '@/utils/locale';
import { browserTimeZone } from '@/utils/timezone';
import { dayHeading } from '../days';
import { handOver, type Bot } from '../HandOver';
import { taskAdd, taskDone, taskMove } from '../task-actions';
import { CALENDAR_COPY } from './copy';

export function useCalendarWrites({
  anchor,
  today,
  openedTitle,
  setBusy,
  setAnchor,
  reload,
  onClosed,
  onTaskChanged,
}: {
  anchor: ISODate;
  today: ISODate;
  /** The entry whose sheet is open, named when it is removed. */
  openedTitle: string | undefined;
  setBusy: (busy: boolean) => void;
  setAnchor: (day: ISODate) => void;
  reload: () => Promise<void>;
  /** The open sheet's row is gone or changed: close it. */
  onClosed: () => void;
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
          onClick: () => void remove(id, true),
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

  async function remove(entryId: string, quiet = false) {
    setBusy(true);
    const res = await fetch(API_ROUTES.CALENDAR.BY_ID(entryId), { method: 'DELETE' }).catch(
      () => null
    );
    setBusy(false);
    if (!res?.ok) {
      toast.error(CALENDAR_COPY.notRemoved);
      return;
    }
    const title = openedTitle;
    onClosed();
    await reload();
    if (!quiet) {
      toast.success(title ? CALENDAR_COPY.removed(title) : CALENDAR_COPY.removed('the entry'));
    }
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

  /** Tick a task off, or move it, from the day it is shown on. */
  async function changeTask(row: CalendarPageRow, toDay: ISODate | null) {
    if (!row.taskId) {
      return;
    }
    setBusy(true);
    const changed = await (toDay ? taskMove(row.taskId, toDay) : taskDone(row.taskId));
    setBusy(false);
    if (!changed) {
      toast.error(CALENDAR_COPY.taskNotChanged);
      return;
    }
    onClosed();
    onTaskChanged();
    await reload();
    toast.success(
      toDay
        ? CALENDAR_COPY.taskMoved(row.title, dayHeading(toDay, today))
        : CALENDAR_COPY.taskDoneToast(row.title)
    );
  }

  /** Give a task to one of the person's bots, from the day it is shown on. */
  async function giveTask(row: CalendarPageRow, bot: Bot) {
    if (!row.taskId) {
      return;
    }
    setBusy(true);
    const refused = await handOver(row.taskId, bot.id);
    setBusy(false);
    if (refused) {
      toast.error(refused);
      return;
    }
    onClosed();
    onTaskChanged();
    toast.success(CALENDAR_COPY.taskHanded(row.title, bot.title));
  }

  return { add, remove, addTask, changeTask, giveTask };
}
