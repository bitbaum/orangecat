# Money, rails, and the three axes

**Created:** 2026-10-21
**SSOT for:** why `src/config/payment-methods.ts` is shaped the way it is, and
what a "way to be paid" means on OrangeCat.

## What money is, as far as a payment surface needs to know

Energy is spent — hours, attention, fuel, risk — and the world keeps a record
of who spent it for whom. Money is that record made transferable: a claim on
energy somebody else will spend later, which you can hand on without the
original spender in the room. Value is the energy; money is the ledger entry;
a currency is the unit one ledger counts in.

Every ledger has rules about three things, and those three are the whole
difference between one way of being paid and another:

| Axis         | The question                                               | Why it is the payer's business                                         |
| ------------ | ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| **Identity** | What does the payer learn about you when they pay?         | Fiat ledgers are identity-bound by law. Bitcoin's and Zcash's are not. |
| **Custody**  | Who holds the entry the moment it lands?                   | A provider can freeze, reverse, or close it. You cannot be.            |
| **Reach**    | Where is this ledger used, and what unit does it count in? | A Twint number is useless in Lagos; M-Pesa is useless in Bern.         |

Everything else about a rail — its logo, whether it has a deep link, whether
it needs a phone number — is a consequence of one of these three.

## What that means for the surface

**A person is paid through doors, and lists their doors.** Bitcoin is the
native door: OrangeCat mints the invoice, watches it settle, and the money
lands in the owner's own wallet. Every other door is a handle the owner
writes down and the pay page shows — Twint, PayPal, UPI, Pix, M-Pesa. They
settle in their own apps. OrangeCat shows them and never claims to have seen
them land. The surface is currency-agnostic by principle
(`AGENTS.md` → "Principles", "Any currency") and this is where the principle is a
list rather than a sentence.

**Identity is stated, never discovered.** Listing a fiat rail is the opt-in
to real identity, because the payer's app will show your registered name
whatever OrangeCat does. So the registry carries `reveals` per rail, the add
sheet says _"A payer learns your name and your phone number"_ above Save, and
the row says it again. The Bitcoin row says _"A payer learns only @cato"_ in
the same words, so the difference is visible as a property, not as a vibe.

**A handle can be shown or shared.** `visibility` is `public` (printed on the
page) or `on_request` (the page shows the rail by name; the payer taps Ask,
which opens a message to the owner, who decides). The handle of an
`on_request` row never leaves the server for a public reader
(`toPublicPaymentMethod`). Phone-shaped rails default to `on_request`: a
number is the thing people regret printing. This is "private where needed,
transparent where chosen" made into a column.

**The amount travels when the ledger takes it.** A link gets the payer's
amount only in a currency that rail counts in (`paymentMethodUrl`): Cash App
opens with "20.00" for USD and with nothing for CHF, rather than a number the
payer did not choose.

**Paying takes taps, not decisions.** One way is open from the start
(`bestWay`, `src/lib/payments/best-way.ts`): what this device paid with last,
then what is at home in its time zone, then whatever needs the fewest steps.
Every other way is one tap behind "Other ways". No rail is favoured for its own
sake, and the payer's choice beats the guess from then on. What is remembered
stays on the device.

**A bank account can be scanned.** With the holder's name (and address, for a
Swiss account) a banking app reads the whole transfer from one code
(`bank-code.ts`: the Swiss QR code of SIX, or the European one).

**Some value is handed over.** Cash and gold are rails like any other
(`region: 'in_person'`): the handle is where and when to meet, and the same "I
handed it over" and "It arrived" settle it. Gold shows its weight for the amount.

## How the registry is built

One entry per rail in `PAYMENT_METHODS`, carrying exactly the axes plus what
a form needs:

- `region` + `currencies` — reach. The sheet groups by region, worldwide first.
- `reveals` + `custody` — identity and custody. `payerLearns(reveals)` is the
  one sentence builder; copy never restates the facts.
- `handleKind` — what the owner types (`phone`, `username`, `iban`, `vpa`,
  `key`, …). Validation is by kind, in `lib/payments/payment-handle.ts`, so a
  new rail gets it for free; a per-service switch is what used to drift.
- `stripPrefixes` + `payUrl` — the packaging people paste, and the link a tap
  opens, when the service has one.

`BITCOIN_RAIL` describes the native rail on the same axes so the Receive list
can speak about it in the same words. It is not a row: its data is the
wallet, not a handle.

Adding a rail is one entry. The sheet, the public rows, the API's accepted
ids, the normaliser and the Cat's description read the list. Do not add a
second list of rails anywhere; do not add a column that is not one of the
three axes or a form need.

## Paying together, or not at all

A project's owner names an amount and a day (`together_rounds`); people promise
a sum (`together_promises`). While it is open the page has no way to pay. When
the promises reach the amount, each person is told and pays the owner directly;
otherwise nobody pays. OrangeCat holds nothing and cannot charge a promise, so:

- the form suggests a tenth more than the goal, because some will not pay;
- one person can promise at most half, and an owner cannot join their own;
- "paid" is read from `payment_intents` since the amount was reached, never
  ticked by hand; one reminder goes out after three days, and no second one;
- names and sums are for the owner alone. No list of givers and no ranking.

Whether the amount is reached is decided in the database under a lock
(`together_join`). A round has no status column: open, reached, missed and
stopped follow from its dates (`src/lib/together.ts`). The hourly
`orangecat-cron@together.timer` tells people when a day has passed.

## What this is not

- Not a settlement engine for fiat. OrangeCat never says it saw a Twint payment.
  The payer says "I've paid" and the person paid says "It arrived"; only the
  second marks it paid. On a request that is `requestAnswers.ts`; for a listing or
  a person it is a payment intent with `payment_method = 'direct'`
  (`directPayments.ts`, `claimAnswers.ts`), which then settles exactly like a
  Bitcoin one: order, stock, ticket, total. All in `src/domain/payments/`. If a
  rail ever reports settlement to us, that is a new property on the entry
  (`settles: 'observed' | 'claimed'`), not a new list.
- Not a wallet. "Wallet" is the subset of ways to be paid that OrangeCat can
  mint an invoice against. See `WALLET_SYSTEM_SUMMARY.md`.
- Not a place for logos. Colour and marks belong to the services; a row is a
  name, a handle, and the identity cost, in the system's own type.

## Between people: disputes, savings circles, gifts, matching money

Four things that need no money of ours and hold none of anybody's. All tables
are read and written by the server only; the rules that must hold when two
people act at once are functions in the database.

- **A deal that went wrong** (`deal_problems`, `src/domain/deal-problems`). One
  side opens it, the other answers, both agree on one person, that person
  accepts and decides. Who may do what now is one pure function, `stepsFor()`.
  The person named learns of it only once both sides want them, and reads the
  stories only after saying yes.
- **Savings circles** (`savings_*`, `src/domain/savings`). Turns are drawn in
  `savings_start()`. A payment is "says paid" until the one who received it
  confirms. The hourly `orangecat-cron@savings.timer` asks on the day of a turn
  and once more when a payment is late.
- **Gifts** (`gifts`, `gift_asks`, `src/domain/gifts`). No amount anywhere.
- **Matching money** (`matching_*`, `src/domain/matching`). `shares.ts` divides
  a promised sum by the square of the sum of the square roots of what each
  person gave, less what they gave, so one person alone weighs nothing. Counted
  are confirmed payments by accounts older than the offer, never by the sponsor
  or the project's owner. Three days after the last day the parts are written
  down (`orangecat-cron@matching.timer`) and the sponsor pays each project.
