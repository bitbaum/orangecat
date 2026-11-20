# ADR-0016: A Generic Core and Specialised Edges

Date: 2026-11-20
Status: Proposed
Builds on: [ADR-0009](ADR-0009-one-account-for-every-door.md) (one account),
[ADR-0011](ADR-0011-the-main-thing-holds-its-parts.md) (parts of a whole),
[ADR-0014](ADR-0014-a-person-holds-more-than-one-name.md) (heteronyms)

## Context

The question, as it was asked: a lawyer, a legal assistant and a doctor are on
OrangeCat. So are Causius (legal) and Diplodoctor (medical). OrangeCat is
generic; Causius and Diplodoctor are not. How should the two meet, and where
does each fact live?

Three things surfaced while setting up bitbaum on OrangeCat (2026-11-20), and
each is the same question in a smaller form:

1. **Places are typed by hand.** Creating the bitbaum organization asked for
   `CH` / `Zürich` / `Zürich` as free text. `groups.country_code` is ISO
   3166-1, but `region` and `locality` are free text with generated
   lower-case keys
   (`20260928120000_groups_are_collective_kinds_with_a_place.sql`). Meanwhile
   `@bitbaum/geo-kit` already states the ownership: _"Solon is the
   authoritative owner of public places"_; OrangeCat owns private residence
   and account data. Two apps, two answers to "which place is this", and
   nothing joins them.
2. **Products and the organization that makes them are unrelated.** Solon,
   Loki, Heidi and OrangeCat are projects owned by Cato's person actor;
   bitbaum is an organization. A new project can already be created _for_ an
   organization (`src/components/create/owner.ts`: `me | group | someone
else`), but an existing project cannot move to one, and an organization's
   page shows no projects.
3. **Specialised apps know things OrangeCat cannot check.** Whether someone is
   a licensed doctor or a lawyer admitted in a canton is knowable to the app
   that works in that field, not to a generic economy. There is no way today
   for that knowledge to appear on a profile.

## Decision

**OrangeCat stays generic. Every specialised app plugs into it through the
same three seams: one account, place codes, and credentials. Domain data
never crosses.**

### D1. Each kind of fact has exactly one owner

| Fact                                                             | Owner                                                |
| ---------------------------------------------------------------- | ---------------------------------------------------- |
| Who: people, heteronyms, organizations; money, reviews, messages | OrangeCat                                            |
| Public places and jurisdictions; which law applies where         | Solon (contract: `@bitbaum/geo-kit`)                 |
| Building sites and apps                                          | Loki                                                 |
| Domain work: a case, a diagnosis, a lesson                       | the specialised app (Causius, Diplodoctor, Heidi, …) |
| Shared code                                                      | the kits monorepo (`bitbaum/kits`)                   |

A second copy of any row in this table is a defect, not a cache.

### D2. The person is generic; the work is specialised

A doctor is one person everywhere: she signs in to Diplodoctor with
OrangeCat (ADR-0009), under whichever of her names she chooses (ADR-0014).
Her profile, listed services, prices, payments, reviews and messages live in
OrangeCat, because they are the same for a doctor, a baker and a lawyer.

**Patient records, case files and anything sensitive stay in the specialised
app** and are never written to OrangeCat. What flows back is only what the
person chooses to make public: an article, a service listing, a credential
(D4). OrangeCat does not grow a medical or legal mode, and there is no
"OrangeCat for doctors".

### D3. Places are codes from Solon's register, not text

Every place field in OrangeCat (organizations first, then projects and
profiles) becomes a picker over Solon's published register, and stores the
register's code. The label shown is the register's, in the reader's
language. Free text remains only as "not in the register yet", and such a
row is a proposal to Solon, not a second place.

Consequences: "Zurich", "Zürich" and "ZH" can no longer be three places; a
credential's jurisdiction (D4) and a group's place are comparable; Solon can
say which law applies to a thing on OrangeCat without a mapping table.

### D4. Credentials: a generic attribute issued by the app that can check it

A credential is a statement about a profile, made by an issuer:

```
subject   — the OrangeCat actor it is about
claim     — what kind ("licensed physician", "admitted to the bar")
place     — a Solon register code, when the claim is territorial
issuer    — the app that verified it (Diplodoctor, Causius), by its OAuth client
evidence  — what the issuer checked, kept by the issuer, not by OrangeCat
validity  — issued, expires, revoked
```

OrangeCat stores and shows the statement ("verified by Diplodoctor") and
does not judge it. Only a registered app may issue, only about a person who
signed in to it and agreed, and the person can hide or remove any credential
on their profile. An issuer that is wrong is fixed by revoking at the issuer.

A credential follows the name it was issued to: a credential issued to a
heteronym is not visible on, and cannot be joined to, its holder's other
names (ADR-0014 D2).

### D5. Organizations own their products

- A project's owner may be an organization (already true at creation).
- An existing project can **move** to an organization its owner runs, or to
  another of the owner's names. The move is one action with a confirmation,
  recorded on the project's timeline; money already received stays where it
  was received.
- An organization's page lists the projects it owns.
- A contribution to a product (a feature, a translation, a site) is a
  **part** of that product, as ADR-0011 defines parts; no new concept.

### D6. A new specialised app adds nothing to OrangeCat's model

A new field (accountants, architects, schools) plugs in through D2–D4 and is
done. If it needs OrangeCat to learn its vocabulary, the boundary has been
drawn in the wrong place, and that is the signal to stop.

## Build order

1. **D5 move + organization page lists its projects.** Smallest; unblocks
   putting Solon, Loki, Heidi and OrangeCat under bitbaum.
2. **D3 for organizations.** Read the register through `@bitbaum/geo-kit`;
   backfill existing rows by matching country/region/locality keys, leaving
   unmatched ones as text.
3. **D4 credentials**, first issuer Diplodoctor or Causius, whichever has a
   verification source ready.
4. D3 for projects and profiles.

## Alternatives considered

- **Domain modes inside OrangeCat** (a "doctor profile", a "lawyer
  profile"). Rejected: every field would teach OrangeCat a vocabulary it
  cannot verify, and sensitive data would drift into a public product.
- **Each app keeps its own places.** Rejected: it is the current state, and
  it already produced two answers to "which place".
- **Credentials as free-text badges a person types.** Rejected: a claim
  nobody checked is an advertisement, and reads like a verification.

## Open questions

- Which verification source each first issuer uses (professional registers
  differ by canton and country).
- Whether credentials should also be exportable in a portable format, so a
  person can carry them to a service that is not ours.
