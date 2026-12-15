---
name: publish-article
description: Publish a studio article the way George wants it every time — where it goes, the voice, the frontmatter, the media rule, the checks, and how it reaches production. Use whenever asked to write, publish, or post an article, essay, blog post or announcement on OrangeCat, Loki, or another fleet site.
---

# Publish an article

The standing instructions for publishing, so nobody has to repeat them per
article. Voice is SSOT in `bitbaum/loki` → `docs/thoughts-style-guide.md`; the
programme is `docs/architecture/building-in-public-ssot.md` there. This skill
is the PROCEDURE and the per-site facts.

## 1. Where it goes

| Kind of piece                                                 | Site                                                                      | Path                               | Author line         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------- | ------------------- |
| Studio / ecosystem essay, economics, strategy, cross-product  | OrangeCat blog                                                            | `orangecat/content/blog/<slug>.md` | `Cato`              |
| Loki-specific: agents, execution, the feedback loop, terminal | Loki Thoughts                                                             | `loki/content/thoughts/<slug>.md`  | `Loki`              |
| Product-specific for another fleet site                       | that site's blog (evig `content/`, petvity admin blog, substrata `notes`) | per repo                           | the product's voice |
| A change that shipped                                         | that repo's `CHANGELOG.md` (root) — always, in the same PR                | —                                  | —                   |
| A plan                                                        | that repo's `ROADMAP.md` (root)                                           | —                                  | —                   |

Company voice is never user content: OrangeCat `/articles` is UGC and is not
where the studio publishes.

### George's own pieces are never posted by an agent

A piece in his own voice (an exploration, an opinion, anything that is not the
product announcing something) is a regular OrangeCat article by Cato, not a
blog post, and it reaches him as a **draft**: audience "Only me", then "Save as
a draft" on `/articles/new`, so it opens on the real reading page at `/articles/<slug>`
and nobody else can see it. He reads it there, changes it by saying what to
change (the microphone button on the reading page, aimed at what is on screen
or at the words he selects), and posts it himself. Give him the link to the
draft, not a published URL. Said 2026-12-15: "I assume that you don't just post
it, that I at least go and see the preview right before posting it."

Such a piece does not introduce a product or a name that has not been decided.

## 2. Frontmatter

OrangeCat blog (`src/lib/blog.ts` parses it; a post without `title` and
`date` is skipped silently):

```yaml
---
title: 'Title Case, Evocative, Not Clickbait'
excerpt: 'One or two sentences: what it says and why it matters. Used in the feed, previews and SEO.'
date: 'YYYY-MM-DD'
tags: ['Primary Topic', 'Content Type', 'Secondary Topic'] # reuse existing tags; check other posts
featured: false # at most ONE featured post at a time — unfeature the previous one
author: 'Cato'
published: true
---
```

Loki Thoughts: the block in `docs/thoughts-style-guide.md` (`summary`,
`excerpt`, `publishedAt`, `tags` comma-separated, `readingTimeMin`, `author: Loki`).

## 3. Voice and style

**Read first: `bitbaum/loki` → `docs/thoughts-style-guide.md`.** It is the one place for
how every product's articles are written; do not restate it here.

## 3b. Closed sections: how they are written

````md
```deep In simple terms: what a test run is
Plain words and an everyday comparison.
```

```deep Under the hood: the grammar
Any markdown: paragraphs, tables, mermaid, code.
```
````

Both sites render that fence as a native `<details>` (Loki
`components/thoughts/DeepBlock.tsx`, OrangeCat `lib/longform/DeepBlock.tsx`).
The piece must read whole with every one closed.

## 4. Pictures and visual aids

George wants pieces to be visual. Use what helps the reader see it: a
screenshot of the real product, a photo, an illustration, a diagram, a table, a
small chart. Not every piece needs a diagram, and a picture is not decoration:
each one should show something the words would take a paragraph to say.

- Screenshots: of the live product, at phone size, light or dark as the piece
  suits; committed under the site's public images, with alt text.
- Diagrams: ` ```mermaid ` renders on both sites (bip-kit `MermaidBlock`). On a
  phone a flowchart reads top-down (`TD`).
- Charts: a piece with numbers draws them in a ` ```chart ` block (writingkit's
  spec: JSON, or `title:` / `kind:` lines over a CSV table); OrangeCat draws it
  with `@bitbaum/chartkit` (`src/lib/longform/DeepBlock.tsx`, `LongformChart`).
- A lone YouTube/Vimeo URL on its own line embeds; nothing else is an iframe.

## 5. Before the PR

1. Read the last three posts on the target site so tags, tone and length
   match what is already there.
2. Every claim about the product is true on `main` today, or is written as a
   plan. Check the code when unsure.
3. Links resolve. Internal routes come from the site's routes config.
4. Run the repo's verify gate (OrangeCat: `pnpm run lint && pnpm run type-check`
   plus tests; Loki: `pnpm run verify`).
5. Render the page locally or in the build and look at it at 390px wide: no
   sideways scroll, the diagram is readable, the table does not overflow.
6. Add the post to `CHANGELOG.md` only if it announces a shipped change.

## 6. Shipping

Open a non-draft PR. Every fleet repo auto-merges a green PR and deploys it;
a merged PR is not live until the deploy has run — confirm the URL returns
200 and shows the post (OrangeCat: `https://orangecat.ch/blog/<slug>`, Loki:
`https://loki.orangecat.ch/thoughts/<slug>`). Report the live URL, not the PR.

## 7. A new standing taste

Add it to the style guide (section 3), not here.
