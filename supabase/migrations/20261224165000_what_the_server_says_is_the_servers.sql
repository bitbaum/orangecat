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

-- ── 6. What the server counts ───────────────────────────────────────────────
-- The row is yours, and what it raised, what it holds and who came is not
-- yours to say. A trigger and not column grants: with those, every column
-- added later would be closed until somebody remembered it.
--
-- Each argument is a column. `column@address`: the number was read from the
-- chain at that address, so a new address starts from nothing, and the owner
-- may always forget the old reading. It binds a person's own client only.
CREATE OR REPLACE FUNCTION public.the_server_counts() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  n jsonb := to_jsonb(NEW);
  o jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END;
  v_forget jsonb := '{}';
  v_empty boolean;
  k text;
  v_address text;
  i integer;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  FOR i IN 0 .. TG_NARGS - 1 LOOP
    k := split_part(TG_ARGV[i], '@', 1);
    v_address := NULLIF(split_part(TG_ARGV[i], '@', 2), '');
    v_empty := COALESCE(n->k, 'null') IN ('null', '0', 'false', '{}', '[]');
    IF o IS NOT NULL AND v_address IS NOT NULL AND n->v_address IS DISTINCT FROM o->v_address THEN
      v_forget := v_forget || jsonb_build_object(k, CASE WHEN jsonb_typeof(o->k) = 'number' THEN 0 END);
    ELSIF o IS NOT NULL AND n->k IS NOT DISTINCT FROM o->k THEN
      NULL;
    ELSIF v_empty AND (o IS NULL OR v_address IS NOT NULL OR n->k = 'false') THEN
      NULL;
    ELSE
      RAISE EXCEPTION '% is written by the server', k USING ERRCODE = '42501';
    END IF;
  END LOOP;
  IF v_forget <> '{}' THEN NEW := jsonb_populate_record(NEW, v_forget); END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.the_server_counts() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('projects', ARRAY['raised_amount', 'contributor_count', 'bitcoin_balance_btc@bitcoin_address', 'bitcoin_balance_updated_at@bitcoin_address']),
    ('user_causes', ARRAY['total_raised', 'total_distributed']),
    ('investments', ARRAY['total_raised']),
    ('research_entities', ARRAY['funding_raised_btc', 'is_featured']),
    ('research_progress_updates', ARRAY['votes_up', 'votes_down']),
    ('wallets', ARRAY['balance_btc@address_or_xpub', 'balance_updated_at@address_or_xpub']),
    ('group_wallets', ARRAY['current_balance_btc@bitcoin_address', 'balance_updated_at@bitcoin_address']),
    ('wishlist_items', ARRAY['funded_amount_btc', 'is_fully_funded']),
    ('wishlist_fulfillment_proofs', ARRAY['is_verified']),
    ('ai_assistants', ARRAY['total_conversations', 'total_revenue', 'total_withdrawn_btc', 'average_rating', 'is_featured']),
    ('events', ARRAY['current_attendees']),
    ('circles', ARRAY['member_count']),
    ('availability_slots', ARRAY['current_bookings']),
    ('profiles', ARRAY['verification_data']),
    ('transactions', ARRAY['confirmed_at', 'settled_at'])) AS t(tab, cols)
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS the_server_counts ON public.%I', r.tab);
    EXECUTE format('CREATE TRIGGER the_server_counts BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.the_server_counts(%s)',
      r.tab, (SELECT string_agg(quote_literal(c), ', ') FROM unnest(r.cols) AS c));
  END LOOP;
END $$;

-- An ask for money starts open, and is marked paid by the payment itself
-- (src/domain/payments/paymentRequestService.ts). The two people in it may
-- only say no to it: neither changes what was asked, or of whom.
DROP POLICY IF EXISTS payment_requests_insert_own ON public.payment_requests;
CREATE POLICY payment_requests_insert_own ON public.payment_requests FOR INSERT TO authenticated WITH CHECK (
  requester_id = (SELECT auth.uid()) AND status = 'pending' AND paid_intent_id IS NULL AND paid_at IS NULL);
REVOKE UPDATE ON public.payment_requests FROM PUBLIC, anon, authenticated;
GRANT UPDATE (status, updated_at) ON public.payment_requests TO authenticated;

-- Tickets are written by the ticket functions and by the payment. An organizer
-- could write a row that says somebody paid. They still read the list, through
-- can_check_in_at.
DROP POLICY IF EXISTS event_attendees_organizer_write ON public.event_attendees;
REVOKE INSERT, UPDATE, DELETE ON public.event_attendees FROM PUBLIC, anon, authenticated;

-- ── 7. Both ends of a link ──────────────────────────────────────────────────
-- A contract is proposed by one of its two sides, for itself, and to somebody
-- else. The rule asked only who typed it, so anyone could write one between
-- two strangers, already in front of both.
DROP POLICY IF EXISTS "Users can create contracts" ON public.contracts;
CREATE POLICY "Users can create contracts" ON public.contracts FOR INSERT TO authenticated WITH CHECK (
  created_by = (SELECT auth.uid()) AND status IN ('draft', 'proposed')
  AND activated_at IS NULL AND completed_at IS NULL AND terminated_at IS NULL
  AND party_b_actor_id IS DISTINCT FROM party_a_actor_id
  AND party_a_actor_id IN (SELECT a.id FROM public.actors a WHERE a.user_id = (SELECT auth.uid())
    OR (a.actor_type = 'group' AND public.get_user_group_role(a.group_id, (SELECT auth.uid())) IN ('founder', 'admin')))
  AND (proposal_id IS NULL OR EXISTS (SELECT 1 FROM public.group_proposals p
    WHERE p.id = contracts.proposal_id AND public.is_group_member(p.group_id, (SELECT auth.uid())))));
DROP POLICY IF EXISTS "Users can update their contracts" ON public.contracts;
CREATE POLICY "Users can update their contracts" ON public.contracts FOR UPDATE TO authenticated
  USING (created_by = (SELECT auth.uid()) AND status = 'draft')
  WITH CHECK (created_by = (SELECT auth.uid()) AND status = 'draft'
    AND activated_at IS NULL AND completed_at IS NULL AND terminated_at IS NULL
    AND party_b_actor_id IS DISTINCT FROM party_a_actor_id
    AND party_a_actor_id IN (SELECT a.id FROM public.actors a WHERE a.user_id = (SELECT auth.uid())
      OR (a.actor_type = 'group' AND public.get_user_group_role(a.group_id, (SELECT auth.uid())) IN ('founder', 'admin')))
    AND (proposal_id IS NULL OR EXISTS (SELECT 1 FROM public.group_proposals p
      WHERE p.id = contracts.proposal_id AND public.is_group_member(p.group_id, (SELECT auth.uid())))));

-- A proposal carries the name of the member who made it, and starts as a draft.
DROP POLICY IF EXISTS "Members can create proposals" ON public.group_proposals;
CREATE POLICY "Members can create proposals" ON public.group_proposals FOR INSERT TO authenticated WITH CHECK (
  proposer_id = (SELECT auth.uid()) AND public.is_group_member(group_id, (SELECT auth.uid()))
  AND status = 'draft' AND executed_at IS NULL AND execution_result IS NULL);

-- The proposer opens the vote and may call it off. What it says stays what
-- people voted on, and whether it passed is the server's count
-- (src/services/groups/mutations/votes.ts).
CREATE OR REPLACE FUNCTION public.a_vote_keeps_its_question() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  n jsonb := to_jsonb(NEW);
  o jsonb := to_jsonb(OLD);
  k text;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  FOREACH k IN ARRAY ARRAY['id', 'group_id', 'proposer_id', 'executed_at', 'execution_result'] LOOP
    IF n->k IS DISTINCT FROM o->k THEN RAISE EXCEPTION 'a proposal keeps its %', k USING ERRCODE = '42501'; END IF;
  END LOOP;
  IF OLD.status <> 'draft' AND n - ARRAY['status', 'updated_at'] IS DISTINCT FROM o - ARRAY['status', 'updated_at'] THEN
    RAISE EXCEPTION 'a proposal cannot change once the vote is open' USING ERRCODE = '42501';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
    (OLD.status = 'draft' AND NEW.status IN ('active', 'cancelled')) OR (OLD.status = 'active' AND NEW.status = 'cancelled')) THEN
    RAISE EXCEPTION 'the votes decide this' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.a_vote_keeps_its_question() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS a_vote_keeps_its_question ON public.group_proposals;
CREATE TRIGGER a_vote_keeps_its_question BEFORE UPDATE ON public.group_proposals
  FOR EACH ROW EXECUTE FUNCTION public.a_vote_keeps_its_question();

-- News and pictures of a project are as visible as the project: its own read
-- rule decides. Both were readable for drafts.
DROP POLICY IF EXISTS "project updates public read" ON public.project_updates;
CREATE POLICY "project updates public read" ON public.project_updates FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_updates.project_id));
DROP POLICY IF EXISTS media_select_public ON public.project_media;
CREATE POLICY media_select_public ON public.project_media FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_media.project_id));

-- event_roles needs no change: its rules ask on both sides of a write whether
-- the event is the caller's to run.

-- A key acts as the person or group it names. The rule asked only whose key it
-- is, so a person could write themselves a key that acts as somebody else.
-- Keys are made, listed and ended by the server
-- (src/services/auth/integrationKeys.ts), which asks who may act as whom.
DROP POLICY IF EXISTS "Users create own integration keys" ON public.integration_keys;
DROP POLICY IF EXISTS "Users revoke own integration keys" ON public.integration_keys;
REVOKE INSERT, UPDATE, DELETE ON public.integration_keys FROM PUBLIC, anon, authenticated;

-- Whose a thing is. These rows name two people: the account that typed them
-- (user_id, owner_id) and whose they are (actor_id), and the rules asked only
-- about the first. So anyone could publish a project that carries somebody
-- else's name, and whoever set a page up for another person could take it back
-- after it was claimed. The people who may act for a name are the ones in
-- src/services/actors/resolveCreationActor.ts: yourself, a group you run, and
-- a page you set up that is still waiting for its owner.
--
-- It runs with its owner's rights, because a private group's name and the
-- claims cannot be read by everyone.
CREATE OR REPLACE FUNCTION public.a_name_is_yours_to_use() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  n jsonb := to_jsonb(NEW);
  o jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END;
  me uuid := auth.uid();
  v_actor uuid;
  v_group uuid := (n->>'group_id')::uuid;
BEGIN
  IF public.the_server_asks() THEN RETURN NEW; END IF;
  -- Both names when it changes hands. An empty one says nothing about anybody,
  -- and is what remains when a group is deleted.
  IF n->>'actor_id' IS NOT NULL AND n->'actor_id' IS DISTINCT FROM o->'actor_id' THEN
    FOREACH v_actor IN ARRAY ARRAY[(n->>'actor_id')::uuid, (o->>'actor_id')::uuid] LOOP
      IF v_actor IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.actors a WHERE a.id = v_actor AND (
          (a.actor_type = 'user' AND a.user_id = me)
          OR (a.actor_type = 'group' AND public.get_user_group_role(a.group_id, me) IN ('founder', 'admin'))
          OR (a.actor_type = 'unclaimed' AND EXISTS (SELECT 1 FROM public.profile_claims c
            WHERE c.actor_id = a.id AND c.created_by = me AND c.status = 'pending')))) THEN
        RAISE EXCEPTION 'this name is not yours to use' USING ERRCODE = '42501';
      END IF;
    END LOOP;
  END IF;
  IF v_group IS NOT NULL AND n->'group_id' IS DISTINCT FROM o->'group_id'
     AND public.get_user_group_role(v_group, me) IS DISTINCT FROM 'founder'
     AND public.get_user_group_role(v_group, me) IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'this group is not yours to use' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.a_name_is_yours_to_use() FROM PUBLIC, anon, authenticated;

-- The tables whose rules ask about user_id or owner_id. The others already ask
-- about actor_id itself.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['projects', 'user_products', 'user_services', 'events', 'loans',
    'ai_assistants', 'research_entities', 'assets'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS a_name_is_yours_to_use ON public.%I', t);
    EXECUTE format('CREATE TRIGGER a_name_is_yours_to_use BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.a_name_is_yours_to_use()', t);
  END LOOP;
END $$;

-- Who started a conversation, and what it is called, is written by the server
-- (src/features/messaging/server). Any member could rewrite both.
DROP POLICY IF EXISTS "Conversation participants can update conversations" ON public.conversations;
REVOKE UPDATE ON public.conversations FROM PUBLIC, anon, authenticated;

-- Who liked a post is as visible as the post: its own read rule decides.
DROP POLICY IF EXISTS "Anyone can view likes" ON public.timeline_likes;
CREATE POLICY "Anyone can view likes" ON public.timeline_likes FOR SELECT USING (
  user_id = (SELECT auth.uid()) OR EXISTS (SELECT 1 FROM public.timeline_events e WHERE e.id = timeline_likes.event_id));
DROP POLICY IF EXISTS "Anyone can view dislikes" ON public.timeline_dislikes;
CREATE POLICY "Anyone can view dislikes" ON public.timeline_dislikes FOR SELECT USING (
  user_id = (SELECT auth.uid()) OR EXISTS (SELECT 1 FROM public.timeline_events e WHERE e.id = timeline_dislikes.event_id));
DROP POLICY IF EXISTS "Timeline interactions are viewable by everyone" ON public.timeline_interactions;
CREATE POLICY "Timeline interactions are viewable by everyone" ON public.timeline_interactions FOR SELECT USING (
  user_id = (SELECT auth.uid()) OR EXISTS (SELECT 1 FROM public.timeline_events e WHERE e.id = timeline_interactions.event_id));

-- When somebody was last here was open to every visitor. No page shows it.
DROP POLICY IF EXISTS "Presence is public" ON public.user_presence;
DROP POLICY IF EXISTS "Presence is your own" ON public.user_presence;
CREATE POLICY "Presence is your own" ON public.user_presence FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- ── 8. Files ────────────────────────────────────────────────────────────────
-- Photos sent to the assistant and files on a to-do live in `documents`, and
-- the code hands them out by links that end after ten minutes. No migration
-- ever said the bucket is private; in a public one each file has a lasting
-- address with no question asked.
-- Files in private messages (message-attachments) are handed out the same way.
UPDATE storage.buckets SET public = false WHERE id IN ('documents', 'message-attachments') AND public IS DISTINCT FROM false;

-- Rules from scripts that were once run by hand. Pictures are read by their
-- address, which asks no rule; what these add is a list of everybody's files,
-- and room for any signed-in person to write in the folder of proofs.
-- "Own profile images" and "Wishlist owner proofs" (20261104120000) stand,
-- and the last gets its missing read: a file is found before it is deleted, so
-- without the public rule nobody could take back their own proof.
DROP POLICY IF EXISTS "Public profiles bucket is publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Public avatars bucket is publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "proofs_public_read" ON storage.objects;
DROP POLICY IF EXISTS "proofs_authenticated_insert" ON storage.objects;
DROP POLICY IF EXISTS "proofs_authenticated_delete" ON storage.objects;
DROP POLICY IF EXISTS "Wishlist owner proofs: select" ON storage.objects;
CREATE POLICY "Wishlist owner proofs: select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'proofs' AND owner_id = (SELECT auth.uid())::text);

-- ── The gate ────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.open_with_full_rights() WHERE kind = 'default') THEN
    RAISE EXCEPTION 'a new function would still start open';
  END IF;
  IF has_function_privilege('anon', 'public.claim_guest_ticket(uuid, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'guest tickets can still be taken past the count';
  END IF;
END $$;
