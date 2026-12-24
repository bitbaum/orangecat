-- Private posts and "Only me" drafts left through the two feed functions.
--
-- get_user_timeline_feed and get_following_feed were SECURITY DEFINER, so they
-- read timeline_events as the table's owner and the read rule on the table
-- never ran. Their own WHERE clause named whose rows to take (the person's own,
-- the people they follow, and for the first one everything public) and said
-- nothing about the audience of a row. Both were also granted to anon, and
-- both take the person's id as an argument.
--
-- So two things were true at once:
--
--   1. In ordinary use, a follower's Following and All feeds were handed every
--      row of the people they follow: a post marked "Only me", and an article
--      saved as a draft, arrived with its title, summary, cover and full text.
--   2. Anyone, signed out, could ask either function for any account's id and
--      get that account's private rows back.
--
-- Verified in production 2026-12-24 with a throwaway account made for the
-- purpose: signed out, with nothing but the public key every browser is given,
-- both functions returned that account's "Only me" draft article. No other
-- account's rows were read to establish this.
--
-- THE FIX: the functions run as the READER. With SECURITY INVOKER the read rule
-- on timeline_events applies to every row they return, so there is ONE
-- definition of who may read a post, and a feed cannot hand out more than a
-- plain read of the table would. The WHERE clause keeps its job, which is to
-- say whose rows make up this feed. It is deliberately not given a second copy
-- of the audience rule to drift against the policy.
--
-- Both are closed to signed-out callers as well. Every caller in the app is a
-- signed-in page asking for its own feed; a signed-out caller would now get
-- public rows only, which is no leak, but a function nobody signed out needs is
-- one less thing to reason about.
--
-- THE READ RULE, one change: whoever wrote a row reads it, whatever its
-- audience. Until now the rule let an author read their own "Only me" rows and
-- forgot their own "Followers" rows, so publishing an article for followers
-- sent its author to a page that could not be found, hid it from their own
-- profile, and let an edit report success while changing nothing. The feed
-- functions hid that for the feeds by ignoring the rule; once they obey it the
-- rule has to be right. The clause that lets a person read the answers on
-- their own private post stays exactly as it was (see
-- 20260828200000_you_cannot_read_the_cats_answer_on_your_own_private_post.sql);
-- the nightly gate timeline_policy_allows_own_thread still looks for it.
--
-- Proven on a scratch Postgres 16 before it was merged (the two tables, the
-- baseline functions, grants and policies verbatim, then this file, then this
-- file again): before, anon and a follower both read the author's private row
-- through both functions; after, anon is refused, a follower reads the public
-- and the followers-only row and never the private one, a stranger reads the
-- public row only, whichever id they pass, and the author reads all three,
-- through the feeds and from the table.
--
-- Safe to run twice. Rollback is NOT a plain revert: the old definitions are
-- the leak. To undo the author's clause alone, recreate the policy from
-- 20260828200000.

-- ── The two feeds run as the reader ─────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_following_feed(
  p_user_id uuid,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
) RETURNS SETOF public.timeline_events
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path TO 'public'
    AS $$
begin
  return query
  select e.*
  from timeline_events e
  where (
    e.actor_id = p_user_id
    or e.actor_id in (
      select following_id from follows where follower_id = p_user_id
    )
  )
  and (e.deleted_at is null or e.is_deleted = false)
  and e.parent_event_id is null
  order by e.created_at desc
  limit p_limit offset p_offset;
end;
$$;

CREATE OR REPLACE FUNCTION public.get_user_timeline_feed(
  p_user_id uuid,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
) RETURNS SETOF public.timeline_events
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  SELECT e.*
  FROM timeline_events e
  WHERE (
    -- Own posts
    e.actor_id = p_user_id
    OR
    -- Posts from people user follows
    e.actor_id IN (
      SELECT following_id FROM follows WHERE follower_id = p_user_id
    )
    OR
    -- Public posts
    e.visibility = 'public'
  )
  AND (e.deleted_at IS NULL OR e.is_deleted = false)
  AND e.parent_event_id IS NULL  -- Only top-level posts
  ORDER BY e.created_at DESC
  LIMIT p_limit OFFSET p_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.get_following_feed(uuid, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_following_feed(uuid, integer, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_following_feed(uuid, integer, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_user_timeline_feed(uuid, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_user_timeline_feed(uuid, integer, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_user_timeline_feed(uuid, integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.get_following_feed(uuid, integer, integer) IS
  'The home feed: a person''s own posts and those of the people they follow. Runs as the reader, so the read rule on timeline_events decides which of those rows come back. Never SECURITY DEFINER: that is what once handed private posts to followers and to anyone who asked.';

COMMENT ON FUNCTION public.get_user_timeline_feed(uuid, integer, integer) IS
  'The journey feed: a person''s own posts, those of the people they follow, and public posts. Runs as the reader, so the read rule on timeline_events decides which of those rows come back. Never SECURITY DEFINER: that is what once handed private posts to followers and to anyone who asked.';

-- ── The read rule: an author reads what they wrote ──────────────────────────

DROP POLICY IF EXISTS "Timeline events viewable by visibility rules" ON public.timeline_events;

CREATE POLICY "Timeline events viewable by visibility rules"
  ON public.timeline_events
  FOR SELECT
  USING (
    (NOT is_deleted)
    AND (
      -- Whoever wrote it reads it, whatever its audience. This used to be true
      -- for "Only me" rows only, which locked an author out of their own
      -- followers-only article.
      actor_id = (SELECT auth.uid())
      OR visibility = 'public'
      OR (
        visibility = 'followers'
        AND EXISTS (
          SELECT 1 FROM follows
          WHERE follows.follower_id = (SELECT auth.uid())
            AND follows.following_id = timeline_events.actor_id
        )
      )
      -- A reply on your own private post. Without this the Cat's answer to
      -- your question is readable only by the Cat.
      OR (
        visibility = 'private'
        AND parent_event_id IS NOT NULL
        AND public.owns_private_parent_event(parent_event_id)
      )
    )
  );

-- ── A gate, for this migration and for the nightly run ──────────────────────
--
-- The failure is silent in the worst way: nothing errors, the feeds look
-- right, and private rows travel with them. Whoever rewrites these functions
-- next gets no warning if SECURITY DEFINER comes back, so the check is on the
-- functions themselves. A boolean, not the definitions: how the timeline is
-- guarded is not something to hand out over the API.
CREATE OR REPLACE FUNCTION public.feed_functions_run_as_the_reader()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path TO 'public'
AS $$
  SELECT count(*) = 2
     AND coalesce(bool_and(NOT p.prosecdef), false)
     AND coalesce(bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE')), false)
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname IN ('get_user_timeline_feed', 'get_following_feed');
$$;

REVOKE ALL ON FUNCTION public.feed_functions_run_as_the_reader() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.feed_functions_run_as_the_reader() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.feed_functions_run_as_the_reader() TO service_role;

COMMENT ON FUNCTION public.feed_functions_run_as_the_reader() IS
  'Whether the two feed functions still run with the reader''s rights and are closed to signed-out callers. False means private posts and drafts can leave through a feed again.';

-- Fail the deploy, with the live release untouched, rather than ship a feed
-- that is still open.
DO $$
BEGIN
  IF NOT public.feed_functions_run_as_the_reader() THEN
    RAISE EXCEPTION 'the feed functions must run as the reader and be closed to signed-out callers';
  END IF;
  IF NOT public.timeline_policy_allows_own_thread() THEN
    RAISE EXCEPTION 'the timeline read rule lost the clause that lets a person read the answers on their own private post';
  END IF;
END $$;
