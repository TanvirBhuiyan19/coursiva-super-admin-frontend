# Assistant (console)

Types: `src/features/assistant/types.ts` · Mock: `src/features/assistant/mock.ts` · Tests: `src/features/assistant/assistant.test.tsx`
UI: Support → **AI assistant** (`/support/assistant`, `/gaps`, `/articles`, `/articles/new`, `/articles/{id}`, `/settings`).

The Coursiva Assistant is the AI support chat in **school dashboards** (tenant API `/api/v1/tenant/assistant…`, documented
in `tenant-dashboard/docs/api/assistant.md`). This console API configures it, reports on it, lists the content gaps and
edits the guide articles it answers from. All data lives in platform tables (`assistant_articles`,
`assistant_conversations`, `assistant_messages`, `assistant_usage_daily`) and the platform setting `assistant`.

Permissions: every read needs `support.view`; settings and article writes need `support.manage` (the support desk's
permission). Writes and transcript reads are audited in the **`Assistant`** audit category.

## Settings

### `GET /assistant/settings` · `PUT /assistant/settings`

`AssistantSettings`:

| Field                   | Type                    | Default   | Rule (PUT, all required)                                                                       |
| ----------------------- | ----------------------- | --------- | ---------------------------------------------------------------------------------------------- |
| `enabled`               | boolean                 | `true`    | Off → schools get `available: false, reason: "disabled"` (guide search + Contact support).     |
| `model_tier`            | `fastest` \| `balanced` | `fastest` | `fastest` = Claude Haiku 5.5, `balanced` = Claude Sonnet 5.5.                                  |
| `monthly_budget_usd`    | number                  | `50`      | 0–100,000. When this month's recorded cost reaches it → `reason: "budget"`.                    |
| `member_hourly_limit`   | integer                 | `20`      | 1–1,000 questions per member per hour.                                                         |
| `workspace_daily_limit` | integer                 | `150`     | 1–1,000 questions per school per day.                                                          |
| `retention_days`        | integer                 | `90`      | 7–365. The daily prune deletes conversations older than this.                                  |
| `connected`             | boolean (read-only)     | —         | The `anthropic` console connection (Platform → Connections → AI) is connected. Ignored on PUT. |

Missing keys in the stored setting come back as their defaults. PUT returns the saved `AssistantSettings`.
Audit (only when something changed): `Updated AI assistant settings: model tier fastest → balanced, monthly budget $50 → $80, …`.

## Overview

### `GET /assistant/overview?from=&to=`

`from`/`to` are `YYYY-MM-DD` (UTC days, inclusive). Defaults: `to` = today, `from` = `to` − 29 days. 422 when a date is
malformed, `from > to`, or the range exceeds 366 days. The console keeps `from`/`to` in its URL.

```json
{
  "data": {
    "from": "2026-10-25",
    "to": "2026-11-23",
    "totals": {
      "questions": 312,
      "conversations": 251,
      "members": 13,
      "schools": 6,
      "escalations": 9,
      "deflection_rate": 0.9641,
      "helpful_rate": 0.8673,
      "no_answer_rate": 0.0801,
      "thumbs_up": 98,
      "thumbs_down": 15,
      "no_answer": 25,
      "cost_usd": 0.1104,
      "cache_hit_ratio": 0.8392,
      "month_to_date_cost": 0.0861,
      "monthly_budget_usd": 50
    },
    "daily": [
      {
        "date": "2026-10-25",
        "questions": 9,
        "conversations": 7,
        "escalations": 0,
        "thumbs_up": 3,
        "thumbs_down": 0,
        "no_answer": 1,
        "cost_usd": 0.0032
      }
    ],
    "top_articles": [{ "slug": "refund-an-order", "title": "Refund an order (full or partial)", "citations": 41 }],
    "top_screens": [{ "screen": "orders", "questions": 63 }]
  }
}
```

| Figure               | Rule                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------- |
| `questions`          | user messages created in the range                                                                             |
| `conversations`      | conversations created in the range; `escalations` = those with status `escalated`                              |
| `members`, `schools` | distinct askers / tenants among the range's questions                                                          |
| `deflection_rate`    | `1 − escalations / conversations` (0–1), `null` without conversations                                          |
| `helpful_rate`       | `thumbs_up / (thumbs_up + thumbs_down)`, `null` without ratings                                                |
| `no_answer_rate`     | assistant messages with `answered = false` / assistant messages, `null` without answers                        |
| `cost_usd`           | Σ `cost_micros` / 1,000,000 of the range's assistant messages                                                  |
| `cache_hit_ratio`    | `cache_read / (input + cache_read + cache_write)` tokens, `null` without usage                                 |
| `month_to_date_cost` | cost since the 1st of the current UTC month, **whatever the range** — the figure the budget is checked against |
| `daily`              | one row per day of the range, oldest first, zero-filled                                                        |
| `top_articles`       | top 8 slugs by citations in answer `sources` (the articles actually read), ties by slug                        |
| `top_screens`        | top 8 dashboard screen ids questions were asked from, ties by id                                               |

Rates are fractions rounded to 4 decimals; the console formats them as percentages. Backends may read the counts and
tokens from `assistant_usage_daily` and the distinct counts / top lists from `assistant_messages`.

## Content gaps

### `GET /assistant/gaps?kind=&page=&per_page=`

Paginated (`{ data, meta }`), newest first. One row per **assistant message** that ended in `[[no_answer]]`
(`answered = false`) or was rated 👎. `kind`: `no_answer` | `down` (omit for both; anything else → 422). A message that is
both counts as `no_answer`.

`AssistantGap`: `id` (the assistant message `amg_…`), `kind`, `question` (the member's message before it), `answer_excerpt`
(first 240 chars, marker stripped), `reason` (`wrong|unclear|incomplete|other|null`, 👎 only), `note` (👎 only), `tenant_id`,
`school_name`, `screen` (dashboard screen id or null), `created_at`, `conversation_id`.

### `GET /assistant/conversations/{id}`

The full transcript for staff — `{ data: { conversation, messages } }`; 404 for an unknown id. **Every read is audited**:
`Viewed assistant conversation acv_… (School name)` (category `Assistant`, with the tenant id).

- `conversation`: `id, title, status (open|escalated), ticket_id, ticket_number, tenant_id, school_name, member_name,
screen, created_at, last_message_at`. `ticket_id`/`ticket_number` point at the support desk ticket the member escalated to.
- `messages[]` (oldest first): `id, role (user|assistant), text, screen, sources [{slug,title}], links [{label,path}],
tools [{name, ok}]` (names only — tool results are never stored), `model, feedback (up|down|null), feedback_reason,
feedback_note, answered, cost_micros, created_at`.

## Guide articles

The assistant's knowledge base (`assistant_articles`). Only `published` articles go into the system-prompt catalogue and
`search_guide`. Every write busts the catalogue cache.

`AssistantArticleRow` (list): `id (aar_…), slug, title, summary, screens[], permission, plan, extension, keywords[],
status (draft|published|archived), position, updated_by {id,name}|null, created_at, updated_at`.
`AssistantArticle` = row + `body` (Markdown). `updated_by` is null while the article is still the seeded file version —
the file seeder never overwrites an article a staff member has saved.

| Endpoint                          | Permission       | Notes                                                                                                                                                                                                  |
| --------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /assistant/articles`         | `support.view`   | `status` (`draft\|published\|archived`; omitted = draft + published), `q` (slug/title/summary/keywords contains), `page`, `per_page`. Ordered by `position`, then title.                               |
| `GET /assistant/articles/{id}`    | `support.view`   | With `body`. 404 unknown id.                                                                                                                                                                           |
| `POST /assistant/articles`        | `support.manage` | Body `AssistantArticleInput` (all fields). 201 + `AssistantArticle`. Audit `Created assistant article “{slug}” ({status})`.                                                                            |
| `PATCH /assistant/articles/{id}`  | `support.manage` | Any subset; the rules apply to the merged article. Sending `status` on an archived article restores it. Audit `Updated assistant article “{slug}”` (+ ` (draft → published)` when the status changed). |
| `DELETE /assistant/articles/{id}` | `support.manage` | **Archives** (soft delete, `status = archived`, restorable); 204, idempotent. Audit `Archived assistant article “{slug}”`.                                                                             |

Validation (422, Laravel shape):

| Field        | Rule                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------------- |
| `slug`       | required, kebab-case `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 80, unique across all articles (incl. archived) |
| `title`      | 3–120                                                                                              |
| `summary`    | 1–160                                                                                              |
| `screens`    | ≥ 1, each a school-dashboard screen id (tenant-dashboard `src/app/screens.ts`)                     |
| `permission` | null or a school-dashboard permission key (tenant-dashboard `src/features/auth/permissions.ts`)    |
| `plan`       | null or `launch` \| `growth` \| `scale`                                                            |
| `extension`  | null or an extension key (`spaces aff rooms ai app ads i18n api drm scorm cred exam`)              |
| `keywords`   | array, ≤ 20 items, each ≤ 40 chars (trimmed, de-duplicated)                                        |
| `status`     | `draft` \| `published` (`archived` only via DELETE)                                                |
| `body`       | required Markdown, ≤ 20,000 chars                                                                  |

The console mirrors the screen, permission and extension lists from the dashboard's source (`types.ts`
`DASHBOARD_SCREENS` / `DASHBOARD_PERMISSIONS` / `DASHBOARD_EXTENSIONS`) — keep them in step when the dashboard adds one.
