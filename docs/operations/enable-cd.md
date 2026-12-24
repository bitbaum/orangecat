# Enabling / operating CD (auto-deploy to bitbaum)

Every merge to `main` deploys: `ci.yml` builds the package on the merge and
starts `.github/workflows/cd.yml` with it (atomic swap, boot test, automatic
rollback, so a bad build leaves the current version up). `cd.yml` must be
enabled; `gh workflow list --all -R bitbaum/orangecat` says so.

## One-time setup

### Required repo secrets (`Settings → Secrets and variables → Actions`)

`https://github.com/bitbaum/orangecat/settings/secrets/actions`

| Secret                                 | Value                                            |
| -------------------------------------- | ------------------------------------------------ |
| `HETZNER_SSH_PRIVATE_KEY`              | the shared deploy key (org secret, `ubuntu`)     |
| `SELFHOST_KNOWN_HOSTS`                 | `ssh-keyscan -H 167.233.22.31` output (host pin) |
| `NEXT_PUBLIC_SUPABASE_URL`             | `https://supabase.orangecat.ch` (baked at build) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`        | from `.env.local` (public client key)            |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | from `.env.local` (public)                       |

Optional repo **variables** (`vars.*`): `OC_BOX` (default: the org variable `HETZNER_IP`),
`NEXT_PUBLIC_LIGHTNING_ADDRESS`, `NEXT_PUBLIC_BITCOIN_ADDRESS`.

### The deploy key

`HETZNER_SSH_PRIVATE_KEY` is an organisation secret given to chosen
repositories. It logs in as `ubuntu`, who has sudo. The server refuses root, so
`cd.yml` puts Loki's `scripts/hetzner/ssh-as-sudo.sh` in place of `ssh`.

### Set the public build values

```bash
gh secret set NEXT_PUBLIC_SUPABASE_URL -R bitbaum/orangecat -b "https://supabase.orangecat.ch"
grep '^NEXT_PUBLIC_SUPABASE_ANON_KEY='        .env.local | cut -d= -f2- | tr -d '"' | gh secret set NEXT_PUBLIC_SUPABASE_ANON_KEY        -R bitbaum/orangecat
grep '^NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=' .env.local | cut -d= -f2- | tr -d '"' | gh secret set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY -R bitbaum/orangecat
```

## Deploy now / verify

```bash
gh workflow run cd.yml -R bitbaum/orangecat        # deploy current main
gh run watch "$(gh run list -R bitbaum/orangecat --workflow cd.yml --limit 1 --json databaseId --jq '.[0].databaseId')" --exit-status
curl -fsS https://orangecat.ch/api/health && echo "  ✓ live"
```

## After setup

- Nothing to do — merge to `main` → CI passes → CD deploys automatically.
- **Check if it's live:** the CD run's log; `curl https://orangecat.ch/api/health`.
- **Deploy says the key is not available?** `HETZNER_SSH_PRIVATE_KEY` is not shared with this repository any more.
- **Rotate the key:** it is one organisation secret for every project; rotate it there, never per project.

See also `docs/operations/oauth-social-login.md` for the analogous config-not-code
pattern on social login.
