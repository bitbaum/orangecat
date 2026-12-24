-- A to-do that was sent to Loki says so, and says how that stands.
--
-- "Send to Loki" used to open the Cat with prepared words. Nothing was sent
-- unless the model then acted, and the to-do kept no trace of it. Now the
-- to-do itself is sent (ref "todo:<id>"), and what Loki answers is kept here.
-- What happens to the run later is written to the same columns by the door
-- Loki posts to (/api/integrations/loki/run-update).
--
-- loki_state:   waiting (sent, nobody has started) | working | needs_you |
--               done | failed | stopped. NULL = never sent.
-- loki_run_id:  Loki's own id of the run, once it gave one.
-- loki_project: the project's name, as the person picked it.
-- loki_url:     where in Loki to look. Read back only when it is on Loki's
--               own address (lokiAddress, src/config/ecosystem.ts).
-- loki_note:    Loki's last sentence about it.
-- loki_at:      when this was last written.
--
-- No new rule is needed: only the person who made a to-do may change its row
-- (tasks_update, 20261224170000). Safe to run twice.

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS loki_state text,
  ADD COLUMN IF NOT EXISTS loki_run_id text,
  ADD COLUMN IF NOT EXISTS loki_project text,
  ADD COLUMN IF NOT EXISTS loki_url text,
  ADD COLUMN IF NOT EXISTS loki_note text,
  ADD COLUMN IF NOT EXISTS loki_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tasks_loki_state_check') THEN
    ALTER TABLE public.tasks ADD CONSTRAINT tasks_loki_state_check
      CHECK (loki_state IS NULL OR loki_state IN ('waiting', 'working', 'needs_you', 'done', 'failed', 'stopped'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tasks_loki_words_check') THEN
    ALTER TABLE public.tasks ADD CONSTRAINT tasks_loki_words_check
      CHECK (char_length(COALESCE(loki_run_id, '')) <= 100
        AND char_length(COALESCE(loki_project, '')) <= 200
        AND char_length(COALESCE(loki_url, '')) <= 1000
        AND char_length(COALESCE(loki_note, '')) <= 1000);
  END IF;
END $$;
