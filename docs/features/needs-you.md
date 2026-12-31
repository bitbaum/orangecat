Last verified: 2026-12-31

# Needs you: what waits for a person, and who is told

One function says what waits for a person: `needsYou(db, userId)` in
`src/domain/needs-you/read.ts`. Home, the Cat's "today" lines, the morning
message, the number on the bell and the emails all read it. A thing is worded the
same everywhere, and it is gone everywhere once it is settled.

Every row comes from stored data. No model is asked anywhere in the list, and
reading it writes nothing.

## What is on the list

Each item says what it is, since when, and the one action that settles it. The
order of this table is the order on the page.

| Kind              | What it is                                                                            | The action                                          |
| ----------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `claim`           | Somebody pressed "I've paid" (Twint, PayPal, bank, cash, Bitcoin) and waits for a yes | "It arrived" on the row ("Not yet" for another app) |
| `order`           | A paid order the seller has not marked as sent                                        | "Mark as sent" on the row; the order holds the note |
| `booking_request` | Somebody asked to book this person                                                    | Opens the booking                                   |
| `message`         | A person wrote and it was not read (never a bot, the Cat, a group, a muted thread)    | Opens the conversation                              |
| `question`        | A question from the Cat or a bot (the list they already had)                          | A card with yes and no on Home; else the Cat        |
| `event`           | An event this person hosts starts within two days                                     | Opens the event                                     |
| `ticket`          | An event this person holds a ticket for starts within two days                        | Opens the event, where the ticket is                |
| `booking`         | A confirmed booking, on either side, starts within two days                           | Opens the booking                                   |
| `source`          | A project's source says something else than when its owner confirmed the page         | Opens the project at "Update from source"           |
| `match`           | A wish and an offer were matched, and the note about it sits unread in the bell       | Opens it, which reads the note                      |
| `draft`           | A draft untouched for three days and less than a month (the oldest; the rest counted) | Opens that draft                                    |

Then the Cat's offers that bring money, two at most at a time, each tagged "Your
Cat suggests":

| Kind            | When                                                                        | The action                                          |
| --------------- | --------------------------------------------------------------------------- | --------------------------------------------------- |
| `no_way_to_pay` | Something is live and the person has no wallet, no other way and no address | Opens "Receive"                                     |
| `no_picture`    | Something live has no picture                                               | Opens it for its owner                              |
| `quiet`         | Live for three days to a month, and nothing has come in                     | Opens its public page, where Share is               |
| `backers`       | A project has backers and no post about it for a week                       | Opens the Cat with a sentence: it drafts, then asks |
| `event_over`    | An event ended within the last month and is still open                      | Opens the Cat with a sentence: it asks first        |

An offer only opens a page or hands the Cat a sentence. Nothing in this list
publishes, posts, sends a message to another person, or pays.

Whether a listing was ever shared is not stored, so "never shared" is told by its
effect: live for days and nothing has come in.

## Where it is shown

- **Home** (`DashboardNeedsYou`): the list under "Needs you", with the header line
  counting it. What waits and what the Cat suggests are drawn as two groups, and
  the line counts each by its name: "1 thing needs you, and your Cat has 2
  suggestions". The two numbers are the rows shown. With nothing waiting it says
  "Nothing is waiting for you." and takes no more room; suggestions alone leave
  the header line empty.
- **The Cat's today lines** (`services/cat/today-lines.ts`): a claim, an order and
  a booking request right after what Loki marks urgent; an event, a ticket or a
  booking on its day.
- **The morning message** (`services/cat/day-digest.ts`): opens with who is
  waiting, each with its link, for the first three days it waits. Somebody waited
  for gets the message even if they never talked to the Cat.
- **The bell** (`/api/notifications/unread`): a claim, an order and a booking
  request stay counted until they are settled, also after their notification was
  read. The panel's first row says how many and leads to the list.

## Who is told outside the app

`src/domain/needs-you/tell.ts`, run every ten minutes by the timer
`orangecat-cron@needs-you.timer` through `/api/cron/needs-you`. The plan is
`NEEDS_YOU_TELL` and `NEEDS_YOU_BEFORE` in `src/config/needs-you.ts`.

| Item                     | First                         | Reminder                   | Then    |
| ------------------------ | ----------------------------- | -------------------------- | ------- |
| "I've paid" to confirm   | Email within ten minutes      | Email and bell after a day | Silence |
| Unanswered message       | Email after three hours       | Email after two days       | Silence |
| Paid order not sent      | Email and bell after two days | Email and bell after five  | Silence |
| Booking request          | Email and bell after a day    | None                       | Silence |
| Event, ticket or booking | Email and bell the day before | Bell two hours before      | Silence |

A bell row is also a push on the devices where the person switched push on.

The rules that hold whatever the plan says:

- **Once.** Each step of each item is written to `needs_you_told` before anything
  is sent, and the table's primary key refuses a second row. Two runs at the same
  moment send once. A crash between writing and sending loses one message and
  never doubles one.
- **No backlog.** `needs_you_start` holds the moment the migration ran. Only what
  began to wait after it is told, and a reminder whose moment had already passed
  is not sent late. If that row cannot be read, nothing is sent. The same moment
  bounds the order rows: before it no order could be marked as sent.
- **The person's own switches.** The emails go through the notification email
  service as three types: `needs_you` under "Payments & orders", `needs_reply`
  under "Social", `coming_up` under "Progress & digests". Each can be switched off
  in Settings, Notifications; each has a frequency cap as a second lock.
- **Only accounts.** An item belongs to an account. A guest without one is never
  written to.
- **One email for several things.** Everything that comes due for a person in one
  run under one switch is one email, each line with its own link.

## A project's source, read again

`src/domain/projects/source-reread.ts`. When the owner opens Home or the project,
the source is read again and its fingerprint kept, at most once a day per project
and only after the owner has confirmed the page once. No model is asked; the
owner still presses "Update from source" to see what is different. A page whose
visible text changes by itself every day (a date, a counter) will read as changed.

## "Mark as sent"

`POST /api/orders/[id]/sent`, `src/domain/commerce/order-sent.ts`. The seller of
a paid order moves it to "Sent", once; the buyer is told in the bell. No money
moves and the payment is not touched. Before this an order stayed "Paid" for ever.

## Tests

`__tests__/unit/needs-you/`: each source of the list, the once-only sending and
the backlog rule, the preferences, "Mark as sent", the daily re-read, the Cat's
lines and the morning message.
