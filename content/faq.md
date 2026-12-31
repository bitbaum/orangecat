---
title: Frequently Asked Questions
---

<!--
  The questions and answers at /faq. `# Section`, `## Question`, then the
  answer as ordinary markdown until the next heading. {{CAT_FREE_DAILY_LIMIT}}
  {{CAT_CREDITS_MARKUP_LABEL}}, {{CAT_BEYOND_FREE}} and {{CAT_ROUTES}} are filled
  in from src/config/cat-plans.ts, so the numbers cannot drift from what Cat
  actually allows, and Cat Credits are offered here only while /pricing sells
  them.
  {{ENTITY_VISIBILITY_SUMMARY}} comes from src/config/public-visibility.ts, the
  same words /docs shows.
-->

# About OrangeCat

## What is OrangeCat?

OrangeCat is your AI economic agent — a platform that lets any person, pseudonym, or organization participate in the full spectrum of economic activity: exchange goods and services, fund projects, lend money, invest, and coordinate together. You are paid directly: in Bitcoin, or by the apps, banks and cash people already use.

## Who is OrangeCat for?

Anyone who wants to participate in economic activity without gatekeepers. Creators selling their work, researchers seeking funding, communities pooling resources, borrowers and lenders connecting directly, organizations making collective decisions — if you want to exchange value with anyone in the world, OrangeCat is for you.

## Is OrangeCat free to use?

Yes. Creating a profile and using the platform is free, and OrangeCat does not take a cut of any payment — you send and receive directly. Cat, the AI agent, gives you {{CAT_FREE_DAILY_LIMIT}} free messages a day; {{CAT_BEYOND_FREE}}. See "How Cat runs" for what each of those costs and means.

## What powers Cat, and who pays for it?

{{CAT_ROUTES}} "How Cat runs" explains the trade-offs of each — including what local models are bad at.

## Do I need to use my real name?

No. OrangeCat is pseudonymous by default. You can participate fully — sell, fund, lend, invest — under any identity you choose. Real-name verification is opt-in only, never required.

# Your Cat (AI Agent)

## What is "My Cat"?

"My Cat" is your personal AI economic agent. It understands your context — your projects, services, goals — and acts on your behalf. You can ask it to create projects, draft product listings, find investment opportunities, compose messages, and much more, all in plain language.

## What can the Cat do for me?

Your Cat can:

- Create and manage your economic entities (projects, products, services, causes, loans, investments)
- Draft descriptions, milestones, and terms in your voice
- Search the platform to find relevant opportunities, backers, or collaborators
- Send messages and coordinate with others on your behalf
- Provide context-aware suggestions based on your goals
- Help you understand your funding progress and next steps

## How do I talk to my Cat?

Open the Cat panel from your dashboard (the chat icon in the bottom right). Just type naturally — "Create a project for my open-source library with a 0.1 BTC goal" or "Help me write a description for my consulting service." The Cat understands context and will walk you through anything it needs.

## What is Catbot?

Catbot is where you talk to the Cat, to bots you make yourself, to the specialist bots of the other products and to people, all in one list at [orangecat.ch/catbot](/catbot). You give a bot a job in a sentence, switch on what it may do, and write to it like to a person. Put several bots in a group and they answer in turn, or name one with "@". It is the same account as the rest of OrangeCat.

## Can I have Catbot as an app?

Yes. For a computer, download it at [orangecat.ch/download](/download) for Linux, Mac or Windows: it opens in a window of its own, tells you when a bot is done, needs your yes or somebody writes, and updates itself. You sign in through the browser you already use, so Google, GitHub or a passkey work as they do on the site. On a phone, open Catbot in the browser and add it to the home screen. It is not in the phone stores yet, and Mac and Windows ask once before opening it because it is not yet signed with them.

## Is the Cat reading all my data?

The Cat only accesses data you have authorized it to see — your own entities, public profiles you interact with, and conversations you start. It does not access other users' private data. You remain in control, action by action: each thing the Cat can do is set to off, ask first, or automatic, and you can change it in your Cat's permissions. As it comes, the Cat does these at once when you ask: {{CAT_ACTS_WITHOUT_ASKING}}. Everything else it prepares and waits for your confirmation. Anything that moves money (a payment, an investment, a loan) can never be set to automatic.

# Economic Activity

## What kinds of economic activity can I do on OrangeCat?

The full economic spectrum:

- **Exchange** — Sell products (physical or digital) and services
- **Fund** — Launch projects with a goal and public updates, or causes for outright giving
- **Lend** — Offer or take peer-to-peer loans with custom terms
- **Invest** — Equity-style or revenue-share investing without intermediaries
- **Research** — Decentralized science funding and collaboration
- **Coordinate** — Form groups with shared treasuries and collective decision-making

## How do projects work?

A project is a way to raise money for a goal. You set the goal and say what the money is for, and backers pay you directly. You post updates, an update can mark a milestone reached, and supporters can follow your progress. A project has no separate list of milestones to fill in, and money is not held back until one is reached: releasing money milestone by milestone is [on the roadmap](/roadmap#step-milestone-releases), not built. The Cat can help you plan the steps and write the description.

## What is the difference between a project and a cause?

Projects have a goal and updates — backers expect progress reports and deliverables. Causes are no-strings funding for meaningful purposes — community support, education, environment, or any cause where the act of giving is the goal itself. Both are paid directly, by any way the owner lists.

## How do loans work?

Loans connect borrowers and lenders directly. You set the amount, interest rate (or zero for interest-free), repayment schedule, and any collateral terms. OrangeCat records the agreement and tracks repayments. There is no bank in the middle — the agreement is between the two parties.

# Payments & Bitcoin

## Do I need Bitcoin to use OrangeCat?

No. List the ways you want to be paid: Twint, PayPal, a bank transfer, cash and many more, and Bitcoin or Lightning if you like. The person paying picks one of them. [Every way to pay](/ways-to-pay) says what each one is and how to start.

## What is the Lightning Network?

The Lightning Network is a payment layer built on top of Bitcoin. It enables near-instant transactions with fees of a fraction of a cent — far cheaper and faster than on-chain Bitcoin. Think of it as Bitcoin's payment rails for everyday transactions. Once you connect a Lightning-capable wallet, your username becomes a Lightning address (e.g. yourname@orangecat.ch) people can pay you at.

## How do I know when somebody is waiting for me?

Home has one list, "Needs you": a payment somebody says they made and you have not confirmed, a message you have not answered, a paid order you have not sent, a booking request, an event or a booking coming up. Each line has the one button that settles it. The same things are counted on the bell, and your Cat names them in its morning message.

When money or a person is waiting you also get one email, and one reminder if it still waits. After that there are no more emails about it. The day before an event or a booking of yours there is a reminder too. You switch each of these off in Settings, under Notifications.

## Does OrangeCat hold my money?

No, never. A payment goes from the person paying straight to you, in the app, bank or wallet you listed. OrangeCat keeps a note that it happened, not the money.

## What currencies are displayed?

You can choose your preferred display currency (CHF, USD, EUR, GBP, or Bitcoin) in your profile settings. An amount is stored in the currency it was entered in: a goal of CHF 2,500 stays CHF 2,500, and a Bitcoin payment is recorded in bitcoin. For display, amounts are converted to your currency using live exchange rates.

# Groups & Governance

## What are Groups?

Groups are organizations on OrangeCat with a shared identity, treasury, and governance. A group can have members with different roles, propose and vote on decisions, manage shared funds, and run economic activities collectively. Think DAOs, cooperatives, clubs, or any collective that needs to coordinate.

## What is a Circle?

Circles are lighter-weight communities — less formal than groups, more suited for interest communities, study groups, or loose collaborations. Circles can share a space for discussion and coordination without the full governance machinery of a Group.

## What does "fund together, or not at all" mean?

A project's owner names an amount and a day. People say what they would give. Nobody pays while it is open. If the promises reach the amount, each person is told and pays the owner directly; if they do not, nobody pays anything. A promise is a promise: OrangeCat cannot charge you for it.

## How does a savings circle work?

Each member pays the same sum every week or month, and each time another member receives all of it. The turns are drawn by chance when the circle starts. You pay each other directly and everyone in the circle sees who has paid. If somebody has had their turn and stops paying, we cannot get the money back, so join only with people you know and trust.

## How is a matching sum divided?

Somebody promises a sum on top for a few projects. Each project's part depends on how many people gave to it, more than on how much: ten people who give 10 count for more than one who gives 100. A project needs at least two people to get a part. The one who promised pays each project directly, and everyone can see whether they did.

## What if a deal goes wrong?

Under Deals, "Something went wrong?" lets each side say what happened. If you do not agree, you can both choose one person to decide. They read both sides only after you have both said yes to them. OrangeCat cannot take money back; what they decide is for the two of you to do.

# Privacy & Security

## Who can see my activity?

You control visibility. {{ENTITY_VISIBILITY_SUMMARY}} Your profile information is also configurable. Pseudonymous use means you can be fully public without revealing your real identity.

## How is my data protected?

All data is stored in a PostgreSQL database with row-level security — meaning queries are enforced at the database level so one user cannot access another's private data. Authentication is handled by Supabase Auth with industry-standard practices. Passwords are hashed and never stored in plaintext.

## Can I delete my account?

Yes. You can delete your account from Settings. Deletion removes your profile and private data. Public transaction records (for transparency and audit purposes) may be anonymized rather than deleted, as they form part of a shared ledger of economic activity.
