Last verified: 2026-12-31

# The shop window

What a visitor sees first of what people have listed: the row "Made on OrangeCat"
on the home page, and the shelf on Discover ("Just listed", then one rail per
kind). Both read one cached query (`src/services/discover/view.ts`), so they
cannot disagree.

Seen signed out on 2026-12-31: the home row opened with seven passes of one
seller, Discover showed an event that had ended in September and led its services
with a 13-minute set at CHF 99,999, and every card had a stand-in for a picture.
Nothing was removed by hand. These rules decide it now, the same for every seller.

## The rules

| Rule                                                | Where                                                          |
| --------------------------------------------------- | -------------------------------------------------------------- |
| An event that is over is not listed                 | The database: `public_documents()`, migration `20261231170000` |
| A listing with a picture stands before one without  | `picturesFirst` in `src/services/discover/window.ts`           |
| At most two listings of one seller in "Just listed" | `fewPerSeller`, `SHOP_WINDOW.perSeller`                        |
| A price far outside its kind is not put in front    | `farOutPrices`, `SHOP_WINDOW.farOutTimes`                      |

**Over.** By the rule the event's page and the ticket functions already use
(`public.event_has_ended`, `eventHasEnded` in `src/domain/events/time.ts`): marked
completed, or past its end; its start when it has no end; an all-day event at
midnight after its last day, in its own zone. It leaves the list, its count and
the search together. Its page stays for anyone with the link.

**Pictures first.** In "Just listed", and in each rail. The shelf reads the newest
14 of each kind (`DISCOVER_SHELF_DEPTH`: what fits in one answer of the search
for all 14 kinds) and a rail shows 8, so a listing with a picture moves up into
its rail.

**Two per seller.** In "Just listed" only: a rail of one kind shows every listing
of that kind. Counted across kinds. The seller is the owner column the registry
names for each kind (`src/services/discover/sellers.ts`), one small query per kind,
cached with the shelf for two minutes. Most kinds name the actor a person acts as,
an organization names the account that made it, so a person's actor is turned
into their account: their listings and their organization count as one seller's.
What a group owns is the group's. If a read fails, the row is shown uncut.

**A price far outside its kind.** More than 20 times the median price of the other
listings of the same kind in the same currency, with at least three of them to
compare with. Only a product, a service and an event ticket are judged: a goal or
an ask is not a price. A free or a cheap listing is never far out. Such a listing
is left out of "Just listed" and stands last in its rail. It is not hidden: it is
in its kind's list, in search and on its own page, and nobody's listing is edited.

## What the rules do not do

- They do not look at who the seller is. The studio's own passes are cut to two
  like anybody's.
- They do not reorder a kind's full list (`/discover?type=…`) or search results:
  those stay newest first and by match.
- They do not tell a seller. An event that is over is raised to its organizer on
  Home (`event_over` in [Needs you](needs-you.md)); a price far outside its kind
  is not raised to its seller.

Covered by `__tests__/unit/services/discover/window.test.ts`.
