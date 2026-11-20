-- A member's sign-in email was published as their public Contact email.
--
-- The profile editor pre-filled the PUBLIC `contact_email` field with the
-- account's sign-in email (`contact_email || userEmail`), so any save of the
-- editor — uploading an avatar is enough — wrote the login address into the
-- public Contact block, readable signed out (QA 2026-11-10,
-- /profiles/user_82732e99fdc2). The editor is fixed in #1589; this clears
-- the rows it already wrote.
--
-- A member who typed their login address into Contact email on purpose loses
-- it from the page and can add it back; one who never chose it stops being
-- exposed. The second matters more. Nothing is lost: every cleared value is
-- kept first in private.contact_email_cleared_20261119 (no client role can
-- read the private schema), so a deliberate one can be restored with
--   UPDATE public.profiles p SET contact_email = c.contact_email
--     FROM private.contact_email_cleared_20261119 c WHERE c.profile_id = p.id;

DO $$
DECLARE
  cleared integer;
BEGIN
  CREATE SCHEMA IF NOT EXISTS private;
  CREATE TABLE IF NOT EXISTS private.contact_email_cleared_20261119 (
    profile_id uuid PRIMARY KEY,
    contact_email text NOT NULL,
    cleared_at timestamptz NOT NULL DEFAULT now()
  );
  REVOKE ALL ON private.contact_email_cleared_20261119 FROM PUBLIC, anon, authenticated;

  INSERT INTO private.contact_email_cleared_20261119 (profile_id, contact_email)
  SELECT p.id, p.contact_email
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
   WHERE p.contact_email IS NOT NULL
     AND u.email IS NOT NULL
     AND lower(btrim(p.contact_email)) = lower(btrim(u.email))
  ON CONFLICT (profile_id) DO NOTHING;

  UPDATE public.profiles p
     SET contact_email = NULL
    FROM auth.users u
   WHERE u.id = p.id
     AND p.contact_email IS NOT NULL
     AND u.email IS NOT NULL
     AND lower(btrim(p.contact_email)) = lower(btrim(u.email));
  GET DIAGNOSTICS cleared = ROW_COUNT;
  RAISE NOTICE 'contact_email cleared where it equalled the sign-in email: % rows', cleared;
END
$$;
