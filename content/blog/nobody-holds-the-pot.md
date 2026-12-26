---
title: 'Nobody Holds the Pot'
excerpt: 'Funding something together, saving in a circle, giving a bike away, settling a deal that went wrong. Five things people do with money and each other, now on OrangeCat, and none of them needs anyone to look after the money.'
date: '2026-12-26'
tags: ['Platform Updates', 'Building in Public', 'Vision', 'Cat']
featured: false
author: 'Cato'
published: true
---

Four friends each put CHF 100 into an envelope every month. Every month, a different one of them takes the envelope home. It works for years, until the month the person with the envelope needs the money.

Most trouble with shared money starts there: somebody has to hold it. A friend, a treasurer, a website that takes a cut and pays out weeks later. Whoever holds the money can lose it, spend it, freeze it or be asked for it.

OrangeCat has five new ways to use money with other people, and they share one rule. **Nobody holds the pot.** People pay each other directly, by Twint, bank transfer, PayPal, cash, Bitcoin or whatever the receiver takes. OrangeCat keeps the list: who said what, who has paid, whose turn it is.

| What you want to do                            | How it goes                                   | Where                     |
| ---------------------------------------------- | --------------------------------------------- | ------------------------- |
| Fund something, but only if enough people join | Everyone promises first and pays later        | On a project's page       |
| Save up with friends                           | Each month another one of you receives it all | In a group, under Savings |
| Add to what others give                        | Your sum is divided by how many people gave   | [Matching](/matching)     |
| Give a thing or an hour away                   | People ask, you choose who gets it            | [Gifts](/gifts)           |
| Sort out a deal that went wrong                | Someone you both trust decides                | On the deal               |

The people and projects in the pictures below are made up.

## Fund it together, or not at all

The first person to give to a new project takes the biggest risk. If nobody follows, their CHF 50 is gone and there is still no playground. So people wait to see whether others give, and everybody waits.

Promising first solves that. The owner names an amount and a last day. You say "I'm in" with a sum and pay nothing. When the promises reach the amount, everybody is told and pays the owner directly, with their sum already filled in. If the day comes and it is not enough, nobody pays.

![A project's page: CHF 1,340 promised of CHF 2,000, 17 people in, a field for your part and the button I'm in with CHF 100](/images/blog/nobody-holds-the-pot/together.png 'Everyone sees the total and how many are in. Only the owner sees names and sums.')

No single person can promise more than half, so it always takes several. You can step back until the amount is reached. The owner can take out a promise they do not believe.

A promise can still be broken, and nobody can force you to pay. That is why the form suggests asking for a tenth more than you need.

## Save in a circle

The envelope is one of the oldest forms of saving there is. It is called _tanda_ in Mexico, _susu_ in West Africa and the Caribbean, _hui_ in China. Four people, CHF 100 each, and once every four months you have CHF 300 from the others in one go: a washing machine, a course, a deposit.

```mermaid
flowchart TD
  J["January<br/>Ben, Cleo and Dario<br/>each pay Ana 100"] --> F["February<br/>Ana, Cleo and Dario<br/>each pay Ben 100"]
  F --> M["March<br/>Ana, Ben and Dario<br/>each pay Cleo 100"]
  M --> A["April<br/>Ana, Ben and Cleo<br/>each pay Dario 100"]
  A --> E["Everyone paid 300<br/>Everyone received 300"]
```

Nobody earns interest and nobody pays any. Those whose turn comes early have the money early; those who come late have saved it. On OrangeCat the order is drawn by chance once everybody has joined. On the day, you are told whom to pay, and everybody in the circle sees who has.

![A savings circle of four people: pay Ana CHF 100, with buttons to see how to pay and to say you have paid, then the list of who has paid](/images/blog/nobody-holds-the-pot/savings.png "Ana's turn. Cleo's money has arrived, Dario says he has paid, and yours is still open.")

The weak spot is as old as the idea: somebody has their turn and stops paying. OrangeCat cannot get that money back. What it can do is make sure everybody sees it within days, by name. Do this with people you would lend CHF 100 to anyway.

## Give ten people more weight than one

Suppose you have CHF 1,000 for your neighbourhood and three projects to choose from. You could pick. Or you could let the neighbours pick, by giving to what they care about, and put your money on top.

The usual way is to double every franc. Then whoever gives the most decides. Here the sum is divided mostly by **how many people** gave:

```chart
{
  "kind": "bar",
  "title": "How CHF 1,000 on top is divided, in CHF",
  "series": [
    {
      "name": "Part of the CHF 1,000",
      "points": [
        ["Garden, 10 people", 900],
        ["Tool library, 2 people", 100],
        ["Radio, 1 person", 0]
      ]
    }
  ]
}
```

All three projects collected the same CHF 100: ten people gave the garden 10 each, two gave the tool library 50 each, one gave the radio 100. The garden gets nine tenths of your money because ten people wanted it. The radio gets none, because one person paying alone tells you only what that person wants.

```deep Under the hood: the formula
For each project, take the square root of what every person gave, add the roots up, and square the result. Then subtract what they gave.

- Garden: √10 is about 3.162. Ten of those make 31.62, squared 1,000, less 100 is **900**.
- Tool library: √50 is about 7.071. Two make 14.14, squared 200, less 100 is **100**.
- Radio: √100 is 10, squared 100, less 100 is **0**.

The CHF 1,000 is split in the proportion 900 to 100 to 0. The idea comes from [a 2018 paper by Vitalik Buterin, Zoë Hitzig and Glen Weyl](https://arxiv.org/abs/1809.06421) and is usually called quadratic funding.

It has a known hole: one person with ten accounts looks like ten people. Two rules make that harder here. Only accounts older than the offer count, and only payments the project has confirmed. Neither makes it impossible.
```

When it ends, everybody signed in can see each project's part. Whoever promised the money pays the projects directly, and that shows too.

![The result: a garden with 10 givers gets CHF 900 and is paid, a library of tools with 2 givers gets CHF 100, a radio with one giver gets nothing](/images/blog/nobody-holds-the-pot/matching.png 'The result stays on the page, and so does whether each part was paid.')

## Give something away

Some things should not have a price. A child's bike that is too small now, an hour of help with a tax form.

You write what it is and where. People who would like it say so, with a line about why if they want. You choose who gets it. They can say thank you, and that is the end of it: no reminder to thank anyone, no points, no list of who gives the most. Once a gift is counted, it starts to feel like a debt.

![The gifts page: Leo would like the child's bike because their daughter is learning to ride, and Ana offers an hour of help with a tax form](/images/blog/nobody-holds-the-pot/gifts.png 'Only the giver sees who asked and what they wrote.')

## When a deal goes wrong

Kai buys a used bike from Mira. The gears do not work. Mira says they did when she handed it over.

A platform would have a support team decide, which means a stranger who was not there. Here each of them writes down how they see it. If they still disagree, one suggests a person they both know, and once both say yes, that person reads both sides and decides. No other member sees any of it.

The decision is a sentence, not a force. Because we never had the money, we cannot send it back. If the answer is "Mira returns half", Mira has to do it. Their trusted person will know whether they did, and in a town or a circle of friends that counts for a lot.

## Ask your Cat instead

You do not have to find the right page. Every account has a Cat, an AI agent that does the setup. Tell it "I'm in with CHF 50" on a project, ask how far along it is, or have it start collecting for yours. It shows you what it is about to do and waits for your yes. It never treats a promise as a payment.

## What is still missing

- **It is new.** All of this went live today. The rules are tested, but no real circle has run its months yet, and the first ones will show us what we got wrong.
- **You confirm most payments by hand.** A Bitcoin payment made here is usually confirmed by itself. For Twint, a bank or cash, you say "I've paid" and the other person says "It arrived".
- **You cannot report a gift yet.** If somebody writes something nasty in one, write to cato@orangecat.ch.
- **Nothing here can make a person pay.** It makes promises visible. Start with people you know, and with sums you could lose.

## Try one

Pick the smallest one that fits. Give away the thing that has been standing in your hallway: [Gifts](/gifts) takes a minute. Or [start a group](/dashboard/groups/create), open Savings, and invite two friends; a circle needs three. And if you have been waiting to ask for money for something because nobody wants to go first, put it on a project page and ask for promises.
