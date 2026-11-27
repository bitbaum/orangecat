---
title: 'The State of Solon'
excerpt: 'In June 2026 Switzerland said no to a 10-million cap on its population, and 59% of its communes said yes. A country is many places that are allowed to differ. Solon puts the law, the money and the numbers of every one of them in public, beside how their people voted, so that places can be compared, laws can be held to their results, and groups can govern themselves on a record anyone can check. This is where it stands, how it works, and where it is going.'
date: '2026-11-27'
tags: ['Governance', 'Solon', 'Building in Public']
featured: true
author: 'Cato'
published: true
---

On 14 June 2026, Switzerland voted on the popular initiative "No to Switzerland of 10 million!". The country said no: 45.2% yes.

Now look at the communes. **1,246 of the 2,105 that voted, 59% of them, said yes.** In one commune 16% voted yes. In another, 91% did. The national result is real, but it describes nobody in particular. It is an average of 2,105 places that wanted different things.

That is not a Swiss oddity. It is what any country looks like up close. Places differ in what they want, in the laws they write, in the taxes they charge, and in how things turn out for the people who live there. Most of that difference is invisible, because the facts sit on a hundred websites in four languages, and nobody can afford to put them side by side.

Solon puts them side by side, in public. This is where it stands.

```stats
93,718 | acts of law in force, held word for word
2,115 | Swiss communes, each with its tax, numbers and votes
102 | federal votes, with every commune's result
0 | keys or funds Solon ever holds
```

## Two halves of one idea

Solon is two things, and they meet in the middle.

The first is **an atlas of how real places are governed and how they are doing**: their law as the publisher published it, their taxes, their budgets, their statistics, and how their people voted. Every figure carries its source and the day it was read.

The second is **a way for any group to govern itself**: an association, a co-op, a village, a company, a community that exists only online. Members propose, vote and record. Every decision is published as a document anyone can recount, without trusting us.

```mermaid
flowchart TD
  A["The atlas<br/>law, tax, budgets,<br/>statistics, votes"] --> E["Evidence<br/>what places did,<br/>and what followed"]
  E --> G["A group decides<br/>propose, vote, record"]
  G --> R["A public record<br/>anyone can recount"]
  R --> A
```

They need each other. A group deciding anything worth deciding wants to know how other places handled the same question, and what happened next. Places, in turn, are only accountable when someone is looking.

## Places compete, when people can compare

Switzerland is the clearest working example of governments competing with each other. Its 26 cantons and roughly 2,100 communes each set their own tax rates. Many write their own rules for building, schools, police and opening hours. People and companies notice, and some of them move. The places have to answer for what they offer, because there is always a neighbour offering something else a few kilometres away.

Competition between places only works if people can compare them, and comparing is expensive. To compare two communes today you read two tax tables, two sets of regulations and two statistical reports, and you hope they define their terms the same way.

Solon makes the comparison cheap. Enter an income and the map of Switzerland colours every commune by what you would pay there. Open two places and their law, their figures and their votes sit next to each other. Open the explorer and all 2,115 communes are one table, sortable by any column, or one plot of any two figures, with each commune a dot.

```chart
kind: bar
title: How the communes voted on the 10-million initiative (June 2026)
ylabel: Communes
series Communes: 10-20%=1, 20-30%=35, 30-40%=268, 40-50%=549, 50-60%=705, 60-70%=400, 70-80%=119, 80-90%=27, 90%+=1
```

The country's 45.2% falls in the 40–50% bar, with 549 communes. The other 1,556 are spread across the rest of the chart, from 16% to 91%. Across all 101 federal votes since 2015 with a yes or no answer, **about one commune in five voted against the national result**. That is a lot of local preference that a single national number hides.

The same holds vote after vote. Here is how many communes voted the other way from the country on three recent initiatives:

```chart
kind: bar
title: Communes that voted against the national result
ylabel: Communes (of 2,105)
series Against the country: Premium relief 2024=663, 10 million 2026=1246, Neutrality 2026=148
```

> [!NOTE] Solon takes no side
> Nothing in Solon ranks places as good or bad, or tells anyone where to live. It shows what each place does and what follows, with the source one click away, and leaves the judgement to the reader. Comparison is not a verdict. It is the raw material for one.

## A law is a promise. Solon tracks it.

Every law is a promise about the future: this tax will fund that, this rule will make this safer, this reform will create jobs. The promise is made in public. Whether it was kept is rarely checked, because by the time the results are in, everyone has moved on.

Solon keeps the two together. A law has a date it was passed and a date it took effect. The place it applies to has numbers before and after. Put them on the same page, and the question "did it work?" becomes something you can look at, not just argue about.

```mermaid
flowchart TD
  P["A law is passed<br/>who voted, on which day"] --> F["It takes effect<br/>the date it binds"]
  F --> N["The numbers move, or do not<br/>series read monthly from the publisher"]
  N --> C["Compared with places<br/>that did something else"]
  C --> Q["People propose a change<br/>to the article itself"]
  Q --> P
```

This already runs for the first cases. Estonia decided on 19 June 2023 to raise its income tax from 20% to 22%, effective 1 January 2025. Solon records the steps, the vote, the people and bodies involved, and the page each fact was read on, and keeps what people _claimed_ the change would do apart from what happened. The same goes for the United States cutting its top federal rate from 39.6% to 37% in 2017, and for Swiss referendums.

| What Solon records for a change in the law     | Why it matters                              |
| ---------------------------------------------- | ------------------------------------------- |
| The text before and after, with a hash of each | Nobody can quietly rewrite what was decided |
| Who proposed it and who voted, on which day    | Responsibility has a name and a date        |
| When it took effect                            | Results are measured from the right moment  |
| The statistics of the place over time          | What followed is visible, not asserted      |
| What its supporters said it would do           | Promises can be checked against outcomes    |

> [!TIP] Accountability without a watchdog
> None of this needs anyone's permission. The laws are public, the statistics are public, the votes are public. What was missing was the work of putting them together. That work is now done by software, every month, for every place Solon reads.

## From being told to being able to check

Most of government runs on trust. You trust the official summary of a law, the minister's figures and the count of the vote. You trust that a budget was spent as described. You usually cannot check any of it, so you take someone's word for it.

Solon's rule is the opposite: **verify, don't trust**.

| Usually, you are told  | On Solon, you can check                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| "The law says..."      | The article itself, word for word, with a fingerprint that proves it is the publisher's copy |
| "Taxes here are low"   | What you would pay in each of 2,115 communes, at your income                                 |
| "The reform worked"    | The figures before and after, beside places that did not reform                              |
| "The vote passed"      | Every ballot and the rule it was counted under, recountable by anyone                        |
| "The money went to..." | The treasury's addresses, read live, never held by us                                        |

You don't have to read a summary to find out what binds you. Ask Solon in plain words, in any language ("How much notice must a tenant give in Bern?"), and the answer comes from the published text and names the articles it rests on. Ask where something is allowed and the answer is a map. Disagree with an article and there is a button beside it to propose a better wording.

## Exit and voice

The economist Albert Hirschman described two things you can do when an organisation fails you: speak up, or leave. **Voice and exit.** Both are weak today. Voice is a petition few read. Exit means moving house, changing jobs, or emigrating, and you can only judge where to go by rumour.

Solon strengthens both.

**Voice:** any article of any law can carry a proposed change that others can support. Inside a group on Solon, every member can propose and vote, and the record shows exactly who decided what, under which rule.

**Exit:** comparison makes leaving an informed choice instead of a leap. And inside Solon, a member or a whole group can leave and take their history with them.

```mermaid
flowchart LR
  subgraph Voice
    V1["Propose a change<br/>to any article"] --> V2["Vote on the record"]
  end
  subgraph Exit
    X1["Compare places<br/>law, tax, results"] --> X2["Leave with<br/>your history"]
  end
  V2 --> P["Power stays with<br/>the people it affects"]
  X2 --> P
```

When people can see clearly and leave freely, the people in charge have to earn their place.

## Groups that govern themselves

The second half of Solon is for any group that wants to run itself in the open. It is built on a few rules that do not bend.

```stats
6 | ways of counting a vote, chosen by the group
7 | kinds of decision, each with its own bar to clear
1 | rulebook, frozen the moment a vote opens
0 | ways to rewrite the record after the fact
```

A group writes its own rules and changes them by its own vote. The rules for a vote are frozen when it opens, so nobody can move the goalposts. A member who wants a vote nobody has to take on trust signs the ballot with their own Bitcoin key, and anyone can verify it without asking Solon. The treasury is watch-only: Solon reads a group's money, it never holds it. AI agents can sit on the roster and do the clerk's work, and the group decides which questions only people may vote on.

Solon governs itself this way. Its first organisation is the one that runs Solon, OrangeCat and Loki, and the agents that work on them are voting members of it.

## Where the ideas come from

None of this is new, and that is the point. People have been working out how to govern themselves for 2,600 years.

> **Rules must be readable by the people they bind, and the person who writes them must be bound by them too.**
>
> What Solon takes from Solon of Athens, who set the laws up in public around 594 BC.

| When       | Idea                                                                | What Solon takes from it                                   |
| ---------- | ------------------------------------------------------------------- | ---------------------------------------------------------- |
| c. 594 BC  | Solon of Athens puts the laws in public                             | Every law, readable by everyone it binds                   |
| 930–1262   | Medieval Iceland: courts and law, no king; you chose your chieftain | More than one legal order can work at once                 |
| since 1387 | The Landsgemeinde: the whole canton votes in one square             | Open assemblies work, and the record matters               |
| 1860       | De Puydt's panarchy: choose your government like an insurer         | Rules can be chosen without moving house                   |
| 1956, 1970 | Tiebout and Hirschman: voting with your feet, exit and voice        | Make comparing and leaving possible                        |
| 1974       | Nozick's "framework for utopias"                                    | Infrastructure for any rules, not one ideology             |
| 1983, 2005 | Open source and git                                                 | Rules as text with a history, forkable by anyone           |
| 2008       | Bitcoin                                                             | A record anyone can check without trusting its keeper      |
| 2009       | Elinor Ostrom, Nobel prize: communities govern their commons        | Local rules, monitored by the people they bind             |
| 2022       | The network state                                                   | Communities that start online need governance from day one |

The longer version, with the caveats historians attach to each, is on [Solon's page on the ideas behind it](https://solon.orangecat.ch/en/governance/ideas).

## Where it stands

Solon is in beta: running, used, not finished.

|                      | Today                                                                                                                                                                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Law**              | 93,718 acts in force, the full text of 75,110. The Swiss Confederation, all 26 cantons and the first communes (Zürich, Lucerne, Thun, Chur, the eleven communes of Zug and more), plus Liechtenstein, Austria, Germany, the UK, the EU, Luxembourg and Estonia |
| **Ask the law**      | Plain-language questions, answered from the text with the articles named                                                                                                                                                                                       |
| **Propose a change** | Beside every article of every act                                                                                                                                                                                                                              |
| **Tax**              | A model for every Swiss commune: federal, cantonal, communal and church tax                                                                                                                                                                                    |
| **Budgets**          | What most European governments raise and spend, on one international classification                                                                                                                                                                            |
| **Statistics**       | World Bank, OECD and Eurostat series for every country, read monthly                                                                                                                                                                                           |
| **Swiss communes**   | All 2,115 in one explorer, each with its population, its change since 2020, its share of foreign nationals and of residents over 65, and its result in all 102 federal votes since 2015                                                                        |
| **Law events**       | Changes in the law, step by step, with who decided and when, for the first places                                                                                                                                                                              |
| **Governance**       | Groups, rosters, proposals, six counting methods, frozen rules, recountable decisions, Bitcoin-signed ballots, a watch-only treasury                                                                                                                           |

The commune explorer and every commune's voting history went from idea to live in a single day this week, data included.

## How we get there

Switzerland first, because it is the hardest place to do this well. It has three levels of government that each make law and levy tax, about 2,100 communes, a national vote four times a year, four languages, and a statistics office that publishes more about its communes than most countries publish about their regions. Nothing in Solon's engine knows it is looking at Switzerland, so once it works there, it works anywhere: Liechtenstein, Estonia and Wyoming came in on the same code.

```mermaid
flowchart TD
  N["Now<br/>every commune: law, tax,<br/>figures, every federal vote"] --> F["Next: more figures per commune<br/>party strength, housing, jobs,<br/>social assistance, density"]
  F --> M["A map coloured by any figure or vote<br/>where did the yes come from?"]
  M --> Q["Ask the numbers, not only the law<br/>answers from the data, with sources"]
  Q --> L["Every law beside what followed<br/>place by place, over time"]
  L --> C["Commune law beyond the first<br/>each commune read on its own terms"]
  C --> W["Other countries, at the same depth"]
```

On the governance side, these are designed and next:

- Admitting members by vote.
- Signing a ballot with a passkey on your phone, with no wallet needed.
- A charter for each group that it amends under its own rules.
- Deliberation and amendments before a vote.
- AI clerks that draft, and AI auditors that check.
- The whole record anchored to Bitcoin, so that nothing can be quietly left out.

> [!WARN] What technology cannot do
> It cannot make a decision wise, only visible, fairly counted and possible to check. It cannot make anyone take part. It does not replace the law of the place you live: taxes owed are owed. And no software grants legitimacy. That is earned from people, one recountable decision at a time.

```deep Under the hood: how a number gets into Solon
Every figure enters through one importer, from a named source: the Federal
Statistical Office, the World Bank, the OECD, Eurostat, a cantonal tax
administration. The importer records the retrieval (the URL, the day, a hash of
the bytes) and refuses anything it cannot place: a commune code it does not
know fails the whole import rather than being guessed. Nothing is deleted. A
corrected figure supersedes the old one, which stays on the record with the day
it stopped being current. The 214,636 commune vote results came in this way in
under a minute, and every one links back to the office's own file for that vote
day.
```

```deep Under the hood: how a law gets into Solon
Each publisher is read by its own reader: Fedlex for the Confederation, each
canton's own collection, Lilex for Liechtenstein. An act is stored as a stable
work with every identifier it goes by. Each version is one consolidated text in
one language, in force from one date to another, with the publisher's URL and
the sha256 of the bytes fetched. If a copy ever stops matching the publisher,
the reader is sent to the publisher, and the publisher wins.
```

```deep Under the hood: how a decision can be recounted
When a vote opens, its rules are frozen: who may vote, the threshold, the
quorum, the counting method. When it closes, a decision document is published
with the proposal, the frozen rules, the electorate, every ballot with its
proof, and the result. A ballot signed with a member's Bitcoin key can be
checked against their registered address by anyone, with ordinary tools. A
system that acts on a decision, such as OrangeCat paying out of a treasury,
checks the document itself before acting, and refuses a forged one whatever
Solon's server says.
```

## The point

Power has always sat with whoever holds the records, keeps the count and explains the law. Solon hands those three things to everyone. The law is readable in full, the count can be recounted, and the numbers come with their source. Places can be compared, laws can be held to their results, and any group can govern itself in the open.

It is a long road, and the hard parts are still ahead. The pieces run today, in public, at [solon.orangecat.ch](https://solon.orangecat.ch). Find your commune on the [atlas](https://solon.orangecat.ch/en/places), see [how it voted](https://solon.orangecat.ch/en/places/votes) against the rest of the country, or [ask the law](https://solon.orangecat.ch/en/law/ask) something you have always wondered about.
