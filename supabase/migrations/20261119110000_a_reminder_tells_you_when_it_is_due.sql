-- A reminder the Cat set ("remind me tomorrow at 9") was stored as a task
-- with is_reminder = true and a due_date, and then nothing happened at that
-- time: no job read it (QA 2026-11-19, the Cat answered "Set reminder" and
-- no reminder ever came). The task-reminders job (api/cron/task-reminders,
-- every 5 minutes) now sends its owner an in-app notification when it falls
-- due, once: reminded_at records that it was sent.

ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS reminded_at timestamptz;

CREATE INDEX IF NOT EXISTS tasks_reminders_due_idx
  ON public.tasks (due_date)
  WHERE is_reminder = true AND is_completed = false AND reminded_at IS NULL;
