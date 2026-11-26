-- Public pictures are served from the public media bucket (R2, fleet-media at
-- MEDIA_PUBLIC_BASE) instead of through storage-api on the app box. The app
-- copies the objects of public buckets there in the background
-- (src/lib/media/backfill.ts); these two pieces let it do that safely:
--
-- 1. One copier at a time. The app reaches Postgres only through PostgREST,
--    where a session advisory lock would stay on a pooled connection, so the
--    claim is a lease row whose take-over is serialised by a transaction
--    advisory lock. A copier that dies lets its lease lapse.
-- 2. A paged listing of the objects in PUBLIC buckets. Storage's own list API
--    reads one folder at a time; this reads the bucket. It never returns a
--    row of a private bucket (message-attachments, documents, ...).
--
-- Rollback: DROP FUNCTION public.media_mirror_claim(text, integer),
-- public.media_mirror_release(text), public.media_mirror_public_objects(text,
-- text, integer); DROP TABLE public.media_mirror_lease.

CREATE TABLE IF NOT EXISTS public.media_mirror_lease (
  name text PRIMARY KEY,
  holder text NOT NULL,
  expires_at timestamptz NOT NULL
);

ALTER TABLE public.media_mirror_lease ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.media_mirror_lease FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.media_mirror_claim(p_holder text, p_ttl_seconds integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer;
BEGIN
  IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext('orangecat.media_mirror')) THEN
    RETURN false;
  END IF;
  INSERT INTO public.media_mirror_lease (name, holder, expires_at)
  VALUES ('backfill', p_holder, pg_catalog.now() + pg_catalog.make_interval(secs => p_ttl_seconds))
  ON CONFLICT (name) DO UPDATE
    SET holder = excluded.holder, expires_at = excluded.expires_at
    WHERE public.media_mirror_lease.expires_at < pg_catalog.now()
       OR public.media_mirror_lease.holder = excluded.holder;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count > 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.media_mirror_release(p_holder text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.media_mirror_lease WHERE name = 'backfill' AND holder = p_holder;
$$;

CREATE OR REPLACE FUNCTION public.media_mirror_public_objects(
  p_after_bucket text,
  p_after_name text,
  p_limit integer
)
RETURNS TABLE (bucket_id text, name text, size bigint, mimetype text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT o.bucket_id, o.name,
         COALESCE((o.metadata ->> 'size')::bigint, -1),
         o.metadata ->> 'mimetype'
  FROM storage.objects o
  JOIN storage.buckets b ON b.id = o.bucket_id
  WHERE b.public
    AND (o.bucket_id, o.name) > (COALESCE(p_after_bucket, ''), COALESCE(p_after_name, ''))
  ORDER BY o.bucket_id, o.name
  LIMIT LEAST(GREATEST(p_limit, 1), 1000);
$$;

REVOKE ALL ON FUNCTION public.media_mirror_claim(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.media_mirror_release(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.media_mirror_public_objects(text, text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.media_mirror_claim(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.media_mirror_release(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.media_mirror_public_objects(text, text, integer) TO service_role;
NOTIFY pgrst, 'reload schema';
