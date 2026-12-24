-- A second look at who may read and write, after 20261224160000.
--
-- That change asked "is this your name?" of every row a browser writes. What
-- was left asks the next question: may you see the thing you are answering,
-- and is this number, this stamp or this other person yours to write at all?
--
-- Each opening was tried on a scratch Postgres with every migration applied,
-- as a visitor and as an unrelated person, before and after this file, and
-- then each thing the owner does. Nothing is deleted. Safe to run twice.

-- ── 1. Answering a post ─────────────────────────────────────────────────────
-- Is it the server asking? A browser arrives as anon or authenticated, and
-- keeps that name inside a function that runs with its owner's rights, where
-- current_user no longer tells. The same test is_group_member uses.
CREATE OR REPLACE FUNCTION public.the_server_asks() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$ SELECT COALESCE(current_setting('role', true), 'none') NOT IN ('anon', 'authenticated') $$;
REVOKE ALL ON FUNCTION public.the_server_asks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.the_server_asks() TO service_role;

-- The read rule on timeline_events, for the places that run past it. A
-- function with its owner's rights never meets the rule on the table, so it
-- has to be asked. The two are kept the same by
-- __tests__/unit/migrations/what-the-server-says-is-the-servers.test.ts.
CREATE OR REPLACE FUNCTION public.can_read_post(p_event_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.timeline_events e
    WHERE e.id = p_event_id AND NOT e.is_deleted AND (
      e.actor_id = (SELECT auth.uid())
      OR e.visibility = 'public'
      OR (e.visibility = 'followers' AND EXISTS (
        SELECT 1 FROM public.follows f
        WHERE f.follower_id = (SELECT auth.uid()) AND f.following_id = e.actor_id))
      OR (e.visibility = 'private' AND e.parent_event_id IS NOT NULL
        AND public.owns_private_parent_event(e.parent_event_id))))
$$;
REVOKE ALL ON FUNCTION public.can_read_post(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_read_post(uuid) TO service_role;

-- On the tables and not in each function, so the functions, a plain insert and
-- the next way to answer a post all meet the same check. A post that is not
-- there and a post that is not for you get the same answer.
CREATE OR REPLACE FUNCTION public.an_answer_needs_a_post_you_can_read() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  n jsonb := to_jsonb(NEW);
  v_post uuid := (n->>TG_ARGV[0])::uuid;
BEGIN
  IF v_post IS NULL OR public.the_server_asks() THEN RETURN NEW; END IF;
  IF NOT public.can_read_post(v_post) THEN
    RAISE EXCEPTION 'This post could not be found' USING ERRCODE = '42501';
  END IF;
  IF n->>'parent_comment_id' IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.timeline_comments c
    WHERE c.id = (n->>'parent_comment_id')::uuid AND c.event_id = v_post) THEN
    RAISE EXCEPTION 'This comment is not under that post' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.an_answer_needs_a_post_you_can_read() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('timeline_comments', 'event_id', 'event_id, parent_comment_id'),
    ('timeline_likes', 'event_id', 'event_id'),
    ('timeline_dislikes', 'event_id', 'event_id'),
    ('timeline_interactions', 'event_id', 'event_id'),
    ('timeline_shares', 'original_event_id', 'original_event_id'),
    -- A reply and a quote are posts that name the post they answer.
    ('timeline_events', 'parent_event_id', 'parent_event_id')) AS t(tab, post, cols)
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS an_answer_needs_a_post ON public.%I', r.tab);
    EXECUTE format('CREATE TRIGGER an_answer_needs_a_post BEFORE INSERT OR UPDATE OF %s ON public.%I FOR EACH ROW EXECUTE FUNCTION public.an_answer_needs_a_post_you_can_read(%L)', r.cols, r.tab, r.post);
  END LOOP;
END $$;

-- ── 2. A guest's ticket ─────────────────────────────────────────────────────
-- The page counts how many tickets one address takes. Called straight from a
-- browser this function met no such count, and one script could take every
-- seat. The page now asks with the server's client.
REVOKE ALL ON FUNCTION public.claim_guest_ticket(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_guest_ticket(uuid, text) TO service_role;

-- ── 3. Who is on the crew ───────────────────────────────────────────────────
-- Both answered for any person's id. Now for yourself, or when the server asks.
CREATE OR REPLACE FUNCTION public.may_act_as(p_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$ SELECT p_user_id IS NOT NULL AND (public.the_server_asks() OR p_user_id IS NOT DISTINCT FROM auth.uid()) $$;
REVOKE ALL ON FUNCTION public.may_act_as(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.may_act_as(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.is_event_co_manager(p_event_id uuid, p_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.may_act_as(p_user_id) AND EXISTS (
    SELECT 1
    FROM public.event_managers m
    JOIN public.actors a ON a.id = m.actor_id
    WHERE m.event_id = p_event_id AND a.user_id = p_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.can_check_in_at(p_event_id uuid, p_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.may_act_as(p_user_id) AND (
    EXISTS (SELECT 1 FROM public.events e WHERE e.id = p_event_id AND e.user_id = p_user_id)
    OR public.is_event_co_manager(p_event_id, p_user_id)
    OR EXISTS (
      SELECT 1 FROM public.event_roles r
      WHERE r.event_id = p_event_id AND r.can_check_in AND p_user_id = ANY (r.assignee_user_ids)
    )
  );
$$;

-- No rule and no code uses it. It asks who is in whose conversation, and only
-- a fault inside it kept it from answering.
REVOKE ALL ON FUNCTION public.user_is_participant(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_is_participant(uuid, uuid) TO service_role;

-- ── 4. A comparison with nobody is not a yes ────────────────────────────────
-- `auth.uid() <> p_user_id` is NULL when either side is, and IF takes NULL for
-- "no objection". may_act_as says it whole: the person themselves, or the
-- server, which has no auth.uid() and answers for whom it writes.
--
-- Changed where it stands instead of pasting eleven functions again: the
-- rest of each body stays word for word what the database runs today.
DO $$
DECLARE
  f record;
  v_new text;
BEGIN
  FOR f IN SELECT p.oid, p.oid::regprocedure AS sig, pg_get_functiondef(p.oid) AS def FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY (ARRAY[
    'add_timeline_comment', 'update_timeline_comment', 'delete_timeline_comment',
    'like_timeline_event', 'unlike_timeline_event', 'dislike_timeline_event', 'undislike_timeline_event',
    'create_quote_reply', 'increment_platform_usage', 'check_platform_limit',
    'accept_group_invitation', 'decline_group_invitation', 'refund_ticket'])
  LOOP
    v_new := regexp_replace(f.def, 'auth\.uid\(\) IS NOT NULL AND auth\.uid\(\) (<>|!=) (p_user_id|p_actor_id)', 'NOT public.may_act_as(\2)', 'g');
    v_new := regexp_replace(v_new, 'auth\.uid\(\) (<>|!=) (p_user_id|p_actor_id)', 'NOT public.may_act_as(\2)', 'g');
    v_new := regexp_replace(v_new, 'inv\.user_id (<>|!=) auth\.uid\(\)', 'inv.user_id IS DISTINCT FROM auth.uid()', 'g');
    v_new := regexp_replace(v_new, '\) AND auth\.uid\(\) IS NOT NULL THEN', ') AND NOT public.the_server_asks() THEN', 'g');
    IF v_new <> f.def THEN EXECUTE v_new; END IF;
  END LOOP;

  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
             AND p.prosrc ~ '(auth\.uid\(\)\s*(<>|!=))|((<>|!=)\s*auth\.uid\(\))'
  LOOP
    RAISE EXCEPTION '% still lets a caller without a name through', f.sig;
  END LOOP;
END $$;

ALTER FUNCTION public.check_booking_conflict(text, uuid, timestamptz, timestamptz, uuid) SET search_path TO 'public';

-- ── 5. A new function starts closed ─────────────────────────────────────────
-- Postgres opens every new function to everyone, and the first migration here
-- opened them to anon and authenticated by name as well. So each function that
-- forgot its REVOKE was a hole. From here on a migration says who may call a
-- function (GRANT EXECUTE ... TO anon, authenticated), or only the server can.
--
-- For the role that runs migrations, which is the one running this. The grant
-- to PUBLIC can only be taken back for all schemas at once, so the others get
-- it back: they are not this app's to change.
DO $$
DECLARE s record;
BEGIN
  ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role;
  FOR s IN SELECT n.nspname FROM pg_namespace n
           WHERE n.nspname NOT IN ('public', 'information_schema') AND n.nspname !~ '^pg_'
             AND has_schema_privilege(current_user, n.oid, 'CREATE')
  LOOP
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I GRANT EXECUTE ON FUNCTIONS TO PUBLIC', s.nspname);
  END LOOP;
END $$;

-- The nightly check reads this. The third part is new: whether the next
-- function would start open again.
CREATE OR REPLACE FUNCTION public.open_with_full_rights() RETURNS TABLE(kind text, name text, who text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT 'function', p.proname::text, CASE WHEN has_function_privilege('anon', p.oid, 'EXECUTE') THEN 'anon' ELSE 'authenticated' END
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef AND p.prorettype <> 'trigger'::regtype
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
    AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
  UNION ALL
  SELECT 'view write', c.relname::text, r.who FROM pg_class c CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(who)
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'v'
    AND (has_table_privilege(r.who, c.oid, 'INSERT') OR has_table_privilege(r.who, c.oid, 'UPDATE') OR has_table_privilege(r.who, c.oid, 'DELETE'))
  UNION ALL
  SELECT DISTINCT 'default', 'every new function', CASE WHEN a.grantee = 0 THEN 'everyone' ELSE a.grantee::regrole::text END
  FROM pg_proc me
  CROSS JOIN LATERAL (
    SELECT COALESCE((SELECT d.defaclacl FROM pg_default_acl d
      WHERE d.defaclrole = me.proowner AND d.defaclnamespace = 0 AND d.defaclobjtype = 'f'), acldefault('f', me.proowner)) AS acl
    UNION ALL
    SELECT d.defaclacl FROM pg_default_acl d
      WHERE d.defaclrole = me.proowner AND d.defaclnamespace = 'public'::regnamespace AND d.defaclobjtype = 'f') AS defaults
  CROSS JOIN LATERAL aclexplode(defaults.acl) AS a
  WHERE me.oid = 'public.open_with_full_rights()'::regprocedure
    AND (a.grantee = 0 OR a.grantee IN (SELECT r.oid FROM pg_roles r WHERE r.rolname IN ('anon', 'authenticated')))
$$;
REVOKE ALL ON FUNCTION public.open_with_full_rights() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.open_with_full_rights() TO service_role;
