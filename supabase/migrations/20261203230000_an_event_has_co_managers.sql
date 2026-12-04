-- An event has co-managers.
--
-- Until now only the organizer (events.user_id) could change an event. A friend
-- who helps run it — or a person who has no account yet — could not. This adds
-- event_managers: people (as ACTORS) who may edit the event, change its status,
-- work its crew and its door. They cannot delete it, refund, take payouts or
-- change who the co-managers are; those stay with the organizer.
--
-- The manager is an actor, not a user id, on purpose. A co-manager can be a
-- placeholder (profile claim, ADR-0005): the row's FK to actors(id) is found by
-- actor_owner_columns(), so claim_placeholder_actor() moves it to the claimer's
-- actor and the placeholder co-manager simply becomes the claimed user.
-- Caveat: if the claimer is already a co-manager of the same event, the move
-- would violate unique(event_id, actor_id) and the claim fails; the organizer
-- can remove either row first.
--
-- RLS: read — the organizer and co-managers; write — the organizer only.
-- events gets one extra SELECT and one extra UPDATE policy for co-managers.
-- INSERT and DELETE on events stay organizer-only.
--
-- Rollback (nothing else references the table):
--   DROP TRIGGER events_keep_owner ON public.events;
--   DROP FUNCTION public.events_keep_owner();
--   Restore can_check_in_at from 20261007120000 first.
--   DROP POLICY event_roles_co_managers_write ON public.event_roles;
--   DROP POLICY events_co_managers_update ON public.events;
--   DROP POLICY events_co_managers_select ON public.events;
--   DROP FUNCTION public.is_event_co_manager(uuid, uuid);
--   DROP TABLE public.event_managers;

CREATE TABLE IF NOT EXISTS public.event_managers (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES public.actors(id),
  role text NOT NULL DEFAULT 'co_manager' CHECK (role = 'co_manager'),
  added_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, actor_id)
);

CREATE INDEX IF NOT EXISTS event_managers_actor_idx ON public.event_managers (actor_id);

ALTER TABLE public.event_managers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.event_managers FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_managers TO authenticated;
GRANT ALL ON public.event_managers TO service_role;

-- Is this user a co-manager of this event (through their own actor)? A security
-- definer function, so the policies below do not read each other's tables
-- through RLS and recurse.
CREATE OR REPLACE FUNCTION public.is_event_co_manager(p_event_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.event_managers m
    JOIN public.actors a ON a.id = m.actor_id
    WHERE m.event_id = p_event_id AND a.user_id = p_user_id
  );
$$;

REVOKE ALL ON FUNCTION public.is_event_co_manager(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_event_co_manager(uuid, uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS event_managers_select ON public.event_managers;
CREATE POLICY event_managers_select ON public.event_managers FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.events e WHERE e.id = event_id AND e.user_id = (SELECT auth.uid()))
  OR public.is_event_co_manager(event_id, (SELECT auth.uid()))
);

DROP POLICY IF EXISTS event_managers_insert ON public.event_managers;
CREATE POLICY event_managers_insert ON public.event_managers FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.events e WHERE e.id = event_id AND e.user_id = (SELECT auth.uid()))
);

DROP POLICY IF EXISTS event_managers_update ON public.event_managers;
CREATE POLICY event_managers_update ON public.event_managers FOR UPDATE USING (
  EXISTS (SELECT 1 FROM public.events e WHERE e.id = event_id AND e.user_id = (SELECT auth.uid()))
);

DROP POLICY IF EXISTS event_managers_delete ON public.event_managers;
CREATE POLICY event_managers_delete ON public.event_managers FOR DELETE USING (
  EXISTS (SELECT 1 FROM public.events e WHERE e.id = event_id AND e.user_id = (SELECT auth.uid()))
);

-- A co-manager sees (even a draft) and edits the event. Added policies: the
-- organizer's own SELECT/UPDATE policies are untouched, and there is no
-- co-manager INSERT or DELETE policy.
DROP POLICY IF EXISTS events_co_managers_select ON public.events;
CREATE POLICY events_co_managers_select ON public.events FOR SELECT USING (
  public.is_event_co_manager(id, (SELECT auth.uid()))
);

DROP POLICY IF EXISTS events_co_managers_update ON public.events;
CREATE POLICY events_co_managers_update ON public.events FOR UPDATE USING (
  public.is_event_co_manager(id, (SELECT auth.uid()))
);

-- The crew: a co-manager adds, fills and removes roles like the organizer.
-- (Paying a role out stays organizer-only in the application.)
DROP POLICY IF EXISTS event_roles_co_managers_write ON public.event_roles;
CREATE POLICY event_roles_co_managers_write ON public.event_roles
  USING (public.is_event_co_manager(event_id, (SELECT auth.uid())))
  WITH CHECK (public.is_event_co_manager(event_id, (SELECT auth.uid())));

-- A co-manager's UPDATE must not hand the event to someone else (or to
-- themselves): owner columns change only when the writer is the organizer, or
-- there is no end-user session (service role).
CREATE OR REPLACE FUNCTION public.events_keep_owner()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF (NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.actor_id IS DISTINCT FROM OLD.actor_id)
     AND auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Only the organizer can change who owns an event' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS events_keep_owner ON public.events;
CREATE TRIGGER events_keep_owner BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.events_keep_owner();

-- The door: a co-manager can check guests in, like the organizer. Same body as
-- 20261007120000 plus the co-manager arm. Rollback: restore that body.
-- migration-safety: contract-ok CREATE OR REPLACE with an identical signature and return type.
CREATE OR REPLACE FUNCTION public.can_check_in_at(p_event_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT p_user_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.events e WHERE e.id = p_event_id AND e.user_id = p_user_id)
    OR public.is_event_co_manager(p_event_id, p_user_id)
    OR EXISTS (
      SELECT 1 FROM public.event_roles r
      WHERE r.event_id = p_event_id AND r.can_check_in AND p_user_id = ANY (r.assignee_user_ids)
    )
  );
$$;
