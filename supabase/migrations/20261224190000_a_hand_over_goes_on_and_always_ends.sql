-- A task handed to a bot goes on after its first turn, and always ends.
--
-- Until now the task was marked "working", one turn ran inside the web
-- process, and whatever came of it was written back. A restart in between left
-- "working" for ever and the person could not hand the task over again; and a
-- turn that ended by asking for a yes, or by starting work in Loki, was called
-- "reported" although nothing had been done.
--
-- What a hand-over needs to survive is now on the task itself:
--   delegate_turns    how many turns it has had (five at most, in the app)
--   delegate_turn_at  a turn is running since then; empty while it waits
--   delegate_waits    what it waits for: a yes, or runs in Loki
--   delegate_next     what the bot is told at the start of its next turn
--   loki_run          the last word from Loki about this to-do
-- and a fourth state, needs_you: it asked, and only the person can answer.
--
-- The columns belong to the row, so the row's own rules cover them.
-- Safe to run twice.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'delegate_turn_at'
  ) THEN
    ALTER TABLE public.tasks ADD COLUMN delegate_turn_at timestamptz;
    -- What says "working" today had its turn begin when it was handed over. The
    -- sweep then ends the ones that were lost. Only when the column is new: a
    -- second run must not mark a waiting task as running.
    UPDATE public.tasks SET delegate_turn_at = COALESCE(delegated_at, updated_at, now())
    WHERE delegate_state = 'working';
  END IF;
END $$;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS delegate_turns integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delegate_waits jsonb,
  ADD COLUMN IF NOT EXISTS delegate_next text,
  ADD COLUMN IF NOT EXISTS loki_run jsonb;

-- migration-safety: contract-ok the check is only widened: everything the previous release writes still passes.
ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_delegate_state_check;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_delegate_state_check
  CHECK (delegate_state IS NULL OR delegate_state IN ('working', 'needs_you', 'reported', 'failed'));

-- Several tasks handed to one bot queue: it has one thread, and two turns in it
-- at once would read each other's half-finished lines. The app looks first; this
-- is what holds when two requests look at the same moment. The person is part
-- of the key, so nobody can hold up somebody else's bot by naming it on a task
-- of their own. Tasks that already run side by side are ended first, all but the
-- newest, or the index could not be made.
UPDATE public.tasks t
SET delegate_state = 'failed',
    delegate_turn_at = NULL,
    delegate_note = 'The bot stopped before it finished. Hand it over again?',
    current_status = 'idle'
WHERE t.delegate_state = 'working' AND t.delegate_turn_at IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.tasks o
    WHERE o.created_by = t.created_by
      AND o.delegate_assistant_id = t.delegate_assistant_id
      AND o.delegate_state = 'working' AND o.delegate_turn_at IS NOT NULL
      AND (o.delegate_turn_at, o.id) > (t.delegate_turn_at, t.id)
  );
CREATE UNIQUE INDEX IF NOT EXISTS tasks_one_turn_per_bot
  ON public.tasks (created_by, delegate_assistant_id)
  WHERE delegate_state = 'working' AND delegate_turn_at IS NOT NULL;

-- What the jobs look for every few minutes.
CREATE INDEX IF NOT EXISTS tasks_with_a_bot
  ON public.tasks (delegate_state, delegated_at)
  WHERE delegate_state IN ('working', 'needs_you');

-- ── What Loki told us, once per run and state ───────────────────────────────
-- Loki repeats a message it got no answer to. The key is what makes a repeat
-- change nothing: one row, one notification. Written and read by the server
-- only, so there is no rule that lets a browser in, and no grant either.
CREATE TABLE IF NOT EXISTS public.loki_run_updates (
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  run_id     text NOT NULL,
  state      text NOT NULL CHECK (state IN ('working', 'needs_you', 'done', 'failed', 'stopped')),
  project    text NOT NULL,
  task       text NOT NULL,
  summary    text,
  url        text,
  ref        text,
  issued_at  timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, run_id, state)
);
ALTER TABLE public.loki_run_updates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.loki_run_updates FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.loki_run_updates TO service_role;
