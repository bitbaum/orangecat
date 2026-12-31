Last verified: 2026-12-31

# A shared link on a phone

A link to a product, a project, a cause, a service or a bot is mostly opened on
a phone, by somebody who has no account and often no Bitcoin. What that person
meets first is decided here.

## The order on a phone

`src/components/public/PublicEntityDetailPage.tsx` (every kind but projects) and
`src/components/project/ProjectPageClient.tsx` (projects). On a phone the two
columns of the page become one list, in this order:

1. The title, with the kind's face or the bot's.
2. The picture, when there is one.
3. What leads the page (`renderLead` in the kind's config): the price and stock
   of a product, the price and Book of a service, when and where of an event,
   Talk for a bot.
4. The first four lines of the description and "By" with the owner's face and
   name (`PublicEntityGlance`, phones only). A project's header already names
   its owner, so there it is the picture and the first lines.
5. The pay block (`id="pay"`).
6. The whole description, the details, the owner's card, Share.

The first lines are shown only where a pay form follows them
(`firstLinesBeforePay`): not on a project nobody can pay yet, and not on a
service, which is booked first. There the full text follows the title at once.

A description that fits the four lines is not shown a second time on a phone
(`fitsGlance`). A wide screen is unchanged: there the text stands beside the
form.

The pay action stays one tap away: the sticky bar (`MobileStickyCTA`, the
project's Fund bar) leads to `#pay` and steps aside while the block is on screen.

## A bot

Talk is the first thing on the page (`renderLead` in
`detail-configs/ai-assistant.tsx`), and the support card comes last on a phone
(`payLastOnPhone`). Signed out, Talk opens the account screen on the side that
starts without an email. The screen names the bot and shows its face
(`src/lib/auth/talk-return.ts` reads the bot's id from the return path; the name
is looked up by the server, for a public bot only, never taken from the link).
After signing in the person is in the conversation with that bot.

## The ways to pay

`src/components/payment/WayChooser.tsx`. With two or three ways, each is named in
one row and a tap switches ("Bitcoin", "Twint"). With more, the likeliest is
open and "N other ways" lists the rest, as before.

A way its owner put "On my pay page" is shown to everybody, with or without an
account. A way set to "Only when asked" shows its name only; asking is a message
and needs an account. For such a way "I've paid" is not offered until the payer
says they asked and paid (`PaidInAnotherApp`), so nobody reports a payment to a
number the page never showed them.

Who is paid, and the paying itself, are not part of this: see
`src/domain/payments/`.

## Tests

`__tests__/unit/shared-links/`, `__tests__/unit/app/pay-page-choice.test.tsx`,
`__tests__/unit/components/payment/listing-takes-other-ways.test.tsx`,
`__tests__/unit/components/companion-actions.test.tsx`.
