-- A task can be handed over: to one of the person's own bots today, to a
-- robot run through Loki later, which is the same thing to the task. Until
-- now a task could only be done by the person who wrote it, or talked about
-- with a bot; nothing recorded that someone else had it.
--
-- delegate_assistant_id: who has it (a bot of the owner's).
-- delegate_state: working (it was handed over and the bot is on it),
--   reported (the bot answered: what it did, what is left for the person),
--   failed (it could not run; the note says why).
-- delegate_note: the first lines of what came back, shown on the task.
-- delegate_conversation_id: the thread the full answer is in.
--
-- The task stays the person's own and stays open: a bot ticks it off only
-- if the person let that bot use the to-do list on its own.

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS delegate_assistant_id UUID
    REFERENCES public.ai_assistants(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS delegate_state TEXT,
  ADD COLUMN IF NOT EXISTS delegate_note TEXT,
  ADD COLUMN IF NOT EXISTS delegate_conversation_id UUID,
  ADD COLUMN IF NOT EXISTS delegated_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tasks_delegate_state_check'
  ) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_delegate_state_check
      CHECK (delegate_state IS NULL OR delegate_state IN ('working', 'reported', 'failed'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tasks_delegate_note_check'
  ) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_delegate_note_check
      CHECK (delegate_note IS NULL OR char_length(delegate_note) <= 600);
  END IF;
END $$;
