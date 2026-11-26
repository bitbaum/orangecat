# OrangeCat Media on Cloudflare R2 (Supabase Storage backend = s3)

**Status:** ✅ LIVE since 2026-06-19. OC's self-hosted Supabase Storage (`supabase-storage`,
v1.60.4 on bitbaum) stores all media in the R2 bucket `orangecat-media`. Verified read +
write end-to-end. This doc is the deployed record + maintenance/rollback/rotation runbook.

---

## What this is

OC stores media through the Supabase Storage API (`supabase.storage.from(...)`): avatars,
banners, project-media, proofs, documents, project-files, and — since 2026-11-12 — the private
`message-attachments` bucket (files on direct messages; see "Message attachments" below). We repointed the storage **backend**
from the box's local disk to **Cloudflare R2**. No app code changed; no DB rewrite. Public
URLs (`…/storage/v1/object/public/<bucket>/<path>`) are unchanged — they're served _through_
storage-api, which now reads from R2. Existing DB URLs stayed valid. Since 2026-11-26 the app
can serve public pictures straight from a separate public bucket instead; see "Public
pictures straight from R2" below.

## Key facts verified from the live box

- **storage-api version:** `supabase/storage-api:v1.60.4`.
- **Compose project:** `supabase`, single file `/opt/supabase/docker/docker-compose.yml`
  (`/opt/supabase/docker/docker-compose.override.yml` is NOT loaded — don't put changes there).
- **Object key layout:** `{TENANT_ID}/{bucket}/{object}` → with `TENANT_ID=stub`, keys are
  `stub/avatars/…`, `stub/project-media/…`, etc. **TENANT_ID must stay `stub`.**
- **On-disk source path** (host): `/opt/supabase/docker/volumes/storage/stub/` — its contents
  are already `stub/<bucket>/…`, i.e. exactly the R2 keys. ⚠️ The file backend stores at
  `{root}/{GLOBAL_S3_BUCKET=stub}/{key}` = `…/volumes/storage/stub/stub/<bucket>/…`; the first
  `stub` is the _container_ (becomes the R2 bucket), so you migrate from `…/storage/stub/`,
  **not** the whole volume (copying the whole volume would create `stub/stub/…` keys and 404
  everything — the trap this migration avoided).
- **Credentials:** the s3 adapter uses the AWS default chain → `AWS_ACCESS_KEY_ID` /
  `AWS_SECRET_ACCESS_KEY` (NOT `S3_PROTOCOL_*`, which is a separate inbound-S3 feature).

## Deployed config

`/opt/supabase/docker/docker-compose.yml` (storage service env):

```yaml
STORAGE_BACKEND: s3
GLOBAL_S3_BUCKET: ${GLOBAL_S3_BUCKET}
GLOBAL_S3_ENDPOINT: ${GLOBAL_S3_ENDPOINT}
GLOBAL_S3_PROTOCOL: https
GLOBAL_S3_FORCE_PATH_STYLE: 'true'
STORAGE_S3_DISABLE_CHECKSUM: 'true' # REQUIRED for R2: AWS SDK v3 CRC32 checksums → R2 400 on PUT
AWS_ACCESS_KEY_ID: ${AWS_ACCESS_KEY_ID}
AWS_SECRET_ACCESS_KEY: ${AWS_SECRET_ACCESS_KEY}
AWS_REGION: ${REGION}
TUS_ALLOW_S3_TAGS: 'false' # R2 has no object tagging → resumable uploads 400 without this
TENANT_ID: ${STORAGE_TENANT_ID} # = stub, unchanged
```

`/opt/supabase/docker/.env`:

```bash
GLOBAL_S3_BUCKET=orangecat-media
REGION=auto
GLOBAL_S3_ENDPOINT=https://178075e50b3ec2da9b7166550844ccd5.r2.cloudflarestorage.com
AWS_ACCESS_KEY_ID=<shared R2 access key id>      # same account token as RevampIT
AWS_SECRET_ACCESS_KEY=<shared R2 secret>
# STORAGE_TENANT_ID=stub (unchanged)
```

Backups left on box: `docker-compose.yml.bak.r2`, `.env.bak.r2`.

## How it was migrated (35 objects / ~15 MB)

```bash
# data copy (verbatim keys), via the rclone docker image — no host install:
docker run --rm -v /opt/supabase/docker/volumes/storage/stub:/data:ro rclone/rclone \
  copy /data ":s3:orangecat-media/" \
  --s3-provider Cloudflare --s3-access-key-id <AKID> --s3-secret-access-key <SECRET> \
  --s3-endpoint https://178075e50b3ec2da9b7166550844ccd5.r2.cloudflarestorage.com \
  --s3-region auto --s3-no-check-bucket
# apply env change + recreate ONLY storage:
docker compose -p supabase -f docker-compose.yml up -d --no-deps storage
```

Original disk data is **retained** under `/opt/supabase/docker/volumes/storage/` as a backup;
see "The pre-move disk copy" below.

## Verify

```bash
docker exec supabase-storage env | grep STORAGE_BACKEND        # => s3
# existing migrated object (public bucket):
curl -I "https://supabase.orangecat.ch/storage/v1/object/public/avatars/<owner>/<file>"  # 200
# write test: upload a real IMAGE (avatars/banners enforce image MIME — text/plain is rejected):
curl -X POST ".../storage/v1/object/avatars/_check.png" -H "Authorization: Bearer $SERVICE_KEY" \
     -H "Content-Type: image/png" --data-binary @pixel.png   # 200, then DELETE it
```

## Rollback (disk data still present)

```bash
cd /opt/supabase/docker
cp -a docker-compose.yml.bak.r2 docker-compose.yml && cp -a .env.bak.r2 .env
docker compose -p supabase -f docker-compose.yml up -d --no-deps storage
```

Objects uploaded while on R2 won't be on disk — rclone them back first if rolling back later.

## ⚠️ Token rotation coupling (shared token)

OC, RevampIT (and any future R2 consumer) share ONE account-wide R2 token (key id
`d8efe1b3…`). **Rolling that token's secret means updating every consumer:**

- RevampIT: `/opt/revampit/app/.env` → `S3_SECRET_ACCESS_KEY`, then `docker compose -f docker-compose.prod.yml up -d app`.
- OrangeCat: `/opt/supabase/docker/.env` → `AWS_SECRET_ACCESS_KEY`, then
  `docker compose -p supabase -f docker-compose.yml up -d --no-deps storage`.

## Message attachments (private bucket)

Files sent with direct messages live in the private bucket `message-attachments`
(migration `supabase/migrations/20261112235900_messages_can_carry_files.sql`). Nothing about
the R2 setup changes for it; what differs from the public buckets:

- **No browser role can read or write it.** A participant asks the app to upload
  (`POST /api/messages/attachments`), gets a signed URL for exactly one object, and sends
  the bytes straight to storage-api; a reader is redirected to a signed link that lasts an
  hour (`GET /api/messages/attachments/<id>`). The bytes never pass through the Next server.
- **One policy, three enforcers.** `src/config/message-attachments.ts` (types, a ceiling per
  kind, 1 GB stored per person) is checked in the browser, in the routes, and by the bucket's
  own `file_size_limit` / `allowed_mime_types`. A unit test keeps the bucket and the policy
  equal.
- **Photos are shrunk in the browser** (2048px, 1.5 MB) before upload; videos are capped at
  50 MB and never transcoded on the box.
- **Nothing is left behind.** The daily cleanup (`/api/cron/cleanup`, task
  `message_attachments_unreferenced`) removes uploads that were never sent after 24 h and the
  files of deleted messages, objects first and rows after.
- **storage-api's global `FILE_SIZE_LIMIT`** on the box must stay at or above 52428800
  (50 MB), or the bucket's own limit is never reached.

## Public pictures straight from R2 (fleet-media)

Storage on R2 did not take public pictures off the box: every
`supabase.orangecat.ch/storage/v1/object/public/…` request is still answered by storage-api on
the box, and `next/image` fetched, resized and cached those pictures on the box as well
(`images` in `next.config.js`). The app can now serve them from R2 directly.

**Two buckets, on purpose.** `orangecat-media` holds private files too (`message-attachments`,
the Cat's chat photos in `documents`), so it must **never** get a public domain. Public pictures
are copied to the separate public bucket `fleet-media` (the one Solon's place photographs use),
under `orangecat/<bucket>/<path>`, and served from its public domain, given by
`MEDIA_PUBLIC_BASE` (planned: `https://media.orangecat.ch`).

**What is copied.** Only the buckets in `PUBLIC_MEDIA_BUCKETS` (`src/lib/media/keys.ts`:
`avatars`, `banners`, `project-media`, `proofs`) **and** marked public in `storage.buckets`.
A private bucket is never read.

**How** (`src/lib/media/`):

- `publicMediaUrl` (`public-url.ts`) is the one URL helper: the direct address when the
  object is known to be in `fleet-media` (a listing refreshed every 10 minutes, plus this
  process's own copies), otherwise the Supabase address.
- New uploads: server-side ones (generated images, a Cat chat photo made public) are written
  to `fleet-media` as they are stored; a browser upload asks `POST /api/media/mirror` to copy
  it. Either way the stored URL is the direct one, or the Supabase one if the copy failed.
- Older pictures: a background copy (`backfill.ts`, started from `src/instrumentation.ts`)
  a minute after start and every 6 hours, at `MEDIA_BACKFILL_KBPS` (512 KB/s), one process at a
  time under a lease taken with a Postgres advisory lock (migration
  `20261126120000_public_pictures_are_copied_to_the_media_bucket.sql`). Idempotent: present
  with the same size is skipped. A complete run also removes copies whose original was deleted,
  never more than a tenth of the bucket at once.
- `next/image`: with the base set at build, a custom loader draws `fleet-media` pictures as
  they are (unoptimized) and sends Supabase public pictures to `/api/media/object`, which
  redirects to R2 once copied and otherwise to the optimizer, as before. No bytes pass
  through the app either way.
- Private files the app shows people (message attachments, Cat chat photos) were already
  redirects to short-lived signed storage links. The remaining `download()` calls on private
  buckets read the bytes for a model (transcription, vision) or copy a chat photo to a public
  bucket, so they stay.

**Switch it on:** create `fleet-media`'s public domain, then put `MEDIA_PUBLIC_BASE`,
`PHOTOS_S3_ENDPOINT`, `PHOTOS_S3_BUCKET`, `PHOTOS_S3_ACCESS_KEY_ID` and
`PHOTOS_S3_SECRET_ACCESS_KEY` in the app's env (`.env.example`). `MEDIA_PUBLIC_BASE` is read
at **build** time, so the environment that builds the app needs it too. Any one missing: all
as before. Kill switch for the copy: `MEDIA_BACKFILL=0`.

**Rollback:** unset the variables and rebuild. URLs stored as direct addresses while it was on
keep working as long as `fleet-media`'s domain serves them; they would not pass through the
default `next/image` optimizer, whose `remotePatterns` do not list that host.

## The pre-move disk copy

`/opt/supabase/docker/volumes/storage/` on the box still holds the disk copy from before the
2026-06-19 move to R2 (see "How it was migrated"). Nothing reads it: storage-api's backend is
`s3`. Once R2 is verified (the checks under "Verify", and `orangecat-media` holding every key
under `stub/`), an operator may remove that directory by hand. No script deletes it, and none
should: it is also the only copy the "Rollback" section above can return to, so remove it only
when rolling back to disk is no longer wanted.

## Follow-ups (optional)

- **Backup R2** (`orangecat-media`) off-site (B2 / R2 versioning) — R2 is durable but currently
  single-copy. Pairs with the box-backup gap.
- Migrate to a least-privilege per-bucket token later if multiple owners ever need isolation.
