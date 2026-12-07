-- A visitor reads events again.
--
-- 20261203230000 added co-manager policies on events, event_roles and
-- event_managers, each calling is_event_co_manager(), and revoked EXECUTE on
-- that function from anon. The policies were created without a TO clause, so
-- they apply to every role, anon included. Postgres evaluates every permissive
-- policy of the command, so a signed-out SELECT on events now fails with
-- "permission denied for function is_event_co_manager" instead of returning
-- the published events: /api/events/nearby answered 500 to every visitor, and
-- every signed-out read of events, event_roles and event_attendees broke.
--
-- 20261113120000 left the same trap on the task tables (task_asked_of_me,
-- task_visible_to_me are authenticated-only), and 20261007120000 on
-- event_attendees (can_check_in_at).
--
-- Every one of these policies only ever grants a row to a signed-in person
-- (each compares against auth.uid() or calls a function that does), so
-- scoping them TO authenticated changes nothing for anyone signed in and, for
-- anon, turns an error into "this policy does not apply". The functions stay
-- closed to anon.
--
-- __tests__/unit/migrations/a-visitor-policy-never-calls-a-closed-function.test.ts
-- fails a future migration that reopens the trap.
--
-- Rollback: ALTER POLICY <name> ON <table> TO public; for each line below
-- (which restores the 500).

ALTER POLICY events_co_managers_select ON public.events TO authenticated;
ALTER POLICY events_co_managers_update ON public.events TO authenticated;
ALTER POLICY event_roles_co_managers_write ON public.event_roles TO authenticated;
ALTER POLICY event_managers_select ON public.event_managers TO authenticated;
ALTER POLICY event_attendees_select ON public.event_attendees TO authenticated;

ALTER POLICY tasks_select ON public.tasks TO authenticated;
ALTER POLICY tasks_update ON public.tasks TO authenticated;
ALTER POLICY "People who can see the task can view completions" ON public.task_completions TO authenticated;
ALTER POLICY "People who can see the task can complete it" ON public.task_completions TO authenticated;
ALTER POLICY "People who can see the task can view attention flags" ON public.task_attention_flags TO authenticated;
ALTER POLICY "People who can see the task can flag it" ON public.task_attention_flags TO authenticated;
ALTER POLICY "People who can see the task can update attention flags" ON public.task_attention_flags TO authenticated;
ALTER POLICY "Users can view their requests" ON public.task_requests TO authenticated;
ALTER POLICY "People who can see the task can ask someone" ON public.task_requests TO authenticated;
