-- When a bot's work on a to-do ended, and what a yes led to.
--
-- A program outside reads both. "Finished at" was nowhere: the row only had
-- the moment it last changed, which any later edit of the to-do moves. And
-- what came of a yes was a line in the bot's chat, or nowhere when the Cat had
-- asked, so a program that said yes twice (its connection dropped after the
-- first) could not be told what the first one did.
--
-- The end is written here and not in the app: five places end a hand-over, and
-- the next one would forget. The function runs with the caller's own rights
-- and is only ever a trigger, so nobody may call it.
-- Safe to run twice.

ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS delegate_ended_at timestamptz;

CREATE OR REPLACE FUNCTION public.a_hand_over_ends()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.delegate_state IS DISTINCT FROM OLD.delegate_state THEN
    NEW.delegate_ended_at :=
      CASE WHEN NEW.delegate_state IN ('reported', 'failed') THEN now() END;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.a_hand_over_ends() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS a_hand_over_ends ON public.tasks;
CREATE TRIGGER a_hand_over_ends
  BEFORE UPDATE OF delegate_state ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.a_hand_over_ends();

-- { answer: yes|no, ok, sentence, url, undo }. The row's own rules cover it.
ALTER TABLE public.cat_pending_actions ADD COLUMN IF NOT EXISTS outcome jsonb;
