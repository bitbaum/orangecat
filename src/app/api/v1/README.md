# OrangeCat Public API — `/api/v1/`

**This tree is the stable contract** that external integrations
(Loki, hirn.li, third-party tools) consume. The non-versioned
`/api/<entity>/route.ts` files remain the internal handlers that the
OrangeCat web app calls from the user's session.

## The contract

1. **Breaking changes to a `/v1/` endpoint are forbidden.** A breaking
   change ships under `/v2/` with `/v1/` still serving the old shape.
2. **Non-breaking additions are fine** — new optional request fields,
   new response fields integrations can ignore.
3. **Auth**: every `/v1/` route accepts the integration-key auth path
   (`X-OrangeCat-Key: ock_…` or `Authorization: Bearer ock_…`).
   Supabase session cookies are also accepted — the web app and a curl
   from an integrator share the same code path.

## How the re-exports work

Each route file under `/api/v1/<entity>/route.ts` currently re-exports
the `POST` handler from the internal `/api/<entity>/route.ts`:

```ts
// src/app/api/v1/products/route.ts
export { POST } from '@/app/api/products/route';
```

This costs nothing while the internal handler matches the v1 contract.
The day the internal handler needs a breaking change (e.g. a Zod field
gets renamed), the re-export is replaced with an adapter:

```ts
// src/app/api/v1/products/route.ts
import { POST as internal } from '@/app/api/products/route';

export async function POST(req: NextRequest) {
  // translate v1 request shape → internal shape
  // call `internal`
  // translate internal response → v1 response shape
}
```

The discipline: **if you change an internal entity route, check
whether the matching `/api/v1/<entity>/route.ts` is still a valid v1
contract**. If not, replace the re-export with an adapter before
landing the internal change.

## Machine-readable contract

- **OpenAPI 3.1 spec**: `GET /api/v1/openapi.json` (live, generated from the Zod schemas the server actually validates against — no drift possible).
- **Conventions** (versioning, error codes, idempotency, rate limits): [`docs/reference/api/CONVENTIONS.md`](../../../../docs/reference/api/CONVENTIONS.md).

## What's exposed today

Every entity below can be created, listed (`GET` on the same address) and read
by id (`GET /api/v1/<entity>/{id}`). Projects and events can also be changed;
see the next two sections. There is no `DELETE`: set a project's or an event's
`status` to `draft` to take it offline.

| Endpoint              | Method | What it does                 |
| --------------------- | ------ | ---------------------------- |
| `/api/v1/products`    | POST   | Create a product             |
| `/api/v1/services`    | POST   | Create a service             |
| `/api/v1/projects`    | POST   | Create a fundraising project |
| `/api/v1/causes`      | POST   | Create a cause               |
| `/api/v1/events`      | POST   | Create an event              |
| `/api/v1/loans`       | POST   | Create a loan                |
| `/api/v1/investments` | POST   | Create an investment         |
| `/api/v1/assets`      | POST   | Create an asset              |
| `/api/v1/wishlists`   | POST   | Create a wishlist            |

### Projects: change one

| Endpoint                | Method | Scope           | What it does                |
| ----------------------- | ------ | --------------- | --------------------------- |
| `/api/v1/projects/{id}` | PATCH  | `project.write` | Change only the fields sent |

Takes `title`, `description`, `work_status`, `funding_purpose`, `website_url`,
`source_url`, `logo_url`, `cover_image_url`, `category`, `tags`, `start_date`,
`target_completion` and `status`. What you leave out stays as it is; an empty
string or `null` clears an optional field. The values are checked and written as
the web form does it, and the project must belong to the actor your key or token
acts as.

```bash
curl -X PATCH https://orangecat.ch/api/v1/projects/<id> \
  -H "X-OrangeCat-Key: ock_…" -H "Content-Type: application/json" \
  -d '{"work_status": "Beta is open."}'
```

The answer is the project as saved, with `changed` and `changed_fields`.

Any other field is refused by name with 422, and nothing in the request is
saved. That goes for the goal and its currency, `bitcoin_address`,
`lightning_address`, `actor_id` and `show_on_profile`: they decide where money
goes, whose page it is and where it stands, and a person changes them on
OrangeCat. The list is `src/domain/projects/content-fields.ts`.

`source_url` is where the project's facts are kept (a public GitHub repository,
a website or a Loki project). It stands on the page as a link, and the owner can
have the text compared with it there.

MCP: `orangecat_update_project`. SDK: `orangecat.projects.update(id, changes)`.

### Events: change one, put a picture on it

| Endpoint              | Method | Scope         | What it does                            |
| --------------------- | ------ | ------------- | --------------------------------------- |
| `/api/v1/events`      | POST   | `event.write` | Create an event                         |
| `/api/v1/events/{id}` | PUT    | `event.write` | Replace an event (the whole event)      |
| `/api/v1/events/{id}` | PATCH  | `event.write` | Change only the fields sent             |
| `/api/v1/media`       | POST   | `event.write` | Upload a picture, get a public URL back |

Auth is an integration key (`ock_…`) or an OAuth access token; the credential
needs the `event.write` scope (granted per client at the consent screen, and
chosen when minting a key; never part of a default grant). You can change an
event you manage: its organizer, or a co-manager.
Times are the clock at the venue, `"2026-12-05T20:00"`, with a `timezone` (an
IANA zone; the MCP tool defaults to `Europe/Zurich`, the raw API to `UTC`).
PUT and PATCH validate with the same schema and write with the same field
mapping as the web app, so a field behaves the same everywhere. An event is a
draft until `status` is `published`.

`POST /api/v1/media` takes `multipart/form-data` with a `file` field, or JSON
`{ "content_base64": "…", "content_type": "image/png" }`. JPEG, PNG, WebP or
GIF, at most 5 MB (413 above that, 415 for any other type: the type is read
from the bytes, not from the header). It uses the same public bucket as the web
upload, so there is no new storage. Pass the returned `url` as `banner_url`,
`thumbnail_url` or in `images`.

The MCP server (`/api/mcp`) mirrors all of it: `orangecat_create_event`,
`orangecat_update_event` and `orangecat_upload_image`, each needing `event.write`.

### A profile for someone who is not here yet

| Endpoint                 | Method | Scope            | What it does                                         |
| ------------------------ | ------ | ---------------- | ---------------------------------------------------- |
| `/api/v1/profile-claims` | POST   | `identity.write` | Make a profile for a person; get the claim link back |

`{ "name": "JD" }` makes a placeholder profile and returns `claimUrl`,
`actorId` and `slug` to you only. Nothing is sent to anyone: you give the link
to the person. It is a profile claim (ADR-0005), not a linked identity
(ADR-0014). `identity.write` is granted per client at the consent screen and
never as part of a default grant. MCP: `orangecat_create_profile_for_person`.

### Payments (the machine-payable loop)

| Endpoint                       | Method | Auth                     | What it does                                              |
| ------------------------------ | ------ | ------------------------ | --------------------------------------------------------- |
| `/api/v1/payments`             | POST   | key (`payments.write`)   | Create a payment intent + Lightning invoice for an entity |
| `/api/v1/payments/{id}`        | GET    | key (`payments.read`)    | Live settlement status (NWC lookup / LNURL verify)        |
| `/api/v1/payments/public`      | POST   | none (IP rate-limited)   | Account-less payment; returns invoice + status token      |
| `/api/v1/payments/public/{id}` | GET    | `X-Payment-Token` header | Status polling for account-less payments                  |

Together with entity list/get and `/api/v1/search`, this closes the agent
buy loop: **discover → quote → pay → verify**. The full walkthrough with
curl examples is [below](#buying-on-orangecat-as-a-machine).

### Publish bus

| Endpoint                   | Method | What it does                                          |
| -------------------------- | ------ | ----------------------------------------------------- |
| `/api/v1/timeline/publish` | POST   | Publish an external build event onto a project's wall |
| `/api/v1/stakeholders`     | GET    | List stakeholder relationships for a project          |
| `/api/v1/stakeholders`     | POST   | Create a stakeholder relationship                     |

`/api/v1/timeline/publish` is the async publish bus: an external client
(Loki) lands a publish-worthy build event onto a project's OrangeCat
wall (`timeline_events`). Requires the `timeline.write` scope and ownership of
the subject project. Idempotent + reconcilable — keyed by
`(source, external_id)`, so a retry or an edit updates the same row rather than
duplicating it. Inbound contract SSOT: `src/config/external-publish.ts`. See
`docs/architecture/PLATFORM_AND_COLLABORATION.md` ("Async publish + read-only
surfacing").

`/api/v1/stakeholders` exposes the typed project→stakeholder graph for
integration clients (Loki). Requires `stakeholders.read` / `stakeholders.write`
and ownership of the source project. Contract SSOT: `src/config/stakeholders.ts`.

## Buying on OrangeCat as a machine

OrangeCat entities — products, services, projects, causes — are payable by
any client that can speak HTTP and pay a Lightning invoice. No browser, no
account requirement, no scraping. This page is the whole loop.

**Base URL**: `https://orangecat.ch/api/v1` · **Spec**: `GET /api/v1/openapi.json`
(live OpenAPI 3.1, generated from the server's own validation schemas) ·
**Discovery**: `GET /api/v1`

### Auth: two modes

1. **Integration key** — minted by a user at Settings → Integrations. Send
   `X-OrangeCat-Key: ock_…` (or `Authorization: Bearer ock_…`). The key is
   bound to one actor and carries scopes; payments need `payments.write` /
   `payments.read` (or the `*` wildcard). Payments are attributed to the
   key's user as buyer.
2. **No auth at all** — the `/payments/public` flow. Anonymous, IP
   rate-limited, settlement verified via a per-payment bearer token.

### The loop

#### 1. Discover

```bash
# Semantic search across public entities (no auth)
curl 'https://orangecat.ch/api/v1/search?q=handmade+ceramics&limit=5'

# Or list a specific entity type
curl 'https://orangecat.ch/api/v1/products?limit=20'
```

#### 2. Quote

```bash
curl 'https://orangecat.ch/api/v1/products/<entity_id>'
# → price_btc, title, description — decide whether to buy
```

#### 3. Pay

With a key (attributed purchase / contribution):

```bash
curl -X POST 'https://orangecat.ch/api/v1/payments' \
  -H 'X-OrangeCat-Key: ock_…' \
  -H 'Content-Type: application/json' \
  -d '{"entity_type": "product", "entity_id": "<entity_id>"}'
# → { payment_intent: { id, bolt11, status: "invoice_ready", … }, qr_data, expires_in_seconds }
```

Without an account:

```bash
curl -X POST 'https://orangecat.ch/api/v1/payments/public' \
  -H 'Content-Type: application/json' \
  -d '{"entity_type": "project", "entity_id": "<entity_id>", "amount_btc": 0.0002}'
# → additionally returns status_token — keep it, it is the only credential
```

Pay the returned `bolt11` with any Lightning wallet (NWC `pay_invoice`,
LND, CLN, an exchange withdrawal — anything that pays bolt11).

Contribution-pattern entities (project, cause, …) require `amount_btc`;
fixed-price entities (product, service) take the listed price and ignore it.

#### 4. Verify

```bash
# Key flow
curl 'https://orangecat.ch/api/v1/payments/<intent_id>' \
  -H 'X-OrangeCat-Key: ock_…'

# Account-less flow
curl 'https://orangecat.ch/api/v1/payments/public/<intent_id>' \
  -H 'X-Payment-Token: <status_token>'
```

Poll until `status` is terminal. **`paid` means settled** — the server
re-checks the invoice against the receiving wallet (NWC lookup / LNURL
verify) on every read; it is not a client claim. `expired` / `failed` are
the give-up states. Respect `expires_in_seconds` from step 3 — invoices are
not payable forever.

Sellers can also subscribe to the `payment.settled` webhook instead of
polling (Settings → Integrations → Webhooks).

### Paying inline (HTTP 402)

If your agent already speaks the 402 convention (L402-style), you can skip
accounts, keys, and our JSON dialect entirely — one URL does the whole loop:

```bash
# 1. Ask for the thing. No auth. You get 402 + a Lightning challenge.
curl -i "https://orangecat.ch/api/v1/pay/product/<entity-id>?amount_btc=0.0001"
# → HTTP/2 402
# → WWW-Authenticate: L402 token="<intent-id>.<status-token>", invoice="lnbc…"
# → { "error": { "code": "PAYMENT_REQUIRED", "details": { "token": "…", "bolt11": "lnbc…", … } } }

# 2. Pay the bolt11 with any Lightning wallet. Keep the preimage.

# 3. Repeat the GET with proof. The preimage is verified cryptographically
#    against the invoice's payment_hash — no polling needed.
curl "https://orangecat.ch/api/v1/pay/product/<entity-id>" \
  -H 'Authorization: L402 <token>:<preimage>'
# → { "success": true, "data": { "status": "paid", "verified_by": "preimage", … } }
```

`verified_by` is `preimage` when the cryptographic proof checked out, or
`settlement` when we fell back to observed settlement (on-chain has no
preimage). Not paid yet → 402 again (your original invoice still stands —
respect its expiry). Challenge creation is rate limited per IP.

### Rules of the road

- **Idempotency**: entity-create endpoints accept an `Idempotency-Key`
  header. Payment creation does not yet — treat a timeout as unknown and
  reconcile via status polling, don't blind-retry the POST.
- **Rate limits**: per key for authenticated calls, per IP for the public
  flow. Back off on 429 using the `Retry-After` header.
- **Sandbox**: keys minted with the test flag (`ock_test_…`) create
  sandbox-flagged entities; live payment flows use live keys.
- **Conventions** (error envelope, versioning): see
  [`CONVENTIONS.md`](../../../../docs/reference/api/CONVENTIONS.md).

## Out of scope for v1 (until further notice)

- `/api/wallets/*` — wallet linkage has app-specific semantics
- `/api/groups/*` — group creation triggers actor + membership flows
- `/api/ai-assistants/*` — separate monetization model
- `/api/documents/*` — internal Cat context, not a customer-facing entity

These remain reachable as internal endpoints; integrations should not
depend on them.
