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

## 3. Voice: what George wants, not a template

These are tastes, not a checklist (stated 2026-11-15: "don't be so
categorical"). Every piece should feel written for its subject, not stamped
from the same mould, and never like a machine wrote it. Vary the shape: one
piece opens on a scene, another on a number, another on a question; some are
short, some long; some have sections, some run straight through.

What holds across them:

- **Anyone can read it, and wants to.** Write for a curious person with no
  technical background, and make it interesting, even exciting: a reason to
  keep reading in every section. Easy is not enough; it has to be good.
- **Technical subjects stay technical, underneath.** When a piece is about how
  something works, the main text explains it in plain words, and the depth
  (files, functions, exact numbers, protocols) goes into closed sections the
  reader opens on purpose (3b). A non-technical piece needs none.
- **Concrete over abstract**: the real event, the real number from the code or
  the commits, never rounded up. Honest about limits and about what went wrong.
- **Plain, confident sentences.** No hype words, no exclamation marks, no emoji
  in prose. Metaphor where it earns its place, not by quota.
- **Pseudonymous**: never the founder's real name.
- **Signs a reader smells AI**, avoid them: every section the same length, a
  list of three everywhere, "not X but Y" on repeat, a summary that restates
  the headings, a closing line that sounds like a slogan.

## 3b. Depth on request

When a piece is technical, the depth goes into closed sections:

````md
```deep Under the hood: the grammar
Any markdown: paragraphs, tables, mermaid, code.
```
````

Both sites render that fence as a native `<details>` (Loki
`components/thoughts/DeepBlock.tsx`, OrangeCat `lib/longform/DeepBlock.tsx`).
The piece must read whole with every deep section closed. Use as many as the
subject needs; title them so a reader knows what is inside.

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

## 7. What George has said he wants (keep this list current)

- Accessible to anyone, most of all non-technical readers, and genuinely
  interesting and exciting to read; with the technical depth there for those
  who want it, behind "Under the hood" (2026-10-09, 2026-11-15).
- Pictures and visual aids. Not a diagram by rule; whatever helps the reader see.
- Flexibility: pieces should not all read alike, and none should read as if AI
  wrote it. These notes are taste, not a template (2026-11-15).
- Mobile first, scannable; long walls of text are what he complains about.
- Build in public: roadmap and changelog on every product, and the article is
  the narrative of what the records say. When something did not work, say so.
- Check the rendered page on a phone, diagrams included.
- Blog and marketing pages are products too: if the index buries the first
  post under filters, fix the index in the same PR.
