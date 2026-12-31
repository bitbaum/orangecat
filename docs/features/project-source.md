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
2. The platform's AI compares it with the title, the description and the current
   status, and proposes new text. The source reaches the model as quoted data.
3. Code checks the proposal. A text that is too long, or that holds a number, a web
   address or an e-mail address found neither in the source nor on the page, is
   left out, and the owner is told. A quotation is shown only when the source
   contains it. Facts written in words are not checked by code: that is what the
   owner's look is for.
4. The owner sees old beside new and chooses for each text. Only then is anything
   saved, by the same rules as the form.

If no model answers, the page says so. It never reads as "nothing needs changing".

## Confirmed, and maybe out of date

`project_source_checks` holds one row per project, written only by the server:
the fingerprint (SHA-256 of the text) and time of the last reading, and of the
last confirmation. The text of the source is not kept. When the two fingerprints
differ, the page says it may be out of date. Changing the source starts again as
unconfirmed.

A look happens when the owner presses the button (10 an hour). Since 2026-12-31
the source is also read again, without a model, when the owner opens Home or the
project: at most once a day, and only once the page was confirmed
(`src/domain/projects/source-reread.ts`). A change then stands on Home's "Needs
you" list. See [Needs you](needs-you.md).

## Where it lives

- `src/lib/source-sync/`: reading, fingerprint, comparing. Free of OrangeCat's own
  types, so it can become a shared package.
- `src/config/project-source.ts`: which texts may be proposed.
- `src/domain/projects/source.ts`: who may, what is stored, saving. Asks no model.
- `src/domain/projects/source-compare.ts` and `source-readers.ts`: reading and
  proposing.
- `/api/projects/[id]/source`: GET the standing, PUT save and confirm.
  `/api/projects/[id]/source/compare`: POST, the only one that asks a model.

Covered by `__tests__/unit/source-sync`, `__tests__/unit/domain/project-source.test.ts`
and `__tests__/unit/components/project/project-source.test.tsx`.
