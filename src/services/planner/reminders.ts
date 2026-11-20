/**
 * Reminders that fall due tell their owner: an in-app notification, once.
 *
 * A reminder is a task with is_reminder = true and a due_date (the Cat's
 * set_reminder, services/planner/tasks.ts). Until 2026-11-19 nothing read it
 * at its time. The task-reminders job runs this every 5 minutes. No model is
 * involved: it reads rows and writes notifications.
 *
 * Each reminder is claimed before it is sent (reminded_at set where it is
 * still null), so two overlapping runs never send one twice. A reminder more
 * than a week overdue when first seen is marked without a notice: a sudden
 * burst of old reminders after an outage helps nobody.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { NotificationService } from '@/lib/services/notifications';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';

export const REMINDER_STALE_MS = 7 * 24 * 60 * 60 * 1000;

interface DueReminder {
  id: string;
  created_by: string;
  title: string;
  due_date: string;
  description: string | null;
}

/** The notice for one reminder. Pure. */
export function reminderNotice(task: Pick<DueReminder, 'id' | 'title' | 'description'>) {
  const notes = (task.description ?? '')
    .split('\n')
    .filter(line => line.trim() && line.trim() !== 'Reminder set by My Cat')
    .join(' ')
    .replace(/^Notes:\s*/i, '')
    .trim();
  return {
    title: `Reminder: ${task.title}`,
    message: notes ? (notes.length > 160 ? `${notes.slice(0, 159)}…` : notes) : null,
    actionUrl: ROUTES.DASHBOARD.TASKS_VIEW(task.id),
  };
}

/** True when a reminder is too old to announce now. Pure. */
export function isStaleReminder(dueDate: string, now: Date): boolean {
  return now.getTime() - new Date(dueDate).getTime() > REMINDER_STALE_MS;
}

export interface ReminderRun {
  due: number;
  sent: number;
  skippedStale: number;
  failed: number;
}

export async function sendDueReminders(
  admin: AnySupabaseClient,
  limit: number,
  now: Date = new Date()
): Promise<ReminderRun> {
  const run: ReminderRun = { due: 0, sent: 0, skippedStale: 0, failed: 0 };
  const { data, error } = await fromTable(admin, DATABASE_TABLES.TASKS)
    .select('id, created_by, title, due_date, description')
    .eq('is_reminder', true)
    .eq('is_completed', false)
    .is('reminded_at', null)
    .lte('due_date', now.toISOString())
    .order('due_date', { ascending: true })
    .limit(limit);
  if (error) {
    throw error;
  }
  const rows = (data ?? []) as unknown as DueReminder[];
  run.due = rows.length;
  const notifications = new NotificationService(admin);
  for (const task of rows) {
    const { data: claimed } = await fromTable(admin, DATABASE_TABLES.TASKS)
      .update({ reminded_at: now.toISOString() })
      .eq('id', task.id)
      .is('reminded_at', null)
      .select('id');
    if (!Array.isArray(claimed) || claimed.length === 0) {
      continue;
    }
    if (isStaleReminder(task.due_date, now)) {
      run.skippedStale += 1;
      continue;
    }
    try {
      const notice = reminderNotice(task);
      await notifications.createNotification({
        recipientUserId: task.created_by,
        type: 'system',
        title: notice.title,
        message: notice.message,
        actionUrl: notice.actionUrl,
        metadata: { kind: 'task_reminder', taskId: task.id },
      });
      run.sent += 1;
    } catch {
      run.failed += 1;
    }
  }
  return run;
}
