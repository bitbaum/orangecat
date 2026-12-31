#!/usr/bin/env bash
#
# OrangeCat self-host deploy — atomic swap + boot-test + rollback.
#
# OrangeCat is one of the four hand-rolled "snowflake" services on bitbaum
# (not managed by loki/scripts/hetzner/sync-infra.sh, not in apps.conf):
# it keeps its own systemd unit + Caddy block and uses this safer deploy than
# the fleet's in-place `deploy.sh` (which rsyncs over the live tree with no
# rollback). The flow, proven in the runbook:
#
#   build standalone (off-box) → assemble static+public → rsync to a STAGING
#   dir → boot-test on a scratch port → atomic swap live↔staging (keep backup)
#   → restart service → health-check → auto-rollback on failure → verify public.
#
# The box build OOMs, so we always build locally / in CI and ship the artifact.
#
# Usage:
#   scripts/deploy-selfhost.sh              # build, then deploy
#   scripts/deploy-selfhost.sh --no-build   # deploy an already-built .next/standalone (CI)
#
# Config (env, with proven defaults):
#   OC_BOX        SSH target, user@host   (REQUIRED — no default)
#   OC_APP_BASE   app dir on box          (default /opt/orangecat)
#   OC_SERVICE    systemd unit            (default orangecat-app)
#   OC_PORT       live port               (default 4003)
#   OC_BOOT_PORT  scratch boot-test port  (default 4099)
#   OC_HEALTH     health path             (default /api/health)
#   OC_PUBLIC     public health URL       (default https://orangecat.ch/api/health)
set -euo pipefail

OC_BOX="${OC_BOX:?set OC_BOX to the box SSH target, e.g. OC_BOX=root@<box-host>}"
OC_APP_BASE="${OC_APP_BASE:-/opt/orangecat}"
OC_SERVICE="${OC_SERVICE:-orangecat-app}"
OC_PORT="${OC_PORT:-4003}"
OC_BOOT_PORT="${OC_BOOT_PORT:-4099}"
OC_HEALTH="${OC_HEALTH:-/api/health}"
OC_PUBLIC="${OC_PUBLIC:-https://orangecat.ch/api/health}"
SSH_OPTS=(-o StrictHostKeyChecking=no -o BatchMode=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=4)

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

if [ "${1:-}" != "--no-build" ]; then
  # Fail fast: a ~30s type-check before the ~7-min build, so a type error never
  # costs a full build+rsync cycle to discover. (next build type-checks too, but
  # only after compiling.) type-check is non-incremental → deterministic.
  echo "=== type-check (fail fast) ==="
  pnpm run type-check
  echo "=== build (SELF_HOST=1) ==="
  SELF_HOST=1 pnpm run build
fi

ST="$REPO_ROOT/.next/standalone"
[ -d "$ST" ] || { echo "ERROR: no .next/standalone — build with SELF_HOST=1 first" >&2; exit 1; }

echo "=== assemble standalone (static + public) ==="
# When CD ships a pre-assembled artifact (CI built the standalone with static +
# public already copied in), the repo-root .next/static / public won't exist —
# skip the copy rather than failing. A freshly-built tree still has them and
# assembles normally. The artifact is ALWAYS pre-assembled before upload, so a
# skipped copy here never means missing assets.
[ -d "$REPO_ROOT/.next/static" ] && cp -r "$REPO_ROOT/.next/static" "$ST/.next/static"
if [ -d "$REPO_ROOT/public" ]; then
  mkdir -p "$ST/public"
  cp -a "$REPO_ROOT/public/." "$ST/public/"
fi

# ── shiki top-level link ──────────────────────────────────────────────────────
# Next auto-externalizes shiki, and bip-kit's ArticleBody loads it with plain
# Node resolution from the server chunk at runtime. Output tracing copies the
# .pnpm store entries into standalone/node_modules/.pnpm but never emits the
# top-level node_modules/shiki symlink, so on the box (no outer node_modules to
# leak from) the import finds nothing and long-form code blocks silently render
# as the un-highlighted mono fallback while dev shows them highlighted.
# Same trap and same fix as Loki #513: what the tracer can't see, the
# assemble step must supply. Version-agnostic; no-op when already present.
SHIKI_STORE_ENTRY="$(ls "$ST/node_modules/.pnpm" 2>/dev/null | grep -E '^shiki@' | head -1 || true)"
if [ -n "$SHIKI_STORE_ENTRY" ] && [ ! -e "$ST/node_modules/shiki" ]; then
  ln -s ".pnpm/$SHIKI_STORE_ENTRY/node_modules/shiki" "$ST/node_modules/shiki"
  echo "→ deploy: linked standalone node_modules/shiki -> .pnpm/$SHIKI_STORE_ENTRY"
fi

# ── .release: which commit is actually serving ────────────────────────────────
# Written INTO the staging tree, so it rsyncs with the release and swaps
# atomically with it. Two consequences, both wanted:
#
#   - A rollback restores the right marker for free. `app-old` carries its own
#     .release from when IT was deployed, so `mv app-old app` moves the truth
#     back with the code. A marker written after the swap, or kept outside the
#     release dir, would survive a rollback and then lie.
#   - There is no window where the directory and the marker disagree.
#
# The gap this closes, from 2026-09-15: every CD run for a merge reported
# `cancelled` while the box had in fact swapped in a new release — so CI status
# and box state disagreed in BOTH directions, and answering "which commit is
# live?" meant grepping the bundle for a string the change happened to
# introduce. That works by luck: a refactor that adds no new literal (as this
# one did) is unverifiable, and a string that already existed elsewhere gives a
# false positive. A commit sha in a known path is the answer instead of an
# inference.
#
# GITHUB_SHA in CI; the working tree's HEAD for a local deploy. `unknown` rather
# than an empty file when neither is available — absent data should read as
# absent, not as a blank truth.
DEPLOY_SHA="${DEPLOY_COMMIT_SHA:-${GITHUB_SHA:-$(git -C "$REPO_ROOT" rev-parse HEAD 2>/dev/null || echo unknown)}}"
DEPLOY_REF="${GITHUB_REF_NAME:-$(git -C "$REPO_ROOT" rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)}"
{
  echo "sha=$DEPLOY_SHA"
  echo "ref=$DEPLOY_REF"
  echo "deployed_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
} > "$ST/.release"
echo "→ deploy: .release sha=$DEPLOY_SHA ref=$DEPLOY_REF"

# A staging folder of its own for every deploy. It used to be one shared
# `app-next`, and the swap lock below does not cover the copy: on 2026-12-25
# GitHub and the forge shipped the same merge at once, each `rsync --delete`
# removed what the other had put there, `.env` among it, and the site went down.
# A folder nobody else knows is safe even from a deployer that takes no lock.
STAGE_DIR="app-next.$(date -u +%Y%m%d%H%M%S)-$$-$RANDOM"
# After a good deploy the folder has become `app` and there is nothing to remove.
trap 'ssh "${SSH_OPTS[@]}" "$OC_BOX" "rm -rf -- \"$OC_APP_BASE/$STAGE_DIR\"" </dev/null >/dev/null 2>&1 || true' EXIT

echo "=== rsync → $OC_BOX:$OC_APP_BASE/$STAGE_DIR ==="
for attempt in 1 2 3; do
  rsync -a --delete --no-perms --no-owner --no-group --omit-dir-times \
    -e "ssh ${SSH_OPTS[*]}" \
    "$ST"/ "$OC_BOX:$OC_APP_BASE/$STAGE_DIR/" && break
  echo "rsync attempt $attempt failed; retrying…" >&2
  [ "$attempt" = 3 ] && { echo "ERROR: rsync failed after 3 attempts" >&2; exit 1; }
done

echo "=== apply pending DB migrations → box ==="
# Delegated to the SSOT script (ensure-tracking-table + backfill guard + per-file
# transactions + record-on-success + abort-on-first-failure with the failing
# filename). Runs BEFORE the boot-test/swap so the schema is ready before the new
# code goes live, and a migration failure aborts the deploy loudly with the
# current live release untouched. See scripts/apply-migrations.sh and
# docs/operations/MIGRATIONS.md for the full rationale (single-txn `-1` mode,
# 2026-06-19 half-applied-view regression, etc.).
OC_BOX="$OC_BOX" bash scripts/apply-migrations.sh || {
  echo "ERROR: migrations failed — aborting deploy (live release untouched)" >&2
  exit 1
}

echo "=== OAuth client scope ceilings (scripts/oauth/client-specs.ts → box) ==="
# A client's allowed_scopes are derived from CLIENT_SPECS. Until 2026-10-20 a
# scope widened there reached the live sign-in only when someone re-ran
# register-client.ts on the box by hand; now every deploy refreshes the rows
# that EXIST, and creates a missing one switched off and WITHOUT a secret
# (inert: it signs nobody in). Its secret comes from loki app-secrets.sh
# (kind oc-client), which writes the app's env and the hash here without
# printing either, or from register-client.ts by hand. Non-fatal: a stale
# ceiling narrows one app's token; it does not break the site.
if ! npx -y tsx scripts/oauth/client-scopes-sql.ts \
  | ssh "${SSH_OPTS[@]}" "$OC_BOX" "docker exec -i ${OC_DB_CONTAINER:-supabase-db} psql -U postgres -d postgres -v ON_ERROR_STOP=1"; then
  echo "WARN: OAuth client scope refresh failed (non-fatal) — run scripts/oauth/register-client.ts on the box" >&2
fi

echo "=== schema-drift gate (deployed code vs LIVE box schema) ==="
# Migrations applying is necessary but not sufficient: the box can still lack an
# object the code needs — e.g. a migration that was backfilled-as-applied but never
# actually ran (the ai_conversations outage), or a manual DB change. Dump the box's
# REAL post-migration schema and fail the deploy if the code references a table/
# column that isn't there, BEFORE the swap — turning silent prod 500s into a loud
# deploy-time stop. Known pre-existing gaps are allowlisted in audit-schema-drift.mjs
# so this only blocks on NEW drift.
#
# Reachability: the dump is retried (a transient ssh blip must not silently
# disable the gate), and if the box schema genuinely can't be read after retries
# we BLOCK rather than ship unguarded — every later step (swap, restart) needs
# ssh anyway, so "can't read the schema" is not a benign hiccup here.
LIVE_SCHEMA_TMP="$(mktemp)"
dump_ok=0
for attempt in 1 2 3; do
  if OC_BOX="$OC_BOX" bash scripts/db/dump-live-schema.sh > "$LIVE_SCHEMA_TMP" 2>/dev/null && [ -s "$LIVE_SCHEMA_TMP" ]; then
    dump_ok=1; break
  fi
  echo "live-schema dump attempt $attempt failed; retrying…" >&2
  sleep 3
done
if [ "$dump_ok" != 1 ]; then
  rm -f "$LIVE_SCHEMA_TMP"
  echo "ERROR: could not dump the live box schema for the drift gate after 3 attempts —" >&2
  echo "       refusing to deploy unguarded. Check box reachability and retry." >&2
  exit 1
fi
if ! LIVE_SCHEMA_PATH="$LIVE_SCHEMA_TMP" node scripts/db/audit-schema-drift.mjs; then
  rm -f "$LIVE_SCHEMA_TMP"
  echo "ERROR: schema drift — deployed code references DB objects missing from the box (above)." >&2
  echo "       Add the missing migration (or allowlist if intentional). Aborting deploy; live release untouched." >&2
  exit 1
fi
rm -f "$LIVE_SCHEMA_TMP"

echo "=== boot-test + atomic swap + health-check (with rollback) ==="
ssh "${SSH_OPTS[@]}" "$OC_BOX" \
  "BASE='$OC_APP_BASE' STAGE='$STAGE_DIR' SVC='$OC_SERVICE' PORT='$OC_PORT' BOOT='$OC_BOOT_PORT' HEALTH='$OC_HEALTH' bash -s" <<'REMOTE'
set -euo pipefail
: "${BASE:?}" "${STAGE:?}" "${SVC:?}" "${PORT:?}" "${BOOT:?}" "${HEALTH:?}"
NEXT="$BASE/$STAGE"

# One swap at a time: two deploys that overlap here take each other's folders.
exec 9> "$BASE/.deploy-swap.lock"
flock -w 600 9 || { echo "another deploy has held the swap for 10 minutes; live release untouched" >&2; exit 1; }
[ -f "$NEXT/server.js" ] || { echo "no staged build in $STAGE; live release untouched" >&2; exit 1; }
# Staging folders whose deploy died before it could remove its own.
find "$BASE" -maxdepth 1 -type d -name 'app-next*' ! -name "$STAGE" -mmin +720 -exec rm -rf {} + || true

# Carry over the runtime config the build does not contain. The previous release
# holds the same two files, so a live folder that lost one can still be replaced.
for f in .env launch.sh; do
  for from in app app-old; do
    [ -s "$BASE/$from/$f" ] || continue
    cp "$BASE/$from/$f" "$NEXT/$f"
    [ "$from" = app ] || echo "WARN: app/$f is missing; took it from $from" >&2
    break
  done
done

# Ensure Node accepts large request headers. Default cap is 16KB; a browser with
# many accumulated sb-* auth cookies sends a Cookie header past that and gets a
# hard 431 (Request Header Fields Too Large) — "won't open in Brave". Raise to
# 64KB. Idempotent, so re-running / a freshly-regenerated launch.sh self-heals.
LSN="$NEXT/launch.sh"
if [ -f "$LSN" ] && ! grep -q "max-http-header-size" "$LSN"; then
  sed -i 's#/usr/bin/node "#/usr/bin/node --max-http-header-size=65536 "#' "$LSN"
fi

# Keep V8's heap below the unit's cgroup memory.high (768M on the box). V8
# sizes its heap from the machine's RAM, not the cgroup, so it let garbage
# build past 768M without a full GC; the kernel then throttled the process
# (main thread in __mem_cgroup_handle_over_high, state D) and the site hung
# for hours — 2026-11-14/15, six freezes, every stop needing SIGKILL. With a
# 512M old-space cap V8 collects before the throttle point; a real leak now
# aborts with a heap-limit error and Restart=always is back in 3s.
# Idempotent, like the header-size line above.
if [ -f "$LSN" ] && ! grep -q "max-old-space-size" "$LSN"; then
  sed -i 's#/usr/bin/node #/usr/bin/node --max-old-space-size=512 #' "$LSN"
fi

chown -R ubuntu:ubuntu "$NEXT"

# A 200 from the health route says the process runs, not that it can serve the
# site. On 2026-12-23 every page but the cached home page, and every static
# file, answered 500 with health at 200. Ask for a page that is read from disk
# and for one file that page names. Prints what failed; a 5xx or no answer is a
# failure, a redirect is not.
serves_site() {
  local origin="http://127.0.0.1:$1" html code asset
  html="$(mktemp)"
  code="$(curl -sL --max-time 20 -o "$html" -w '%{http_code}' "$origin/about")" || code=000
  asset="$(grep -oE '/_next/static/[A-Za-z0-9_./~-]+\.(js|css)' "$html" | sed -n 1p || true)"
  rm -f "$html"
  case "$code" in 000 | 5*) echo "/about answered $code"; return 1 ;; esac
  [ -n "$asset" ] || return 0
  code="$(curl -s --max-time 20 -o /dev/null -w '%{http_code}' "$origin$asset")" || code=000
  case "$code" in 000 | 4* | 5*) echo "$asset answered $code"; return 1 ;; esac
}

# boot-test the staged build on a scratch port before touching the live tree
LOG="$(sudo -u ubuntu mktemp /tmp/oc-boottest.XXXX.log)"
( cd "$NEXT" && sudo -u ubuntu env PORT="$BOOT" sh -c 'node server.js > '"$LOG"' 2>&1 9>&- &' )
ok=000
for _ in $(seq 1 20); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$BOOT$HEALTH" || echo 000)"
  [ "$code" = "200" ] && { ok=200; break; }
  read -t 1 _ </dev/zero 2>/dev/null || true
done
[ "$ok" = "200" ] && { serves_site "$BOOT" || ok="health 200, but the site is not served"; }
# `pkill -f 'app-next/server.js'` does NOT reliably match the running
# process: Next's standalone server rewrites its own process title to
# "next-server (v...)" during startup, and that rewrite changes
# /proc/PID/cmdline itself, not just what `ps` displays — confirmed
# 2026-08-29 by reading /proc/PID/cmdline directly on a leaked instance.
# Once boot succeeds (usually well before this line runs, since the
# health-check loop above can take up to 20s), pkill -f has nothing left to
# match, and the boot-test process leaks forever, squatting on $BOOT. That
# then silently wedges every FUTURE deploy: the next boot-test binds a
# different port collision or hits the stale process's stale health
# response instead of the new build. Kill by what's actually listening on
# the port instead — immune to whatever the process calls itself.
fuser -k "$BOOT/tcp" 2>/dev/null || true
# Name the cause BEFORE the tail.
#
# Node prints a boot failure as one line that says what is wrong —
# `Error: Cannot find module '@swc/helpers/_/_interop_require_default'` — followed
# by a require stack and a trace that run well past twenty lines. `tail -25`
# therefore kept the twenty lines that identify nothing and cut the single line
# that identifies everything. On 2026-09-07 that turned a two-minute diagnosis
# into forty: the CI log showed only `BOOT-TEST FAILED (000)` and a require
# stack, and the module name had to be recovered by ssh'ing to the box and
# requiring the file by hand.
#
# grep first, tail second, and grep with `|| true` so a failure that does not
# match still prints the tail rather than exiting here on grep's exit status.
[ "$ok" != "200" ] && {
  echo "BOOT-TEST FAILED ($ok)"
  echo "--- cause (first error line) ---"
  grep -m1 -E "Error:|Cannot find module|MODULE_NOT_FOUND|ERR_" "$LOG" || echo "(no error line matched — see tail)"
  echo "--- last 40 lines ---"
  tail -40 "$LOG"
  exit 1
}
echo "boot-test: OK"

# The unit cannot start without these. Looked at here, after the boot test, so
# that nothing slow stands between the check and the swap.
for f in .env launch.sh server.js; do
  [ -s "$NEXT/$f" ] || { echo "$STAGE/$f is missing; live release untouched" >&2; exit 1; }
done

# atomic swap: live → app-old, staging → live (keep app-old for rollback).
# A live folder that could not start is no release to go back to: it is set
# aside as app-broken, and the app-old that did work stays.
if [ -s "$BASE/app/.env" ] && [ -s "$BASE/app/launch.sh" ] && [ -s "$BASE/app/server.js" ]; then
  rm -rf "$BASE/app-old"
  mv "$BASE/app" "$BASE/app-old"
elif [ -e "$BASE/app" ]; then
  rm -rf "$BASE/app-broken"
  mv "$BASE/app" "$BASE/app-broken"
fi
# With no app folder the running process keeps answering its health route while
# every page and file it reads from disk is a 500, so a half-done swap is undone.
mv "$NEXT" "$BASE/app" || {
  mv "$BASE/app-old" "$BASE/app"
  echo "SWAP FAILED: the previous release is back in place" >&2
  exit 1
}
chown -R ubuntu:ubuntu "$BASE/app"

# A restart that fails must reach the rollback below. Bare, it ended this script
# under `set -e` and left the site down on the release that would not start
# (2026-12-25). reset-failed, because a unit that has been failing in a loop can
# be refused a start.
restart_app() {
  systemctl reset-failed "$SVC" 2>/dev/null || true
  systemctl restart "$SVC" || { echo "systemctl restart $SVC failed" >&2; return 1; }
}
restart_app || true
live=000
for _ in $(seq 1 20); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT$HEALTH" || echo 000)"
  [ "$code" = "200" ] && { live=200; break; }
  read -t 1 _ </dev/zero 2>/dev/null || true
done

[ "$live" = "200" ] && { serves_site "$PORT" || live="health 200, but the site is not served"; }

if [ "$live" != "200" ]; then
  echo "HEALTH FAILED ($live) — ROLLING BACK"
  [ -d "$BASE/app-old" ] || { echo "there is no app-old to go back to" >&2; exit 1; }
  rm -rf "$BASE/app-broken"
  mv "$BASE/app" "$BASE/app-broken"
  mv "$BASE/app-old" "$BASE/app"
  restart_app
  exit 1
fi

# Keep the previous release at app-old as a manual-rollback target until the NEXT
# deploy (which removes it at its start, above). Deleting it here left zero
# rollback target between deploys. NOTE: we do NOT auto-rollback on a failed
# PUBLIC health check below — local health already passed, so a public failure is
# a Caddy/DNS/network issue, and reverting a healthy app would not fix that.
echo "DEPLOY_OK (local health 200, a page and its files served) — previous release kept at app-old for manual rollback"
REMOTE

echo "=== ensure Caddy kills HTTP/3 (Brave/QUIC self-heal) ==="
# Root cause this guards against: Caddy defaults to HTTP/3, advertising
# `alt-svc: h3` for 30 days. Brave honours that cached alt-svc aggressively and
# hangs when QUIC is in any way flaky (SSE/streaming over h3 timed out on this
# box) — so the site "won't open in Brave" while Chrome silently falls back to
# h2. Two complementary guards, both idempotent, both re-asserted every deploy
# because the box Caddyfile is hand-maintained and these get dropped on rewrite:
#   1. global `{ servers { protocols h1 h2 } }` — stops NEW h3 advertising.
#   2. `header Alt-Svc "clear"` in the orangecat.ch block — actively EVICTS h3
#      entries already cached in a visitor's Brave (protocols-only can't undo a
#      cache that was set before h3 was disabled; this is why Brave kept hanging).
# (install -m 644: the file MUST stay readable by the caddy service user, or
# `systemctl reload caddy` fails with permission-denied.)
ssh "${SSH_OPTS[@]}" "$OC_BOX" 'bash -s' <<'CADDY_GUARD' || echo "WARN: caddy h3-guard step failed (non-fatal)" >&2
set -e
CF=/etc/caddy/Caddyfile
changed=0
backup_once() { [ "$changed" = 0 ] && cp "$CF" "$CF.bak.$(date +%Y%m%d-%H%M%S)"; changed=1; }

# Guard 1: global protocols h1 h2 (no new h3 advertising)
if grep -q "protocols h1 h2" "$CF"; then
  echo "caddy h3-guard(protocols): already present — ok"
else
  echo "caddy h3-guard(protocols): MISSING -> prepending global protocols h1 h2"
  backup_once
  TMP=$(mktemp)
  printf '{\n\tservers {\n\t\tprotocols h1 h2\n\t}\n}\n\n' > "$TMP"
  cat "$CF" >> "$TMP"
  mv "$TMP" "$CF"
fi

# Guard 2: Alt-Svc: clear in the orangecat.ch block (evict already-cached h3)
if awk '/^orangecat\.ch, www\.orangecat\.ch \{/{f=1} f{print} /^\}/{if(f)exit}' "$CF" | grep -qi "Alt-Svc"; then
  echo "caddy h3-guard(alt-svc): already present — ok"
else
  echo "caddy h3-guard(alt-svc): MISSING -> adding header Alt-Svc clear to orangecat.ch"
  backup_once
  TMP=$(mktemp)
  awk '/^orangecat\.ch, www\.orangecat\.ch \{/{print; print "\theader Alt-Svc \"clear\""; next} {print}' "$CF" > "$TMP"
  mv "$TMP" "$CF"
fi

if [ "$changed" = 1 ]; then
  if caddy validate --adapter caddyfile --config "$CF" >/dev/null 2>&1; then
    chmod 644 "$CF"; systemctl reload caddy && echo "caddy h3-guard: applied + reloaded"
  else
    echo "caddy h3-guard: validate FAILED — restoring backup" >&2
    cp "$(ls -t "$CF".bak.* | head -1)" "$CF"
  fi
else
  echo "caddy h3-guard: nothing to change"
fi
CADDY_GUARD

echo "=== ship ops scripts + nightly gate timers ==="
# The ops scripts (eval-*.mjs — run by hand now, check-data-invariants.mjs —
# nightly) live OUTSIDE the app swap dir so they survive releases. Repo is the SSOT for
# both the script and the unit files; every deploy re-syncs them and reloads
# systemd only when a unit actually changed. Non-fatal: an eval-ship hiccup
# must never roll back a good app deploy.
{
  ssh "${SSH_OPTS[@]}" "$OC_BOX" "mkdir -p $OC_APP_BASE/scripts"
  # Every eval-*.mjs ships together. This used to be a hand-written list of
  # three files with a comment warning that eval-cat.mjs imports a sibling
  # "next to itself — ship them together or the timer breaks". On 2026-09-11
  # a fourth sibling (eval-rate-limit.mjs) was added, the list was not, and the
  # deployed eval-cat.mjs pointed at a file that was not there: the nightly
  # timer would have crashed on import. A glob cannot forget a file, and
  # __tests__/unit/scripts/eval-siblings-shipped.test.ts proves every relative
  # import of the eval scripts is covered by it.
  # rsync, never scp: scp starts /usr/bin/ssh itself, past the ssh-as-sudo.sh
  # that cd.yml puts first on PATH, and the server refuses root.
  rsync -q -e "ssh ${SSH_OPTS[*]}" scripts/eval-*.mjs "$OC_BOX:$OC_APP_BASE/scripts/"
  rsync -q -e "ssh ${SSH_OPTS[*]}" scripts/check-data-invariants.mjs \
    "$OC_BOX:$OC_APP_BASE/scripts/check-data-invariants.mjs"
  # ONE list. It used to be written three times — the copy arguments, the
  # install loop and the enable calls — so adding a timer meant editing three
  # places, and missing the third shipped a unit file that never ran. That is
  # the same silent-failure shape as a cron route nothing invokes.
  UNITS=(
    orangecat-cat-outcomes.service
    orangecat-cat-outcomes.timer
    orangecat-data-invariants.service
    orangecat-data-invariants.timer
    "orangecat-cron@cat-account.timer"
    "orangecat-cron@cat-mentions.timer"
    "orangecat-cron@cat-brief.timer"
    "orangecat-cron@cat-watches.timer"
    "orangecat-cron@review-nudges.timer"
    "orangecat-cron@together.timer"
    "orangecat-cron@savings.timer"
    "orangecat-cron@matching.timer"
    "orangecat-cron@companion-routines.timer"
    "orangecat-cron@task-reminders.timer"
    "orangecat-cron@needs-you.timer"
  )
  # Units this repo USED to install. Removing a unit from UNITS does not remove
  # it from the box, so each one is disabled and deleted on every deploy until
  # the box is known clean. All four spent AI keys on a timer with nobody
  # asking (standing rule 2026-09-25: a free-tier key is spent only when a
  # person deliberately asks): the nightly Cat eval (chat + judge on the free
  # pool), the nightly provider probe, and the nightly embedding sweep.
  RETIRED=(
    orangecat-cat-eval.timer
    orangecat-cat-eval.service
    "orangecat-cron@cat-health.timer"
    "orangecat-cron@reindex-embeddings.timer"
  )
  rsync -q -e "ssh ${SSH_OPTS[*]}" "${UNITS[@]/#/scripts/systemd/}" "$OC_BOX:/tmp/"
  ssh "${SSH_OPTS[@]}" "$OC_BOX" 'bash -s' "${#UNITS[@]}" "${UNITS[@]}" "${RETIRED[@]}" <<'EVAL_UNITS'
set -e
n=$1; shift
units=("${@:1:$n}")
retired=("${@:$((n + 1))}")
changed=0
for u in "${retired[@]}"; do
  if [ -e "/etc/systemd/system/$u" ]; then
    case "$u" in *.timer) systemctl disable --now "$u" >/dev/null 2>&1 || true ;; esac
    rm -rf "/etc/systemd/system/$u" "/etc/systemd/system/$u.d"; changed=1
    echo "$u: retired"
  fi
done
for u in "${units[@]}"; do
  if ! cmp -s "/tmp/$u" "/etc/systemd/system/$u" 2>/dev/null; then
    install -m 644 "/tmp/$u" "/etc/systemd/system/$u"; changed=1
  fi
  rm -f "/tmp/$u"
done
[ "$changed" = 1 ] && systemctl daemon-reload
# Enable every TIMER we shipped, derived from the same list — a timer that is
# installed but never enabled is a job that silently never runs.
for u in "${units[@]}"; do
  case "$u" in
    *.timer)
      systemctl enable --now "$u" >/dev/null
      echo "$u: $(systemctl is-enabled "$u") / $(systemctl is-active "$u")"
      ;;
  esac
done
EVAL_UNITS
} || echo "WARN: cat-eval ship step failed (non-fatal)" >&2

echo "=== verify public ==="
pub="$(curl -sL -o /dev/null -w '%{http_code}' --max-time 20 "$OC_PUBLIC" || echo 000)"
echo "public $OC_PUBLIC → $pub"
[ "$pub" = "200" ] || { echo "WARN: public health != 200 (Caddy/DNS?)" >&2; exit 1; }
echo "✅ deployed and live"
