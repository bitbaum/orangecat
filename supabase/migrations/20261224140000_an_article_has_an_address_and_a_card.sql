-- Three things about posts and articles, all on timeline_events.
--
-- 1. An article is found by its address. The address (slug) lives inside the
--    metadata, so every visit to an article compared it with every post there
--    is, and nothing stopped one author from having two articles at one
--    address, in which case which of them opened was down to chance. It becomes
--    a column of its own, kept by the database from the metadata, with an index
--    that also says: one author, one article to an address.
--
--    A stored column and not an index on the JSON expression: under row-level
--    security the planner may not use an index whose operator could leak a
--    hidden row's value, and the JSON operators are not marked as safe. Plain
--    text comparison is.
--
-- 2. A list of posts does not carry whole articles. An article's text can be
--    100,000 characters, and a feed of twenty rows sent all of it to draw
--    twenty cards that show a title and a summary. `card_metadata` is the
--    metadata without the text and without a draft's invite key. It is a
--    function on the row, which the API offers as a column to select, so there
--    is no second view or feed function whose rules could drift from the first.
--
-- 3. create_post_with_visibility also works for the app's own server. The Cat
--    can answer after the person has gone, and then there is no signed-in
--    session, so the function refused and the Cat wrote its posts around it:
--    no limit, no check for a repeat, no walls. A signed-in caller can still
--    only publish as themselves. A draft of an article is no longer refused as
--    a repeat. Everything else in the function is as it was in 20261022163000.
--
-- Safe to run twice.

-- 1. The address -------------------------------------------------------------

-- Should two articles of one author share an address today, the older keeps it.
-- The others get one that can be opened; until now they could not be reached
-- at all, or took turns with the first.
UPDATE public.timeline_events e
SET metadata = jsonb_set(
  e.metadata,
  '{article,slug}',
  to_jsonb((e.metadata -> 'article' ->> 'slug') || '-' || left(e.id::text, 8))
)
FROM (
  SELECT id,
         row_number() OVER (
           PARTITION BY actor_id, metadata -> 'article' ->> 'slug'
           ORDER BY created_at, id
         ) AS nth
  FROM public.timeline_events
  WHERE metadata -> 'article' ->> 'slug' IS NOT NULL
) seen
WHERE seen.id = e.id AND seen.nth > 1;

ALTER TABLE public.timeline_events
  ADD COLUMN IF NOT EXISTS article_slug text
  GENERATED ALWAYS AS (metadata -> 'article' ->> 'slug') STORED;

COMMENT ON COLUMN public.timeline_events.article_slug IS
  'The address of an article (/articles/<slug>), kept from metadata.article.slug. Null for every other post.';

CREATE UNIQUE INDEX IF NOT EXISTS timeline_events_article_slug_per_author
  ON public.timeline_events (article_slug, actor_id)
  WHERE article_slug IS NOT NULL;

-- 2. What a card needs -------------------------------------------------------

CREATE OR REPLACE FUNCTION public.without_article_text(p_metadata jsonb) RETURNS jsonb
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$ SELECT p_metadata #- '{article,body}' #- '{article,invite_key}' $$;

CREATE OR REPLACE FUNCTION public.card_metadata(p_row public.timeline_events) RETURNS jsonb
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$ SELECT public.without_article_text(p_row.metadata) $$;

CREATE OR REPLACE FUNCTION public.card_metadata(p_row public.enriched_timeline_events) RETURNS jsonb
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$ SELECT public.without_article_text(p_row.metadata) $$;

CREATE OR REPLACE FUNCTION public.card_metadata(p_row public.community_timeline_no_duplicates) RETURNS jsonb
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public'
    AS $$ SELECT public.without_article_text(p_row.metadata) $$;

-- Each works only on what the caller hands it, so there is nothing to guard.
GRANT EXECUTE ON FUNCTION public.without_article_text(jsonb) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.card_metadata(public.timeline_events) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.card_metadata(public.enriched_timeline_events) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.card_metadata(public.community_timeline_no_duplicates) TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.card_metadata(public.timeline_events) IS
  'A post''s metadata without an article''s text or a draft''s invite key: what a list of posts selects in place of metadata.';

-- 3. The post writer ---------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_post_with_visibility(p_event_type text, p_actor_id uuid, p_subject_type text DEFAULT 'profile'::text, p_subject_id uuid DEFAULT NULL::uuid, p_title text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_visibility text DEFAULT 'public'::text, p_metadata jsonb DEFAULT '{}'::jsonb, p_timeline_contexts jsonb DEFAULT '[]'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  -- The app's own server, which has already established whose post this is.
  v_is_server          boolean := COALESCE(auth.role(), '') = 'service_role';
  v_actor_id           uuid;
  v_event_id           uuid;
  v_title              text;
  v_context            jsonb;
  v_visibility_count   integer := 0;
  v_normalized_desc    text;
  v_recent_post_count  integer;
BEGIN
  v_actor_id := COALESCE(p_actor_id, auth.uid());

  IF v_actor_id IS NULL OR (auth.uid() IS NULL AND NOT v_is_server) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error',   'Authentication required'
    );
  END IF;

  -- SECURITY DEFINER bypasses table RLS. This legacy timeline actor is a
  -- profiles(id) value, so enforce the same identity as auth.uid() here.
  IF NOT v_is_server AND v_actor_id IS DISTINCT FROM auth.uid() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'You can only publish as yourself'
    );
  END IF;

  -- Rate limit: max 5 posts per actor per minute. Sustained spam (adelina x9)
  -- hits this; a single duplicate within minutes hits the dedup check below.
  SELECT COUNT(*) INTO v_recent_post_count
  FROM timeline_events
  WHERE actor_id  = v_actor_id
    AND event_timestamp > now() - interval '1 minute'
    AND NOT COALESCE(is_deleted, false);

  IF v_recent_post_count >= 5 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error',   'You are posting too quickly. Wait a moment and try again.'
    );
  END IF;

  -- Dedup: identical description from same actor within the last 5 minutes
  -- is almost always an accidental repost (network retry, double-click).
  -- Skip the check for empty/null bodies so non-text events aren't affected.
  v_normalized_desc := NULLIF(TRIM(p_description), '');
  -- A draft is not a post: when one was changed on two devices, the second text
  -- becomes a draft of its own, often with the same summary, and has to be kept.
  IF v_normalized_desc IS NOT NULL
     AND NOT (COALESCE(p_visibility, '') = 'private'
              AND COALESCE(p_metadata ->> 'is_article', '') = 'true') THEN
    IF EXISTS (
      SELECT 1
      FROM timeline_events
      WHERE actor_id        = v_actor_id
        AND TRIM(description) = v_normalized_desc
        AND event_timestamp > now() - interval '5 minutes'
        AND NOT COALESCE(is_deleted, false)
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error',   'You just posted this. Edit it or wait a few minutes before reposting.'
      );
    END IF;
  END IF;

  v_title := COALESCE(
    NULLIF(TRIM(p_title), ''),
    NULLIF(LEFT(TRIM(p_description), 140), ''),
    'Update'
  );

  INSERT INTO timeline_events (
    event_type, actor_id, actor_type, subject_type, subject_id,
    title, description, content, visibility, metadata,
    event_timestamp, created_at, updated_at
  ) VALUES (
    p_event_type, v_actor_id, 'user', p_subject_type, p_subject_id,
    v_title, p_description,
    jsonb_build_object('text', COALESCE(p_description, '')),
    p_visibility, p_metadata,
    now(), now(), now()
  )
  RETURNING id INTO v_event_id;

  IF p_timeline_contexts IS NOT NULL AND jsonb_array_length(p_timeline_contexts) > 0 THEN
    FOR v_context IN SELECT * FROM jsonb_array_elements(p_timeline_contexts) LOOP
      INSERT INTO timeline_event_visibility (event_id, timeline_type, timeline_owner_id)
      VALUES (v_event_id, v_context->>'timeline_type', (v_context->>'timeline_owner_id')::uuid)
      ON CONFLICT (event_id, timeline_type, timeline_owner_id) DO NOTHING;
      v_visibility_count := v_visibility_count + 1;
    END LOOP;
  END IF;

  INSERT INTO timeline_event_visibility (event_id, timeline_type, timeline_owner_id)
  VALUES (v_event_id, 'profile', v_actor_id)
  ON CONFLICT (event_id, timeline_type, timeline_owner_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success',          true,
    'post_id',          v_event_id,
    'visibility_count', v_visibility_count + 1
  );
END;
$$;

-- The API caches the shape of the database; tell it to look again.
NOTIFY pgrst, 'reload schema';
