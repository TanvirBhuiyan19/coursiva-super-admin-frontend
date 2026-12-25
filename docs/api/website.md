# Website — social proof

Types: `src/features/website/types.ts` · Mock: `src/features/website/mock.ts` · Tests: `src/features/website/website.test.tsx`

The console owns every trust claim coursiva.com shows: the facts (founded, team, countries, uptime, creator
earnings), the overall rating, review-site badges, customer testimonials and customer results. Nothing on the
marketing site is hard-coded any more; a section with no published entries is hidden there. The public projection is
the marketing site's `GET /marketing/v1/proof` (marketing-site `docs/api/proof.md`).

Permissions: reads `website.view`, writes `website.manage` (new; granted to Owner and Admin, `website.view` also to
Read-only and Support). Every write is audited (category **Website**) and revalidates the marketing site with the tag
`m:proof`.

## Resources

`ProofFacts` — every field optional (`null` = not shown on the site):

| Field               | Type                                 | Notes                                                                                    |
| ------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------- |
| `founded_year`      | integer 1990–this year · null        |                                                                                          |
| `team_size`         | integer 1–100000 · null              |                                                                                          |
| `countries`         | integer 1–250 · null                 | countries with customers                                                                 |
| `uptime_pct`        | number 90–100, 2 decimals · null     | last 90 days, from the status page                                                       |
| `earned_total`      | integer whole USD ≥ 0 · null         | lifetime sales by creators on Coursiva                                                   |
| `show_school_count` | boolean                              | the site shows the **live** count of schools (below); off = hidden                       |
| `rating`            | `{ value, count, sources[] }` · null | `value` 1.0–5.0 (1 decimal), `count` integer ≥ 1, `sources` 1–4 review-site names (≤ 40) |

`live` (read-only, computed): `{ schools }` — tenants in state `ready` (any plan, trials included, suspended and
deleted excluded). Never stored.

`ProofItem` — one row per entry, `kind` decides which fields apply:

| Field                      | testimonial                                                                                     | badge                                                              | result                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------- |
| `id`                       | `mpi_…`                                                                                         | `mpi_…`                                                            | `mpi_…`                                   |
| `kind`                     | `testimonial`                                                                                   | `badge`                                                            | `result`                                  |
| `quote`                    | required, 20–600 chars                                                                          | —                                                                  | —                                         |
| `name`                     | required, 2–80                                                                                  | —                                                                  | —                                         |
| `role`                     | required, 2–120 (title, org)                                                                    | —                                                                  | —                                         |
| `rating`                   | integer 1–5 · null                                                                              | —                                                                  | —                                         |
| `platform`                 | —                                                                                               | required, 2–40 (e.g. "G2")                                         | —                                         |
| `label`                    | —                                                                                               | required, 2–60 ("High Performer · 2026")                           | —                                         |
| `url`                      | —                                                                                               | required, `https://` URL ≤ 500 (the public listing that proves it) | —                                         |
| `who`                      | —                                                                                               | —                                                                  | required, 2–80 ("Orthodontics · UK")      |
| `amount`                   | —                                                                                               | —                                                                  | required, integer whole USD 1–1e9         |
| `period`                   | —                                                                                               | —                                                                  | `year` · `month` · `total`                |
| `summary`                  | —                                                                                               | —                                                                  | required, 2–160 ("training dental teams") |
| `locale`                   | language code or null (null = every language) — all kinds                                       |
| `published`                | boolean — all kinds                                                                             |
| `position`                 | integer, ascending order within its kind                                                        |
| `consent_at`               | ISO time the customer's permission was recorded — testimonial and result only (null for badges) |
| `created_at`, `updated_at` | ISO                                                                                             |

**Customer permission (optional):** a testimonial or result may send `consent: true` (the editor ticks "I have this
customer's written permission to publish this"); the server stamps `consent_at` the first time and keeps it. Without
it the entry saves normally with `consent_at: null` — sample or placeholder entries, which staff delete once real ones
exist.

**Sample content:** a fresh platform database is seeded (Laravel `2026_11_21_100003`, Go platform `00192`) with the
testimonials, review badges, customer results and facts coursiva.com launched with — published, no consent, ordinary
entries to edit or delete. Nothing is seeded when entries or facts already exist.

## `GET /website/proof` (`website.view`)

`{ data: { facts: ProofFacts, live: { schools }, testimonials: ProofItem[], badges: ProofItem[], results: ProofItem[] } }`
— every entry, published or not, each list by `position`.

## `PUT /website/proof/facts` (`website.manage`)

Body `ProofFacts` (all fields) → the same as `GET`. 422 per field (ranges above). Audit: `Updated the website facts`
(metadata: the changed fields, before/after).

## `POST /website/proof/items` (`website.manage`)

Body: `kind` + that kind's fields + `locale`, `published`, (`consent` for testimonial/result) → `201 { data: ProofItem }`.
New items go last (`position` = max + 1). At most 50 items per kind (422 `kind`). Audit: `Added a {kind}: {name|platform|who}`.

## `PATCH /website/proof/items/{id}` (`website.manage`)

Any of the item's fields (not `kind`) → `{ data: ProofItem }`. `consent: true` is optional on any edit. 404 unknown id. Audit: `Updated a {kind}: …` / on
publish change `Published …` / `Unpublished …`.

## `PUT /website/proof/order` (`website.manage`)

Body `{ kind, ids: [...] }` — the full ordered list of that kind's ids (422 when it isn't exactly that set) →
`{ data: ProofItem[] }` (that kind). Audit: `Reordered the {kind}s`.

## `DELETE /website/proof/items/{id}` (`website.manage`)

`204`. 404 unknown. Audit: `Removed a {kind}: …`.

## Storage

Platform DB. `marketing_proof_items` (id, kind, quote, name, role, rating, platform, label, url, who, amount, period,
summary, locale, published, position, consent_at, created_at, updated_at; index (kind, published, position)) and the
platform setting `marketing.proof_facts` (JSON `ProofFacts`).

## Image masters

Marketing blog images are platform masters (`platform/img/{id}.{ext}`): post cover → `cover_image` (WebP), social → `og_image` (JPEG 1200 × 630), author photo → `avatar_image` (WebP 512 × 512), inline `POST /website/blog/images` → `201 { url, width, height, image }`. Duplicating a post reuses the same URLs. (README → Image descriptors)
