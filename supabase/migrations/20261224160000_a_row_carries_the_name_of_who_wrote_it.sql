-- Every write from a browser is checked against the person who makes it.
--
-- In this database a new function, table or view is open to visitors unless a
-- migration says otherwise, and many never did. Three patterns came of that:
-- functions that run with their owner's rights and believe the person's id
-- they are handed; views that run with their owner's rights and take writes;
-- and row rules that ask only one of the two questions a link between two
-- things needs ("is this end mine?").
--
-- Safe to run twice.

-- ── 1. A view is for reading ────────────────────────────────────────────────
DO $$
DECLARE v record;
BEGIN
  FOR v IN SELECT c.relname FROM pg_class c
           WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v', 'm')
  LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.%I FROM PUBLIC, anon, authenticated', v.relname);
  END LOOP;
END $$;
REVOKE ALL ON public.own_profile FROM PUBLIC, anon;
REVOKE ALL ON public.ai_cost_analytics FROM PUBLIC, anon, authenticated;

-- ── 2. Functions only the server calls, or nobody does ──────────────────────
-- By name, every signature: a second overload would otherwise stay open.
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY (ARRAY[
    'cat_credit_append', 'transfer_between_wallets',
    'send_message', 'create_direct_conversation', 'create_group_conversation', 'mark_conversation_read',
    'get_user_conversations', 'get_unread_counts', 'get_total_unread_count',
    'get_or_create_user_ai_preferences', 'share_timeline_event', 'create_loan_offer',
    'decrement_inventory', 'update_key_usage', 'search_projects_fts',
    'get_user_pending_invitations', 'check_cat_permission', 'get_cat_action_daily_usage', 'has_user_shared_event',
    'complete_ai_withdrawal', 'cancel_ai_withdrawal', 'fail_ai_withdrawal', 'request_ai_withdrawal', 'increment_ai_revenue',
    'create_task_notification', 'create_task_broadcast_notification', 'get_user_loans', 'get_enriched_timeline_feed',
    'primary_user_actor', 'can_list_events_at',
    'cleanup_expired_invitations', 'search_profiles_fts', 'search_profiles_nearby', 'search_projects_nearby',
    'has_user_liked_event', 'has_user_disliked_event'])
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
  END LOOP;

  -- Called by signed-in people. Their check compares the caller with the id it
  -- was handed, and for a visitor that comparison is NULL, which let them pass.
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY (ARRAY[
    'add_timeline_comment', 'update_timeline_comment', 'delete_timeline_comment',
    'like_timeline_event', 'unlike_timeline_event', 'dislike_timeline_event', 'undislike_timeline_event',
    'create_quote_reply', 'check_booking_conflict', 'increment_platform_usage', 'check_platform_limit'])
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f.sig);
  END LOOP;
END $$;

-- The free daily allowance: a person reads and uses up their own, never less than nothing.
CREATE OR REPLACE FUNCTION public.increment_platform_usage(p_user_id uuid, p_request_count integer DEFAULT 1, p_token_count bigint DEFAULT 0) RETURNS TABLE(daily_requests integer, daily_tokens bigint, limit_reached boolean)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_daily_limit      INTEGER := 10;
  v_current_requests INTEGER := 0;
  v_current_tokens   BIGINT  := 0;
  v_expires_at       TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'not your allowance' USING ERRCODE = '42501';
  END IF;
  IF p_request_count < 0 OR p_token_count < 0 THEN
    RAISE EXCEPTION 'a count cannot be negative' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(up.daily_limit, 10), up.expires_at
  INTO v_daily_limit, v_expires_at
  FROM public.user_plans up
  WHERE up.user_id = p_user_id;

  v_daily_limit := COALESCE(v_daily_limit, 10);

  IF v_expires_at IS NOT NULL AND v_expires_at < NOW() THEN
    v_daily_limit := 10;
  END IF;

  INSERT INTO public.platform_api_usage (user_id, usage_date, request_count, token_count)
  VALUES (p_user_id, CURRENT_DATE, p_request_count, p_token_count)
  ON CONFLICT (user_id, usage_date)
  DO UPDATE SET
    request_count = public.platform_api_usage.request_count + p_request_count,
    token_count   = public.platform_api_usage.token_count   + p_token_count,
    updated_at    = NOW();

  SELECT request_count, token_count
  INTO v_current_requests, v_current_tokens
  FROM public.platform_api_usage
  WHERE user_id = p_user_id AND usage_date = CURRENT_DATE;

  v_current_requests := COALESCE(v_current_requests, 0);
  v_current_tokens   := COALESCE(v_current_tokens, 0);

  RETURN QUERY SELECT v_current_requests, v_current_tokens, v_current_requests >= v_daily_limit;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_platform_limit(p_user_id uuid) RETURNS TABLE(daily_requests integer, daily_limit integer, requests_remaining integer, can_use_platform boolean)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_daily_limit      INTEGER := 10;
  v_current_requests INTEGER := 0;
  v_expires_at       TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'not your allowance' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(up.daily_limit, 10), up.expires_at
  INTO v_daily_limit, v_expires_at
  FROM public.user_plans up
  WHERE up.user_id = p_user_id;

  v_daily_limit := COALESCE(v_daily_limit, 10);

  IF v_expires_at IS NOT NULL AND v_expires_at < NOW() THEN
    v_daily_limit := 10;
  END IF;

  SELECT request_count INTO v_current_requests
  FROM public.platform_api_usage
  WHERE user_id = p_user_id AND usage_date = CURRENT_DATE;

  v_current_requests := COALESCE(v_current_requests, 0);

  RETURN QUERY SELECT
    v_current_requests,
    v_daily_limit,
    GREATEST(0, v_daily_limit - v_current_requests),
    v_current_requests < v_daily_limit;
END;
$$;

-- ── 3. Which wallet is paid for a thing ─────────────────────────────────────
-- Linking a wallet decides where the money goes, so both ends are asked: the
-- wallet is yours, AND you run the thing. The table comes from the type and
-- nothing else: looked up by id alone, a row of one's own with the same id in
-- another table would answer for somebody else's.
CREATE OR REPLACE FUNCTION public.person_runs_entity(p_user_id uuid, p_type text, p_entity_id uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_table text := CASE p_type
    WHEN 'project' THEN 'projects' WHEN 'product' THEN 'user_products' WHEN 'service' THEN 'user_services'
    WHEN 'cause' THEN 'user_causes' WHEN 'ai_assistant' THEN 'ai_assistants' WHEN 'circle' THEN 'circles'
    WHEN 'asset' THEN 'assets' WHEN 'loan' THEN 'loans' WHEN 'investment' THEN 'investments'
    WHEN 'event' THEN 'events' WHEN 'research' THEN 'research_entities' WHEN 'wishlist' THEN 'wishlists'
    WHEN 'document' THEN 'user_documents' END;
  v_row jsonb;
  v_actor public.actors%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_entity_id IS NULL THEN RETURN false; END IF;
  IF p_type = 'group' THEN
    RETURN EXISTS (SELECT 1 FROM public.group_members m
      WHERE m.group_id = p_entity_id AND m.user_id = p_user_id AND m.role IN ('founder', 'admin'));
  END IF;
  IF v_table IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE t.id = $1', v_table) INTO v_row USING p_entity_id;
  IF v_row IS NULL THEN RETURN false; END IF;
  IF v_row->>'actor_id' IS NOT NULL THEN
    SELECT * INTO v_actor FROM public.actors a WHERE a.id = (v_row->>'actor_id')::uuid;
    IF v_actor.actor_type = 'user' THEN RETURN v_actor.user_id = p_user_id; END IF;
    IF v_actor.actor_type = 'group' THEN
      RETURN EXISTS (SELECT 1 FROM public.group_members m
        WHERE m.group_id = v_actor.group_id AND m.user_id = p_user_id AND m.role IN ('founder', 'admin'));
    END IF;
    -- An unclaimed page cannot be paid (20260907140000).
    RETURN false;
  END IF;
  -- Rows from before things had an actor.
  RETURN COALESCE((v_row->>'user_id')::uuid = p_user_id, false);
END;
$$;
REVOKE ALL ON FUNCTION public.person_runs_entity(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.person_runs_entity(uuid, text, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.i_run_entity(p_type text, p_entity_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ SELECT public.person_runs_entity(auth.uid(), p_type, p_entity_id) $$;
REVOKE ALL ON FUNCTION public.i_run_entity(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.i_run_entity(text, uuid) TO authenticated, service_role;

-- Asked again when somebody pays: a link made before this rule, or by an admin
-- who has since left, sends no money. A visitor pays too, so all may ask; the
-- answer is yes or no.
CREATE OR REPLACE FUNCTION public.wallet_may_be_paid_for(p_wallet_id uuid, p_type text, p_entity_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ SELECT COALESCE((SELECT public.person_runs_entity(w.profile_id, p_type, p_entity_id) FROM public.wallets w WHERE w.id = p_wallet_id), false) $$;
REVOKE ALL ON FUNCTION public.wallet_may_be_paid_for(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.wallet_may_be_paid_for(uuid, text, uuid) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Wallet owners can create links" ON public.entity_wallets;
CREATE POLICY "Wallet owners can create links" ON public.entity_wallets FOR INSERT TO authenticated WITH CHECK (
  wallet_id IN (SELECT w.id FROM public.wallets w WHERE w.profile_id = (SELECT auth.uid()))
  AND public.i_run_entity(entity_type, entity_id));
DROP POLICY IF EXISTS "Wallet owners can update links" ON public.entity_wallets;
CREATE POLICY "Wallet owners can update links" ON public.entity_wallets FOR UPDATE TO authenticated
  USING (wallet_id IN (SELECT w.id FROM public.wallets w WHERE w.profile_id = (SELECT auth.uid())))
  WITH CHECK (wallet_id IN (SELECT w.id FROM public.wallets w WHERE w.profile_id = (SELECT auth.uid()))
    AND public.i_run_entity(entity_type, entity_id));

-- ── 4. Conversations and groups ─────────────────────────────────────────────
-- The server seats people. A seat taken by oneself opened any conversation.
DROP POLICY IF EXISTS conv_participants_insert_own ON public.conversation_participants;
DROP POLICY IF EXISTS conv_participants_update_own ON public.conversation_participants;
REVOKE INSERT, UPDATE ON public.conversation_participants FROM PUBLIC, anon, authenticated;

-- Answering goes through accept_group_invitation / decline: with this rule an
-- invitation could be pointed at another group before it was accepted.
DROP POLICY IF EXISTS "Users can respond to their invitations" ON public.group_invitations;

DROP POLICY IF EXISTS "Authenticated users can create groups" ON public.groups;
CREATE POLICY "Authenticated users can create groups" ON public.groups FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()));

-- A founder comes from the trigger on a new group or from transfer_group_founder,
-- never from a row written by hand. That includes who created the group: after
-- handing it over they could seat themselves again.
DROP POLICY IF EXISTS group_members_insert_auth ON public.group_members;
CREATE POLICY group_members_insert_auth ON public.group_members FOR INSERT TO authenticated WITH CHECK (
  role <> 'founder' AND public.get_user_group_role(group_id, (SELECT auth.uid())) IN ('founder', 'admin'));
DROP POLICY IF EXISTS group_members_update_auth ON public.group_members;
CREATE POLICY group_members_update_auth ON public.group_members FOR UPDATE TO authenticated
  USING (role <> 'founder' AND public.get_user_group_role(group_id, (SELECT auth.uid())) IN ('founder', 'admin'))
  WITH CHECK (role <> 'founder' AND public.get_user_group_role(group_id, (SELECT auth.uid())) IN ('founder', 'admin'));
DROP POLICY IF EXISTS group_members_delete_auth ON public.group_members;
CREATE POLICY group_members_delete_auth ON public.group_members FOR DELETE TO authenticated
  USING (role <> 'founder' AND (user_id = (SELECT auth.uid())
    OR public.get_user_group_role(group_id, (SELECT auth.uid())) IN ('founder', 'admin')));

DROP POLICY IF EXISTS "Members can vote" ON public.group_votes;
CREATE POLICY "Members can vote" ON public.group_votes FOR INSERT TO authenticated WITH CHECK (
  voter_id = (SELECT auth.uid()) AND voting_power = 1
  AND EXISTS (SELECT 1 FROM public.group_proposals p JOIN public.group_members m ON m.group_id = p.group_id
    WHERE p.id = group_votes.proposal_id AND m.user_id = (SELECT auth.uid())));

-- ── 5. Posts and comments ───────────────────────────────────────────────────
DROP POLICY IF EXISTS "Users can create timeline events" ON public.timeline_events;
CREATE POLICY "Users can create timeline events" ON public.timeline_events FOR INSERT TO authenticated
  WITH CHECK (actor_id = (SELECT auth.uid()));
-- A comment is as visible as the post it stands under: the post's own rule decides.
DROP POLICY IF EXISTS "Timeline comments viewable if not deleted or own" ON public.timeline_comments;
CREATE POLICY "Timeline comments viewable if not deleted or own" ON public.timeline_comments FOR SELECT USING (
  user_id = (SELECT auth.uid())
  OR (is_deleted = false AND EXISTS (SELECT 1 FROM public.timeline_events e WHERE e.id = timeline_comments.event_id)));

-- ── 6. To-dos asked of someone ──────────────────────────────────────────────
-- An answer changes the answer, never which to-do was asked about.
REVOKE UPDATE ON public.task_requests FROM PUBLIC, anon, authenticated;
GRANT UPDATE (status, response_message, responded_by, completion_id) ON public.task_requests TO authenticated;

-- ── 7. Money on record ──────────────────────────────────────────────────────
-- Who paid is for the payer and the owner; for everyone only when the owner
-- opened that wallet ("Public view supporters when entity is public").
DROP POLICY IF EXISTS "Contributions viewable by contributors, owners, or if public" ON public.contributions;
CREATE POLICY "Contributions viewable by contributors, owners, or if public" ON public.contributions FOR SELECT USING (
  contributor_id = (SELECT auth.uid())
  OR EXISTS (SELECT 1 FROM public.actors a WHERE a.user_id = (SELECT auth.uid()) AND (
    (contributions.entity_type = 'project' AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = contributions.entity_id AND p.actor_id = a.id))
    OR (contributions.entity_type = 'cause' AND EXISTS (SELECT 1 FROM public.user_causes c WHERE c.id = contributions.entity_id AND c.actor_id = a.id))
    OR (contributions.entity_type = 'research' AND EXISTS (SELECT 1 FROM public.research_entities r WHERE r.id = contributions.entity_id AND r.user_id = (SELECT auth.uid()))))));

-- Nothing in the app writes these from a browser.
DROP POLICY IF EXISTS wishlist_contributions_insert ON public.wishlist_contributions;
DROP POLICY IF EXISTS "research_contrib insert" ON public.research_contributions;
DROP POLICY IF EXISTS "research_contrib own update" ON public.research_contributions;
DROP POLICY IF EXISTS "research_votes auth insert" ON public.research_votes;
DROP POLICY IF EXISTS "research_votes own update" ON public.research_votes;
DROP POLICY IF EXISTS "Users can request withdrawals" ON public.ai_creator_withdrawals;
-- The audit trail is written by the server (src/lib/api/auditLog.ts).
DROP POLICY IF EXISTS "append own audit rows" ON public.audit_logs;
REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM PUBLIC, anon, authenticated;

-- A trigger, because a row rule cannot compare a row with what it was. It binds
-- a person's own client only: the server and the functions above do not pass
-- through these roles.
CREATE OR REPLACE FUNCTION public.a_person_cannot_vouch_for_themselves() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  n jsonb := to_jsonb(NEW);
  o jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END;
  me uuid := auth.uid();
  k text;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  CASE TG_TABLE_NAME
  WHEN 'profiles' THEN
    IF COALESCE(n->>'verification_status', 'unverified') <> COALESCE(o->>'verification_status', 'unverified') THEN
      RAISE EXCEPTION 'verification is given, not taken' USING ERRCODE = '42501';
    END IF;
  WHEN 'assets' THEN
    IF n->>'verification_status' = 'third_party_verified' AND o->>'verification_status' IS DISTINCT FROM 'third_party_verified' THEN
      RAISE EXCEPTION 'verification is given, not taken' USING ERRCODE = '42501';
    END IF;
  WHEN 'transactions' THEN
    IF n->>'status' <> COALESCE(o->>'status', 'pending') THEN
      RAISE EXCEPTION 'a transaction is confirmed by the server' USING ERRCODE = '42501';
    END IF;
  WHEN 'loan_offers' THEN
    IF o IS NULL THEN
      IF n->>'status' <> 'pending' OR n->>'accepted_at' IS NOT NULL THEN
        RAISE EXCEPTION 'an offer starts as pending' USING ERRCODE = '42501';
      END IF;
    ELSE
      FOREACH k IN ARRAY ARRAY['id', 'loan_id', 'offerer_id'] LOOP
        IF n->k IS DISTINCT FROM o->k THEN RAISE EXCEPTION 'an offer keeps its %', k USING ERRCODE = '42501'; END IF;
      END LOOP;
      IF (n->>'offerer_id')::uuid = me THEN
        IF o->>'status' <> 'pending' AND n - 'updated_at' IS DISTINCT FROM o - 'updated_at' THEN
          RAISE EXCEPTION 'an answered offer cannot be changed' USING ERRCODE = '42501';
        END IF;
        IF n->>'status' IN ('accepted', 'rejected') OR n->'accepted_at' IS DISTINCT FROM o->'accepted_at' THEN
          RAISE EXCEPTION 'the lender''s offer is answered by the borrower' USING ERRCODE = '42501';
        END IF;
      ELSIF n - ARRAY['status', 'accepted_at', 'rejected_at', 'updated_at'] IS DISTINCT FROM o - ARRAY['status', 'accepted_at', 'rejected_at', 'updated_at'] THEN
        RAISE EXCEPTION 'answering an offer does not change it' USING ERRCODE = '42501';
      END IF;
    END IF;
  WHEN 'loan_payments' THEN
    IF o IS NULL THEN
      IF (n->>'payer_id')::uuid IS DISTINCT FROM me OR n->>'status' <> 'pending' THEN
        RAISE EXCEPTION 'a payment is recorded by who pays, as pending' USING ERRCODE = '42501';
      END IF;
    ELSE
      FOREACH k IN ARRAY ARRAY['id', 'loan_id', 'offer_id', 'payer_id', 'recipient_id', 'amount', 'currency'] LOOP
        IF n->k IS DISTINCT FROM o->k THEN RAISE EXCEPTION 'a payment keeps its %', k USING ERRCODE = '42501'; END IF;
      END LOOP;
    END IF;
  ELSE NULL;
  END CASE;
  RETURN NEW;
END;
$$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiles', 'assets', 'transactions', 'loan_offers', 'loan_payments'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS a_person_cannot_vouch ON public.%I', t);
    EXECUTE format('CREATE TRIGGER a_person_cannot_vouch BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.a_person_cannot_vouch_for_themselves()', t);
  END LOOP;
END $$;

-- ── 8. The gate ─────────────────────────────────────────────────────────────
-- What a visitor or a signed-in person can reach that runs with full rights.
-- Read every night by scripts/check-data-invariants.mjs against its own list,
-- so the next function that forgets its REVOKE is a red line and not a hole.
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
$$;
REVOKE ALL ON FUNCTION public.open_with_full_rights() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.open_with_full_rights() TO service_role;

DO $$
DECLARE n integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.open_with_full_rights() WHERE kind = 'view write') THEN
    RAISE EXCEPTION 'a view still takes writes from a browser';
  END IF;
  IF has_function_privilege('anon', 'public.cat_credit_append(uuid, text, numeric, text, jsonb, boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'the credit ledger is still open';
  END IF;
  SELECT count(*) INTO n FROM public.entity_wallets ew
  WHERE NOT public.wallet_may_be_paid_for(ew.wallet_id, ew.entity_type, ew.entity_id);
  RAISE WARNING 'wallet links that no longer receive: %', n;
END $$;
