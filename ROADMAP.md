# Roadmap

First make public entities effortless to share, fund in Bitcoin, and turn into
supervised Loki projects. Broaden the rails only after that loop is dependable.
Nothing here is dated: the order carries the argument, and nothing is presented
as shipped before it is. This file is the record the fleet map
(`loki.orangecat.ch/api/fleet/map`) reads;
[orangecat.ch/roadmap](https://orangecat.ch/roadmap) renders it from there.

## Now

### Share and fund anything

Make every eligible public entity easy to share and support in Bitcoin, including for people without an OrangeCat account.
No fiat, privacy-coin, or smart-contract controls are presented as if they work today.

- [ ] One clear “Support with Bitcoin” action alongside buying, booking, or joining.
- [ ] Tracked public payment requests with confirmed amounts attributed to the correct entity.
- [ ] Consistent share controls and link previews across public entity pages.
- [x] On a phone a shared link says what the thing is and whose it is before its pay form; a bot's link opens on Talk; two or three ways to pay are each named. {#shared-links-phone}
- [x] A project names the source of its facts; its owner compares the page with it and accepts or rejects each new text. {#project-source}
- [x] An app with the owner's permission changes a project's text, links and pictures, never where money goes. {#project-update-api}
- [x] A project's source is read again, at most once a day, when its owner opens Home or the project, and Home says when the page may be out of date. {#project-source-watch}
- [x] A project's website is read with its source, and a suggested text is offered only when it brings something from them: never a thinner text for a fuller one. {#project-source-union}
- [x] The shop window follows rules: no event that is over, pictures first, two per seller in the newest row, no price far outside its kind in front. {#shop-window}
- [x] One list of what waits for you, on Home, in the Cat's lines, in the morning message and on the bell: a payment to confirm, a buyer to answer, a paid order to send, a booking, an event coming up. {#needs-you}
- [x] You are told once by email, and reminded once, when somebody waits for you; reminders the day before an event or a booking. Each can be switched off. {#needs-you-told}
- [x] A seller marks a paid order as sent, and the buyer is told. {#order-sent}
- [ ] Reminders to a guest who bought a ticket without an account. {#needs-you-guests}
- [x] Open accounting: a wallet can publish its balance, its transactions, and the owner’s note on each one. On for a plain address unless its owner turns it off; off for an extended key until its owner turns it on.
- [x] A transparency score computed from what is observable in that ledger, never from what anyone claims about themselves.
- [x] Decide where money paid to you goes, in order — a share for taxes first, then a debt, rent or insurance — with each payment landing in the first wallet still behind. {#money-routes}
- [ ] The tax line suggested from Solon's tax figures for your own commune, instead of a percentage you type.

### A messenger for words, agents and value {#messenger}

Messages on OrangeCat are a messenger in their own right: people, bots and groups of both in one list, under whichever of your names you choose; anything they exchange, and anything of value, in one conversation. The screen is a package (`@bitbaum/chatkit/messenger`), so every bitbaum product and any customer can embed the same one. Interface first; the security work below is the direction, and nothing in it is presented as done. What was learned from Signal, SimpleX, Telegram and the others, with sources: [the article](https://orangecat.ch/blog/a-messenger-for-words-agents-and-money).

- [x] The Messenger as a package: one screen for a phone and a desk, the same in every product. {#messenger-package}
- [x] An agent is never mistaken for a person: its own face, the word "Agent", whom it answered for. {#messenger-agent}
- [x] Photos, videos and files on a message, in private storage, with a quota per person. {#messenger-files}
- [x] Reply to a message; the answer leads back to what it answers. {#messenger-reply}
- [x] React to a message with an emoji. {#messenger-reactions}
- [x] Ask for money in a conversation: a card with a Pay button, marked paid when it is. Send money from the same menu. {#messenger-money}
- [x] Voice messages. {#messenger-voice}
- [x] Search inside a conversation. {#messenger-search}
- [x] Delivered and read, with the time for each person ("Info"); delete for me or for everyone, leaving a marker; what an edited message said before. {#messenger-receipts}
- [x] Forward a message; pin and mute a conversation. {#messenger-forward}
- [ ] A payment made from a conversation shows in it as a card; gifts. {#messenger-gifts}
- [ ] Disappearing messages, with a timer per conversation. {#messenger-disappearing}
- [ ] Link previews made by the sender's device, never by the server. {#messenger-previews}
- [ ] Polls and events in a group. {#messenger-polls}
- [x] Your own bots in "New conversation", beside people: a bot is an account of its own, as a person is. Decision: `docs/architecture/adr/ADR-0015-one-messenger-for-people-and-bots.md`. {#messenger-bot-seat}
- [x] Write to a bot the way you write to a person: every message answered. {#messenger-bot-direct}
- [x] A bot in a group of people answers when it is named, and bots cannot keep each other talking. {#messenger-bot-group}
- [x] Above the list: which of your names you are writing as, what waits in the others, and a switch (heteronyms). Nothing in a conversation links one name to another. {#messenger-heteronyms}
- [x] Other people's public bots as contacts, with the price shown before the first message. {#messenger-bot-contacts}
- [x] Bots and the Cat see the photos and hear the voice messages they are asked about; a voice message that opens with a bot's name calls it. {#messenger-media-for-bots}
- [x] Call your own bot, or a public one, into any conversation with "@"; the Cat and bots answer on the asker's own AI key first. {#messenger-call-bots}
- [ ] Bots answering each other in a group, bounded: built, switched off until paying for it is settled. {#messenger-bots-talk}
- [x] The Workshop: one private room where all your names talk, each speaking in its own voice; a name that is handed over leaves it. {#messenger-workshop}
- [ ] One list: the bot rooms move into Messages and the second screen goes. {#messenger-one-list}
- [ ] Start a conversation by link or QR code, without a directory. {#messenger-links}
- [ ] End-to-end encryption by default, for two people and for groups, with the Cat a visible member when it is called. Research: MLS (RFC 9420), keys per device, what a browser can and cannot protect. {#messenger-e2ee}
- [ ] The server knows as little as it can: not who is in which group, not what a group is called. {#messenger-metadata}
- [ ] A messenger of its own, beside the one inside OrangeCat. {#messenger-standalone}

### Catbot: your bots in an app of their own {#catbot}

Catbot is the Cat, your own bots, the specialists of the other products, your groups and the people you write to, in one list and in an app of its own: in the browser at [orangecat.ch/catbot](https://orangecat.ch/catbot), on a phone's home screen, or downloaded for a computer from [orangecat.ch/download](https://orangecat.ch/download). It is the same account and the same conversations everywhere.

- [x] Catbot as its own app: one list of the Cat, your bots, the other products' bots, groups and people, with notifications. {#catbot-app}
- [x] A page for each bot: what it is for, what it may do, who can use it. {#catbot-bot-page}
- [x] An app for a computer, for Linux, Mac and Windows, that tells you when a bot is done or needs your yes, and updates itself. {#catbot-desktop}
- [x] The app on a computer signs in through the browser you already use, so Google, GitHub and a passkey work there as they do on the site. {#catbot-desktop-sign-in}
- [x] One chat frame for the Cat, a bot, another product's bot and a group, with speaking instead of typing in each. {#catbot-one-frame}
- [x] A group of bots: all answer in turn, or the one you name with "@"; Stop and "Try again" never store a message twice or lose an answer. {#catbot-groups}
- [x] Share a private bot by an invite link; whoever accepts talks to it in chats its owner cannot read. {#catbot-share}
- [x] Connect a tool server by signing in there, for the Cat and your bots; talk to the Cat or a bot from a program outside. {#catbot-connections}
- [x] From a bot's chat, one tap to watch its browser live and take the wheel. {#catbot-browser-view}
- [x] The look of a messenger: search and one "+" on top, the three you spoke to last as faces, a short row for everybody else, bubbles on both sides. {#catbot-look}
- [ ] A live spoken call with your own bot on your own xAI or OpenAI key: built, not yet tried with a paying key. {#catbot-live-call}
- [ ] Calls included in a paid plan, priced so that the plan pays for them. {#catbot-calls-plan}
- [ ] Installers signed with Apple and Microsoft, so Mac and Windows open them without asking. {#catbot-signing}
- [ ] Catbot in the phone stores. {#catbot-stores}

### The day, the list and the bot {#planner}

A calendar, a to-do list, tasks that take more than a day, and the bots that do the work, as one thing: whatever you say becomes an entry, a to-do or a task with an owner, and whoever finishes it tells you. The thinking, with what works and what does not: [the article](https://orangecat.ch/blog/the-day-the-list-and-the-bot).

- [x] A calendar of your own: month, week and list, in your time zone, added to by one typed or spoken line. {#planner-calendar}
- [x] A to-do list of your own; to-dos with a due day appear in the calendar. {#planner-todo}
- [x] The Cat and your bots read the calendar and the list, and write to them in code, whatever model answers. {#planner-bots}
- [x] "Your day" every morning, from the Cat in Messages and on Telegram. {#planner-your-day}
- [x] Your OrangeCat calendar on your phone through a private subscribe link. {#planner-feed}
- [x] Calendars linked from Google, Apple and Outlook, each shown by its own name ("Work", "Family") on the calendar and the to-do list. {#planner-linked}
- [x] What is coming up in your calendar offers the to-dos that get you ready for it, each due before the day; a tap keeps them, and a kept one can be handed to a bot. {#planner-prepare}
- [x] "Your day" names what is in your calendar three days ahead, with one link to get ready for it; the to-dos are made when you tap, never unasked, and kept ones go to a bot together. {#planner-prepare-unasked}
- [ ] The to-dos written ahead on your own AI key, so the morning message already lists them (the platform's free keys are spent only when you ask). {#planner-prepare-own-key}
- [x] A photo, a text file or a link on a to-do, through the same paperclip and microphone as Messages. {#planner-attachments}
- [ ] PDFs and other documents on a to-do, and files on calendar entries. {#planner-attachments-documents}
- [x] A to-do gets a time in one tap or one sentence: the next free slots before its deadline, from your calendar, and "hand to the Cat" beside them. {#planner-todo-to-time}
- [ ] A request that takes more than one answer becomes a task, owned by you or the bot, and "make this a task" on any message. {#planner-request-to-task}
- [ ] One list for to-dos, team tasks and Loki missions; a task can be handed to a bot or an agent, and its runs show on it. {#planner-one-list}
- [ ] Done means told: a finished task ticks itself off and whoever finished it writes to you in Messages. {#planner-done-told}
- [ ] Repeating jobs from a sentence ("every weekday at eight, my day and the weather"). {#planner-routines-from-chat}

### Events, end to end {#events}

Run a real night on OrangeCat — "electronic music night at Espresso Bar in Landquart on Friday" — from the first sentence to the last guest through the door, and pay the people who made it happen. The plan and how it was tested: `docs/features/events-end-to-end.md`.

- [x] One sentence to the Cat makes the whole event: on the map, music and vibe, crew wanted, priced in your currency. {#event-one-sentence}
- [x] Find what's on near you, on the page and through the Cat. {#events-nearby}
- [x] Times in the venue's own time zone, everywhere. {#event-time-zones}
- [x] Tickets with a QR code, checked in at the door. {#event-tickets}
- [x] A page for the place, listing what's on there, run by whoever runs the place. {#venue-pages}
- [x] The crew are people; the door crew check guests in. {#event-crew}
- [x] Pay the crew and refund tickets from the organizer's wallet, on the event's record. {#event-payouts}
- [x] Cover pictures: upload, find, generate, or the photo sent to the Cat. {#event-cover}
- [x] Guests without an account get a free ticket with just their name. {#event-rsvp-guests}
- [x] Guests without an account buy a paid ticket with their name and Bitcoin. {#event-paid-guests}
- [ ] Tickets paid with Twint, bank or PayPal (waits on "More rails"). {#event-fiat-tickets}

### The investor portal {#investor-rooms}

One link an investor can judge a project from, without a call or anyone's word: what it is, whether it is real and moving, why it exists, what it promised and delivered, the founder's story and the documents — generated from the product's own records wherever a system can count it. Each person gets their own link and the owner sees who opened what. Product plan: `docs/features/investor-portal.md`; decision: `docs/architecture/adr/ADR-0012-a-project-has-a-room-for-its-investors.md`.

- [x] A room on every project, one link per person, no account or password needed, links that can be switched off. {#room-links}
- [x] Who opened what — the room, the deck, each document — and a notice the first time each person opens it; link previews in chat apps are not counted. {#room-opens}
- [x] A product's own website as the door: its /investors page hands its visitors into the same room. {#room-door}
- [x] Evidence the room generates: key facts, weekly shipping pace from the public repository, what shipped, the roadmap and why the product exists — from the product's own records, each with its source. {#room-evidence}
- [x] A deck made in the room: a first draft generated from the room and the product's record (nothing invented), every slide editable, proof slides bound to live data, presented full screen, linkable per slide, printable to PDF. {#room-deck}
- [ ] Traction: people using the product, coming back and paying, from a public metrics endpoint each product serves. {#room-live-numbers}
- [ ] Questions in the room: a reader asks, the owner answers, everyone with a link sees the answer. {#room-questions}
- [ ] Investor updates: a dated feed in the room. {#room-updates}
- [ ] Documents uploaded to private storage, opened through expiring links. {#room-files}
- [ ] The room shows the project's investment offering, when it has one. {#room-offering}
- [ ] "Send Anna a link to the Heidi room" to the Cat. {#room-cat}
- [ ] The studio room: one link for every product, with the machine's own numbers. {#room-studio}

## Next

### Fund-to-build

Connect OrangeCat entities to Loki projects without forcing people to understand two internal systems.

- [x] Send any actionable OrangeCat entity to Loki with a signed, owner-approved handoff.
- [ ] Link a Loki project back to its public OrangeCat funding and promotion page.
- [ ] Let Loki propose a practical plan while the owner chooses what agents may execute.
- [ ] Show a read-only Bitcoin funding summary inside the linked Loki project.

### Metered Cat Credits as the paid token pool for builders

Loki's builders bring their own model key first; the paid pool behind "meter it" is OrangeCat's Cat Credits economics — tokens bought wholesale on our accounts and sold inside a plan, the way Cat Credits already price frontier models at provider cost plus forty percent. Cat Credits are priced today; the checkout stays deliberately shut until OrangeCat is a registered company.

- [x] Cat Credits priced on every route, from one source.
- [x] One server-side switch decides whether OrangeCat may charge at all, off by default.
- [ ] Token use from a Loki run recorded against the builder's credit balance.
- [ ] The checkout opens, once OrangeCat may legally take money. {#checkout-opens}
- [ ] Pro: frontier models fully managed by OrangeCat, with no keys and no setup. No date, and no price yet. {#pro}
- [ ] Billing in francs and euros, for what is owed to OrangeCat itself. Waits on a registered company and a bank. No date. {#fiat-billing}

## Later

### Partner payouts and client funding through OrangeCat rails

A partner paid for a café site, and a café owner funding the work, both settle through OrangeCat's Bitcoin rails. Who becomes a partner and what a partner is owed are Solon votes; the money moves here.

- [ ] A Loki partner receives a payout to their OrangeCat wallet when a client site ships.
- [ ] A client funds a Loki build from the project's public OrangeCat page.

### More rails and deeper coordination

Broaden only after the Bitcoin fund-to-build loop works reliably for ordinary users.

- [ ] Fiat rails such as Twint, watched and marked paid by OrangeCat: this needs bank, identity, reconciliation, and custody decisions and is not available now. Today a page can list Twint, PayPal or a bank account as a handle; such a payment happens outside OrangeCat and is never marked paid here. {#fiat-rails}
- [ ] Privacy coins, watched and marked paid by OrangeCat: they improve confidentiality but cannot provide the same public funding audit trail, and this is not available now. Today a page can list a Zcash or Monero address as a handle, settled outside OrangeCat. {#privacy-coins}
- [ ] Smart contracts may support escrow and milestone releases after disputes and oracle boundaries are designed. {#milestone-releases}
- [ ] Full Nostr identity, relay federation, and automatic funding-driven dispatch remain research, not current product claims.

## Shipped

### Public pages for every entity

Public pages for people, projects, groups, products, services, events, and other entities.

### Non-custodial Bitcoin payments

Non-custodial Bitcoin payments through Lightning, Lightning Address, NWC, and on-chain addresses.

### Public funding records

Public project funding records based on confirmed Bitcoin settlement.

### Human-approved Cat actions and the Loki identity bridge

Human-approved Cat actions and an identity bridge to Loki.
