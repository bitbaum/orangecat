Last verified: 2026-12-31

# A project's source

A project can name the place where its facts are kept: a public GitHub
repository, a website or a Loki project. The owner enters it on the form
(`source_url`), and it stands on the project's page as a link.

## Update from source

The owner sees a button of that name under the link.

1. The server reads the source. GitHub through its API, and only when the
   repository says it is public. A Loki project through the public fleet map. Any
   other address as a web page. Every request goes through the pinned fetch, which
   refuses private addresses, also after a redirect.
2. When the project also has a website (`website_url`) at another address, that
   is read too, and the two together are the facts. A README of two sentences is
   not all that is known about a project whose website says the rest. If the
   website does not answer, the source is compared alone and the page says so.
3. The platform's AI compares them with the title, the description and the
   current status, and proposes new text. What was read reaches the model as
   quoted data, each part with its name, 8,000 characters in all.
4. Code decides what is offered (`propose` of `@bitbaum/bip-kit/source`):
   - **Not shown by the source: left out, and the owner is told.** A text that is
     too long, or that holds a number, a web address, an e-mail address or a
     program-style name (`like_this`) found neither in what was read nor on the
     page.
   - **Brings nothing: not offered.** A proposal is counted in the words that
     carry meaning (the package's `weigh`). One that holds no word the
     page lacks and the source shows only removes or rewords. The page then says
     "Nothing in the source contradicts your text." and the owner can confirm.
   - **A thinner text for a fuller one: left out, and the owner is told.** A
     proposal that loses more than two of the page's words for each word it brings
     from the source.
   - **Offered** when the source contradicts the page or holds something new: a
     release, a changed status, a description where there was none.
5. Each offered text says where it comes from, worked out by code: the part of
   what was read ("the repository's README", "tlonix.com") that holds the model's
   quotation, or, when the quotation is not there, the part that shows most of the
   new words. The quotation is shown only when that part contains it.
6. Each offered text names the sentences of the owner's own text it no longer
   says: "The suggestion leaves out things your text says. Check before you take
   it."
7. The owner sees old beside new and chooses for each text. Only then is anything
   saved, by the same rules as the form.

Nothing a model writes about its own work reaches the page. On the first real use
(2026-12-31) a note for the program stood under a proposal: "Description contains
facts not in source_text." The model is no longer asked for a reason, and what the
owner reads under a proposal is the page's own words, words found in the source,
and sentences of their own text. `__tests__/unit/components/project/project-source.test.tsx`
holds every string of the panel to that.

Facts written in words are not checked by code: that is what the owner's look is
for. If no model answers, the page says so. It never reads as "nothing needs
changing".

## Confirmed, and maybe out of date

`project_source_checks` holds one row per project, written only by the server:
the fingerprint (SHA-256 of the text) and time of the last reading, and of the
last confirmation. The text of the source is not kept. When the two fingerprints
differ, the page says it may be out of date. Changing the source starts again as
unconfirmed.

The fingerprint is of everything that was read: the source, and the website with
it. A change on either is a change. A project confirmed before its website was
read with it (2026-12-31) therefore reads as changed once. When the website does
not answer at the daily reading, nothing is concluded that day, unless the page
was confirmed without the website too: a website having a bad day is not a
changed source.

A look happens when the owner presses the button (10 an hour). Since 2026-12-31
the source is also read again, without a model, when the owner opens Home or the
project: at most once a day, and only once the page was confirmed
(`src/domain/projects/source-reread.ts`). A change then stands on Home's "Needs
you" list. See [Needs you](needs-you.md).

## Where it lives

- `@bitbaum/bip-kit/source` and `@bitbaum/bip-kit/source/server` (the bip-kit
  package in bitbaum/kits): reading, fingerprint, comparing, and the tests of
  those rules. Written here first and moved there on 2026-12-31, so that other
  products use the same. A change to the rules is made in the package and
  released.
- `src/config/project-source.ts`: which texts may be proposed.
- `src/domain/projects/source.ts`: who may, what is stored, saving. Asks no model.
- `src/domain/projects/source-compare.ts` and `source-readers.ts`: reading and
  proposing, with OrangeCat's pinned fetch and the platform's models handed to
  the package.
- `/api/projects/[id]/source`: GET the standing, PUT save and confirm.
  `/api/projects/[id]/source/compare`: POST, the only one that asks a model.

Covered by `__tests__/unit/domain/project-source.test.ts`,
`__tests__/unit/needs-you/around-the-list.test.ts` and
`__tests__/unit/components/project/project-source.test.tsx` here, and by the
package's own `test/source.test.js`.
