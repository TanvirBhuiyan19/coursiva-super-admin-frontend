# Legal documents

Types: `src/features/legal/types.ts` · Mock: `src/features/legal/mock.ts` · Tests: `src/features/legal/legal.test.tsx`,
`src/features/legal/diff.test.ts`, `src/features/legal/editor/markdown.test.ts`

Design: `backend-golang/docs/legal-pages.md`. Served by Go `internal/modules/legal` (console handlers) and `internal/legal`
(store, renderer, shared registry).

Screens:

- **Website → Legal pages** (`/website/legal`): coursiva.com's documents (`#legal-platform`), the legal profile
  (`#legal-profile`, fields `#legal-profile-<key>`, dots and underscores as hyphens) and signup acceptance records
  (`#legal-acceptances`; URL params `legalDoc`, `legalQ`, `legalPage`).
- **Governance → Policies & terms → Legal** (`/governance/policies?section=legal`): the school templates
  (`#legal-templates`).
- The editor **`/governance/legal/{scope}/{key}`** (cards `#legal-checklist`, `#legal-preview`, `#legal-history`). The
  sidebar highlights the list the document belongs to: Website → Legal pages for `platform`, Governance → Policies &
  terms for `template`. `/governance/legal` alone redirects to Website → Legal pages.

> Templates are a starting point, not legal advice. Both the section and the editor say so.

**Permissions.** Reads (including the preview) need `governance.view`; writes need `governance.manage`. Audit entries are
written server-side, category `Tenants` (as the Go console handlers do).

## Scopes and documents

- `platform` — coursiva.com's own documents: `terms`, `billing`, `privacy`, `cookies`, `dpa`, `subprocessors`,
  `acceptable-use`, `copyright`, `accessibility`, `imprint` (public at `{marketing}/legal/{key}`).
- `template` — the school templates: `terms`, `privacy`, `refund`, `cookies`, `accessibility`, `imprint`, `community`
  (each school's student site serves them at the document's `path`).

Every document's shipped text is **version 1** (`built_in: true`); the first publish is version 2. A document holds at most
one draft and one scheduled version.

## Resources

`LegalSection`: `{ id, heading, summary, body }` — `id` is the stable anchor (generated from the heading on save, kept across
versions), `summary` the optional "In short" line, `body` Markdown (GFM: paragraphs, `###` headings, lists, tables, links,
bold/italic) with `{{variable}}` tokens. Limits: title ≤ 160, ≤ 60 sections, heading ≤ 200, summary ≤ 500, body ≤ 20 000.

`LegalVersionSummary`: `{ ref, number, source, title, effective_at, published_at, change_summary, material, author_name,
state (live|scheduled|archived) }`.

`LegalDocStatus`: `{ scope, key, title, path, family (tos|dpa|aup|student_terms|null), required, live, upcoming, draft
({updated_at, author_name}|null), versions, missing[] }` — `missing` = variables the live version uses that nothing provides.

`LegalDocDetail` = `LegalDocStatus` + `{ draft: LegalVersion|null (full), live_version, history[], draft_missing[] }`.

`LegalVariable`: `{ key, label, group, kind (text|email|url|date|number|table), description, source, editable, setting,
value, missing, default, fallback, table? }` — `editable` = set in the legal profile; `setting` = the console setting it comes
from (`legal_company_name` → Settings → Legal; `platform_name`, `support_email` → Settings → Platform).

## Endpoints

### `GET /legal/documents` — _not paginated_

Both scopes, in hub order → `{ data: LegalDocStatus[] }`.

### `GET /legal/documents/{scope}/{key}`

The editor payload → `{ data: LegalDocDetail }`. 404 for an unknown scope or key. The editor starts from the draft, else the
scheduled version (fetched below), else the live version.

### `GET /legal/documents/{scope}/{key}/versions/{number}`

A published version with its raw sections and its rendering with today's details → `{ data: LegalVersionView }`
(`LegalVersion` + `rendered: LegalPublicDocument`). Used by the history viewer and the diff (the diff is computed in the
browser: sections aligned by `id`, word-level LCS per heading / summary / body).

### `PUT /legal/documents/{scope}/{key}/draft`

`{ title, sections[] }` → `{ data: LegalDocDetail }`. Creates or replaces the draft; anchors are generated. Saving never
changes the public page. 422 per field: `title`, `sections`, `sections.N.heading|summary|body` (N = the index sent).

### `DELETE /legal/documents/{scope}/{key}/draft`

→ `{ data: LegalDocDetail }`. Audit: `Discarded the draft of {the school template }{title}`.

### `POST /legal/documents/{scope}/{key}/publish`

`{ change_summary (required, ≤ 500), material (bool), effective_at (ISO, ≤ 1 year ahead) | null (now) }` →
`{ data: LegalDocDetail }`. The draft becomes version `max + 1`. 422: `change_summary`, `effective_at` (past, more than a year
ahead, or another version already scheduled), `draft` (nothing to publish).
A **material** change queues the owners' notice email; for an agreement (`family` set: terms, DPA, AUP, template terms) it
also makes `v{number}` the Live governance policy version, so schools are asked to accept it again (30 days, or by the
effective date). Audit: `Published {title} version {n} (a material|minor change, effective now|effective {date})`.

### `DELETE /legal/documents/{scope}/{key}/scheduled`

The scheduled version becomes the draft again → `{ data: LegalDocDetail }`. 422 `effective_at` when nothing is scheduled,
`draft` while a draft exists. Audit: `Cancelled the scheduled version of {title}`.

### `POST /legal/preview`

`{ scope, key, title, sections }` → `{ data: { title, sections: LegalRenderedSection[], variables: LegalVariable[], unknown[] } }`.
Renders an unsaved draft leniently (no limits, anchors generated) with today's values (templates: a sample school).
`variables` are the ones the draft uses (`missing` ones go on the editor's checklist with a link to fix them); `unknown` are
tokens that aren't variables of the scope (they render as nothing). The editor debounces it (600 ms).

`LegalRenderedSection.html` is the server's sanitised HTML: raw HTML stripped, values escaped, variables as
`<span data-legal-var="key">` (`data-legal-missing` when nothing provides them; the fallback text is shown), tables as
`<div class="legal-table"><table><caption>…`. The console shows it in `.legal-doc` (the public pages' look).

### `GET /legal/variables?scope=platform|template` — _not paginated_

The registry with current values → `{ data: LegalVariable[] }`. The picker groups them by `group`.

### `GET /legal/profile` · `PUT /legal/profile`

`{ data: { values: { "<variable key>": "<value>" }, fields: LegalVariable[] } }` — `fields` are the `profile` variables.
`values` is keyed by **variable key** (data as keys, an exception to the convention): the client restores the snake_case
keys after its camelCase conversion (`company.legal_name` round-trips exactly).
`PUT { values: { key: value|null } }` — only profile variables (422 `values.<key>` "This detail can't be set here."),
≤ 500 characters, emails and whole numbers (0–3650) checked; blank or `null` clears the value. Pages show the new details at
once (no new version). Audit: `Updated the legal profile`.

### `GET /legal/acceptances`

Paginated `LegalAcceptance[]`, newest first: `{ id, doc_key, version_number, account_id, account_email, tenant_id, context
(signup|reaccept), ip_recorded, accepted_at }`. Filters: `doc_key`, `search` (the account's email). IPs are stored hashed
only (`ip_recorded`).

## Editor

- Lexical (`components/editor`, extended through `RichTextEditor`'s `extensions`) with a `VariableNode`: an inline,
  non-editable chip per `{{token}}` — amber dashed when missing, red struck-through when unknown, a tooltip (hover / focus)
  with the label, value or fallback, and source; Backspace / Delete on a focused chip removes it. Chips export back to
  `{{key}}` (keeping bold / italic). GFM tables are kept as table blocks edited as Markdown text.
- Variable picker: the section's "Insert variable" button or typing `{{`; grouped, searchable, Enter picks the first match;
  table variables go in a paragraph of their own (the renderer turns a paragraph that is only a table token into the table).
- Sections: add, remove, move up / down, collapse; "In short" line; field errors from the 422.
- Save draft / Discard changes / Discard draft (confirm); unsaved-changes indicator and leave guard; Publish (needs a saved
  draft, nothing scheduled) with summary, material toggle and effective date (now or a date within a year); scheduled
  banner with Cancel scheduled version.
- History: live / scheduled / archived versions with author, summary and material flag; view any version; compare any two
  (or a version with the text being edited) section by section.
