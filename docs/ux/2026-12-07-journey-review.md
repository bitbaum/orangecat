# User journey review — 7 December 2026

Walked in a real browser at 390 × 844 (phone), as a signed-out visitor, as a
brand-new account (the "Start instantly" path) and as the owner's own signed-in
account on orangecat.ch. Nothing on the owner's account was changed. Each finding
names the page, what a person sees, and why it costs them.

Severity: **P0** someone cannot do what they came for or is misled · **P1** they
get there, but confused or slowed · **P2** polish.

## What already works

- Home: one promise, one main button, the Cat offered second. 728 words, clear.
- Paying a person (`/pay/<name>`): one amount, one button, fiat or BTC, no account needed.
- Sign-up: "Start instantly — no email" is a real one-tap start.
- A new account lands in the Cat with example requests, as the product intends.
- Receive, when you have no wallet, is a focused one-field form.
- Settings is organised by topic with clear tabs.

## Root causes (what the individual findings have in common)

1. **One surface, two audiences.** Owner and visitor see the same components
   with no change of purpose: the owner's own Wallets tab says "Support This
   Profile" and offers buttons to pay themselves; the owner gets no edit there.
2. **Edit borrows Create.** Edit screens keep the create screen's words and
   order: tab title "New Project", "Create a project and start receiving
   funding", "Add where you want the money to land", "Don't have a wallet?
   Get one free" while editing one you have, the name hidden under a fold.
3. **The data model is the interface.** One wallet *row* = one card, so two
   places to be paid show as four cards, with internal labels ("Coinos platform
   (fallback for broken NWC)"), the same Lightning address twice, and an
   extended key printed to its owner.
4. **Money is in four places.** Receive/Send/Request (`/receive`), Wallets
   (`/dashboard/wallets`), Finances (`/dashboard/finances`), Requests
   (`/requests`). The menu's "Money" opens Receive; "Finances" sits in another
   menu group. Nostr appears both in Settings and on the Wallets page.
5. **Test data lives in production.** The owner's Finances lists "You owe: Test
   Loan Workflow CHF 2,906,977"; Discover's first page shows a DJ set at
   CHF 99,999; a wallet's description is "awdwad"; new accounts are named
   `user_a4c9…` until renamed.
6. **On a phone, the action comes last.** A project page shows tags, the same
   categories again, empty "Recent activity", empty "Updates" and two unrelated
   articles before "Support with Bitcoin".
7. **Too many doors.** 23 menu entries for a signed-in person across 201
   pages; Discover has 14 category tabs, most with one item.

## Findings by journey

### V. A visitor supports someone

| # | Sev | Where | What happens | Fix |
|---|---|---|---|---|
| V1 | P0 | Profile → Wallets tab | 4 cards for 2 places to pay; same Lightning address twice; internal names shown; 3 orange "Send with Wallet" buttons and 3 QR codes; the **primary** wallet card has no way to pay at all | One "Pay Cato" block (the existing Pay flow), then each wallet as a plain row: what it is for, "Balance and transactions" if public. Duplicates collapsed, technical labels never shown to visitors |
| V2 | P1 | Project / cause page (mobile) | "Support with Bitcoin" is the last block, after duplicated categories, empty sections and unrelated articles | Order: title → support block → about → updates. Hide empty sections; show categories once; show only the entity's own updates |
| V3 | P1 | Discover | 14 tabs, most with 1 item; test listings among the first cards | Show categories with ≥2 items, rest under "More"; keep test listings out (data cleanup + a minimum quality rule) |

### N. A new person gets started

| # | Sev | Where | What happens | Fix |
|---|---|---|---|---|
| N1 | P1 | First minute | Cat screen and Home both open with the same prompt chips; two "homes" | Home is the one home; Cat is the conversation. The welcome redirect goes to Home with the Cat prompt in it |
| N2 | P1 | Setup checklist | "Getting paid" is not among the first tasks, though it is the promise on the home page | First task: "Get paid: add where money lands" (Lightning address or wallet), before bio |
| N3 | P1 | Names | New accounts show as `user_<hex>`; the checklist itself admits it | Ask a display name in the first step (one field), username derived from it |

### O. The owner manages their own page

| # | Sev | Where | What happens | Fix |
|---|---|---|---|---|
| O1 | P0 | Own profile → Wallets tab | No edit or manage link; headed "Support This Profile"; offers to pay yourself | Owner mode: "Your wallets" with "Manage" → wallets page; where each payment lands; no pay buttons |
| O2 | P1 | "Edit profile" | Wallets only as a tip mid-form ("Manage them in My Wallets") | A "Getting paid" section in Edit profile linking to wallets; each profile section on the page has its own Edit link to the exact editor |
| O3 | P1 | Wallets page | Explainer, Lightning card, list, Nostr, tips, help: six blocks; four cards for two destinations | What you have first (merged by destination), one line on what lands where, then "Add". Nostr → Settings only. Tips into the empty state |
| O4 | P1 | Edit a wallet | Create wording, "Get one free" pitch, name folded away | Edit wording; name and address first; no pitch; say what changing the address does |
| O5 | P1 | Edit a project | Tab "New Project", create subtitle, "Edit Project" twice, AI panel before the fields, 5.6 screens; wallet picker lists internal names | Edit wording and title; one heading; fields first, AI helper folded; picker shows destinations once with plain names |
| O6 | P1 | Funding visibility | "Fully public" (which now also publishes the ledger) only appears as an owner bar on the public page, not in the edit form | Same control in the edit form's "Pay into" section |
| O7 | P2 | My things | Says "Everything you have made", leaves out wallets | Add a "Money" group: wallets |

### M. Money

| # | Sev | Where | What happens | Fix |
|---|---|---|---|---|
| M1 | P1 | Navigation | Money split over 4 pages and 2 menu groups | One Money hub with tabs: **Overview** (what lands where, balances) · Receive · Send · Request · History (finances). Old URLs redirect |
| M2 | P0 | Finances (owner's real account) | Test loans shown as real debt (CHF 2.9M) | Data cleanup on the owner's account (with his OK); a rule that test-named records are never shown as real money |
| M3 | P1 | "Test it" on the Lightning address | ~21 s: a dead wallet connection is tried first | Remove the dead connection; time-box the connection check to a few seconds before falling back |
| M4 | P1 | Lightning money | Lands in a Coinos account whose login nobody has confirmed | Owner decision (open question) |

## The redesign, as one change

1. **Profile, two modes.** Visitor: one Pay block, funds as rows, ledger links.
   Owner: same page with an Edit link on every section, wallets with Manage,
   no pay-yourself buttons.
2. **Money hub.** `/money` with Overview · Receive · Send · Request · History;
   the bottom bar's Money opens Overview; old routes redirect.
3. **Wallets as destinations.** Cards merged by destination; plain names;
   duplicate warning with a one-tap merge; edit form with edit wording.
4. **Edit is edit.** Shared form shell takes a mode: title, subtitle, button and
   order change; the AI helper folds; the funding visibility control sits in
   "Pay into".
5. **Entity pages, mobile order.** Support block second; empty sections hidden;
   categories once.
6. **First minute.** Name in the first step; "Get paid" as the first task;
   one home.
7. **Discover.** Categories with ≥2 items; quality rule against test listings.
8. **Navigation.** Signed-in menu cut to what a person uses weekly; the rest
   under "More".
9. **Data (owner's OK).** Merge the owner's duplicate wallets, drop the dead
   connection, archive test loans and test listings on his account.

Checked by walking every journey above again at 390 px, signed out, new and
owner, with screenshots before and after, then the full verify once, one PR.
