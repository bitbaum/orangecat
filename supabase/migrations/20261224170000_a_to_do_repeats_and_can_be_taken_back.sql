-- A to-do you can run your day from: it repeats, it can be un-ticked, and
-- only the person who made it can change it.
--
-- Until now a "recurring" to-do was reset to idle and never got a next date
-- (schedule_cron was stored and read by nobody), a tick could not be taken
-- back, and a person who had been ASKED to do a to-do could rewrite or
-- archive it.
--
-- Safe to run twice.

-- ── 1. What a to-do knows about itself ──────────────────────────────────────
-- due_has_time: false when the person named a day only. The day is still stored
--   as its last minute; this says that minute is not a time anyone chose. NULL
--   on rows written before today, where the clock itself has to tell.
-- repeat_rule: one rule in RFC 5545 words ("FREQ=WEEKLY;BYDAY=MO"). NULL = once.
-- made_by: 'me', 'cat', a bot's id or an outside program's id, as on a calendar
--   entry. NULL = written before this was kept.
-- words_from: the least trusted source of its words, so a program reading it
--   knows whether they are the person's own.
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS due_has_time boolean,
  ADD COLUMN IF NOT EXISTS repeat_rule text,
  ADD COLUMN IF NOT EXISTS made_by text,
  ADD COLUMN IF NOT EXISTS words_from text;

-- What the completion changed, so that taking it back can put it back.
ALTER TABLE public.task_completions ADD COLUMN IF NOT EXISTS was jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tasks_repeat_rule_check') THEN
    ALTER TABLE public.tasks ADD CONSTRAINT tasks_repeat_rule_check
      CHECK (repeat_rule IS NULL OR (repeat_rule ~ '^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)' AND char_length(repeat_rule) <= 200));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tasks_made_by_check') THEN
    ALTER TABLE public.tasks ADD CONSTRAINT tasks_made_by_check
      CHECK (made_by IS NULL OR char_length(made_by) BETWEEN 1 AND 64);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tasks_words_from_check') THEN
    ALTER TABLE public.tasks ADD CONSTRAINT tasks_words_from_check
      CHECK (words_from IS NULL OR words_from IN ('me', 'cat', 'bot', 'others'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS task_requests_open_for_idx
  ON public.task_requests (requested_user_id)
  WHERE status IN ('pending', 'accepted');

-- ── 2. Ticking off keeps what it changed ────────────────────────────────────
-- As before, plus: a repeating to-do stays open, and the state before is
-- written on the completion. It is written here and not taken from the row that
-- was inserted, because that row can come from a browser.
CREATE OR REPLACE FUNCTION public.reset_task_on_completion() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  UPDATE task_completions c
  SET was = (
    SELECT jsonb_build_object(
      'current_status', t.current_status,
      'repeat_rule', t.repeat_rule,
      'due_date', t.due_date,
      'due_has_time', t.due_has_time,
      'reminded_at', t.reminded_at,
      'requests', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'responded_by', r.responded_by))
        FROM task_requests r
        WHERE r.task_id = t.id AND r.status IN ('pending', 'accepted')), '[]'::jsonb))
    FROM tasks t WHERE t.id = NEW.task_id)
  WHERE c.id = NEW.id;

  -- What comes back is open again; its next date is set by finish_task.
  UPDATE tasks
  SET current_status = 'idle',
      updated_at = now()
  WHERE id = NEW.task_id
  AND (task_type <> 'one_time' OR repeat_rule IS NOT NULL);

  UPDATE tasks
  SET is_completed = true,
      completed_at = NEW.completed_at,
      completed_by = NEW.completed_by,
      current_status = 'idle',
      updated_at = now()
  WHERE id = NEW.task_id
  AND task_type = 'one_time' AND repeat_rule IS NULL;

  UPDATE task_attention_flags
  SET is_resolved = true,
      resolved_by = NEW.completed_by,
      resolved_at = NEW.completed_at,
      resolved_by_completion_id = NEW.id
  WHERE task_id = NEW.task_id
  AND is_resolved = false;

  -- Whoever was asked to do it every Monday is still asked next Monday.
  UPDATE task_requests
  SET status = 'completed',
      completion_id = NEW.id,
      responded_by = COALESCE(responded_by, NEW.completed_by),
      updated_at = now()
  WHERE task_id = NEW.task_id
  AND status IN ('pending', 'accepted')
  AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.id = NEW.task_id AND t.repeat_rule IS NOT NULL);

  RETURN NEW;
END;
$$;

-- Tick off, in one step. The next date is worked out by the app (one reader of
-- repeat rules, src/services/planner/repeat.ts) and only stored here.
-- p_due_seen: the date the app worked the next one out from. p_named: the person
-- said which date they ticked, so a second tick soon after is meant.
-- Runs with the caller's own rights and only the server may call it.
CREATE OR REPLACE FUNCTION public.finish_task(
  p_task uuid, p_by uuid, p_due_seen timestamptz, p_next_due timestamptz,
  p_named boolean DEFAULT false, p_notes text DEFAULT NULL, p_minutes integer DEFAULT NULL)
RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  t tasks;
  last task_completions;
  v_id uuid;
BEGIN
  SELECT * INTO t FROM tasks x
  WHERE x.id = p_task AND NOT COALESCE(x.is_archived, false)
    AND (x.created_by = p_by OR EXISTS (SELECT 1 FROM task_requests r
      WHERE r.task_id = x.id AND r.requested_user_id = p_by AND r.status <> 'declined'))
  FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;

  SELECT * INTO last FROM task_completions c WHERE c.task_id = p_task ORDER BY c.created_at DESC, c.id LIMIT 1;
  IF t.is_completed THEN
    RETURN jsonb_build_object('outcome', 'already', 'completion_id', last.id);
  END IF;
  IF t.repeat_rule IS NOT NULL THEN
    -- A tick sent twice (a double tap, a retry) is one tick, not two weeks.
    IF NOT p_named AND last.completed_by = p_by AND last.created_at > now() - interval '1 minute' THEN
      RETURN jsonb_build_object('outcome', 'already', 'completion_id', last.id);
    END IF;
    IF t.due_date IS DISTINCT FROM p_due_seen OR p_next_due IS NULL THEN
      RETURN jsonb_build_object('outcome', 'changed');
    END IF;
  END IF;

  INSERT INTO task_completions (task_id, completed_by, completed_at, notes, duration_minutes)
  VALUES (p_task, p_by, now(), p_notes, p_minutes) RETURNING id INTO v_id;
  IF t.repeat_rule IS NOT NULL THEN
    UPDATE tasks SET due_date = p_next_due, reminded_at = NULL WHERE id = p_task;
  END IF;
  RETURN jsonb_build_object('outcome', 'done', 'completion_id', v_id);
END;
$$;

-- Take a tick back: the to-do, its flags and what was asked of people are as
-- they were, and the completion is gone.
CREATE OR REPLACE FUNCTION public.unfinish_task(p_task uuid, p_by uuid, p_completion uuid DEFAULT NULL)
RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  t tasks;
  c task_completions;
BEGIN
  SELECT * INTO t FROM tasks x
  WHERE x.id = p_task AND NOT COALESCE(x.is_archived, false)
    AND (x.created_by = p_by OR EXISTS (SELECT 1 FROM task_requests r
      WHERE r.task_id = x.id AND r.requested_user_id = p_by AND r.status <> 'declined'))
  FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;

  SELECT * INTO c FROM task_completions x WHERE x.task_id = p_task ORDER BY x.created_at DESC, x.id LIMIT 1;
  IF p_completion IS NOT NULL AND c.id IS DISTINCT FROM p_completion THEN
    RETURN jsonb_build_object('outcome', CASE
      WHEN EXISTS (SELECT 1 FROM task_completions x WHERE x.id = p_completion AND x.task_id = p_task)
      THEN 'done_again' ELSE 'already' END);
  END IF;
  IF NOT COALESCE(t.is_completed, false) AND (c.id IS NULL
      -- Open and nothing named: only a tick of the last day can be meant.
      OR (p_completion IS NULL AND c.created_at < now() - interval '1 day')) THEN
    RETURN jsonb_build_object('outcome', 'already');
  END IF;
  IF c.id IS NOT NULL AND c.completed_by <> p_by AND t.created_by <> p_by THEN
    RETURN jsonb_build_object('outcome', 'not_yours');
  END IF;

  UPDATE tasks SET
    is_completed = false, completed_at = NULL, completed_by = NULL,
    current_status = COALESCE(c.was->>'current_status', 'idle')
  WHERE id = p_task;
  IF c.was->>'repeat_rule' IS NOT NULL THEN
    UPDATE tasks SET
      due_date = (c.was->>'due_date')::timestamptz,
      due_has_time = (c.was->>'due_has_time')::boolean,
      reminded_at = (c.was->>'reminded_at')::timestamptz
    WHERE id = p_task;
  END IF;
  IF c.id IS NOT NULL THEN
    UPDATE task_attention_flags
    SET is_resolved = false, resolved_by = NULL, resolved_at = NULL, resolved_by_completion_id = NULL
    WHERE resolved_by_completion_id = c.id;
    UPDATE task_requests r
    SET status = COALESCE(w->>'status', 'pending'), responded_by = (w->>'responded_by')::uuid, completion_id = NULL
    FROM task_requests s
    LEFT JOIN LATERAL jsonb_array_elements(COALESCE(c.was->'requests', '[]'::jsonb)) AS w ON (w->>'id')::uuid = s.id
    WHERE r.id = s.id AND s.completion_id = c.id;
    DELETE FROM task_completions WHERE id = c.id;
  END IF;
  RETURN jsonb_build_object('outcome', 'open');
END;
$$;

REVOKE ALL ON FUNCTION public.finish_task(uuid, uuid, timestamptz, timestamptz, boolean, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_task(uuid, uuid, timestamptz, timestamptz, boolean, text, integer) TO service_role;
REVOKE ALL ON FUNCTION public.unfinish_task(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unfinish_task(uuid, uuid, uuid) TO service_role;

-- ── 3. Who may do what ──────────────────────────────────────────────────────
-- Asked and said "not me": it is not in front of you any more.
CREATE OR REPLACE FUNCTION public.task_asked_of_me(p_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.task_requests r
     WHERE r.task_id = p_task_id
       AND r.requested_user_id = (SELECT auth.uid())
       AND r.status <> 'declined'
  );
$$;
REVOKE ALL ON FUNCTION public.task_asked_of_me(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.task_asked_of_me(uuid) TO authenticated, service_role;

-- A person asked may tick it and comment. Changing, moving and removing it are
-- for the person who made it.
DROP POLICY IF EXISTS tasks_update ON public.tasks;
CREATE POLICY tasks_update ON public.tasks FOR UPDATE TO authenticated
  USING (created_by = (SELECT auth.uid()))
  WITH CHECK (created_by = (SELECT auth.uid()));

-- Asking someone shows them the to-do, so both ends are asked: you are the one
-- asking, AND the to-do is yours to show.
DROP POLICY IF EXISTS "People who can see the task can ask someone" ON public.task_requests;
DROP POLICY IF EXISTS "The person who made it can ask someone" ON public.task_requests;
CREATE POLICY "The person who made it can ask someone" ON public.task_requests FOR INSERT TO authenticated
  WITH CHECK (
    requested_by = (SELECT auth.uid())
    AND requested_user_id IS NOT NULL
    AND status = 'pending'
    AND EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND t.created_by = (SELECT auth.uid()))
  );

-- An answer is yes or no, in your own name. "Completed" comes from ticking it off.
DROP POLICY IF EXISTS "Users can respond to requests" ON public.task_requests;
CREATE POLICY "Users can respond to requests" ON public.task_requests FOR UPDATE TO authenticated
  USING (requested_user_id = (SELECT auth.uid()) AND status <> 'completed')
  WITH CHECK (
    requested_user_id = (SELECT auth.uid())
    AND status IN ('accepted', 'declined')
    AND responded_by = (SELECT auth.uid())
  );
REVOKE UPDATE ON public.task_requests FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (completion_id) ON public.task_requests FROM PUBLIC, anon, authenticated;
GRANT UPDATE (status, response_message, responded_by) ON public.task_requests TO authenticated;

DO $$
BEGIN
  IF has_function_privilege('authenticated', 'public.finish_task(uuid, uuid, timestamptz, timestamptz, boolean, text, integer)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.unfinish_task(uuid, uuid, uuid)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.task_asked_of_me(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'a to-do function is still open';
  END IF;
END $$;
