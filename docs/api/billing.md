# Billing — revenue, dunning, overages, plans & pricing

Types: `src/features/billing/types.ts` · Mock: `src/features/billing/mock.ts` · Tests: `src/features/billing/billing.test.tsx`

Screens: **Revenue** (`/revenue`) and **Plans & pricing** (`/plans`).
Every read needs `billing.view`; every write needs `billing.manage`. All audit entries use category `Billing`.

MRR is **computed server-side** from tenants (`tenantMrr`: a tenant's locked-in `monthly_price`, `0` while on trial or
suspended — see `src/mocks/derive.ts`), so Revenue, Overview and Tenants always report the same number.

## Revenue

### `GET /billing/revenue`

`RevenueSummary`:

| Field              | Notes                                                                                                                                                                                                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `mrr`, `arr`       | Platform MRR and `mrr × 12`                                                                                                                                                                                                                                                                                                                |
| `net_change`       | Sum of **every** movement of the month (not only the listed ones)                                                                                                                                                                                                                                                                          |
| `past_due_tenants` | Tenants with status `Past due`                                                                                                                                                                                                                                                                                                             |
| `movement_month`   | ISO date, first day of the last closed month                                                                                                                                                                                                                                                                                               |
| `movements`        | `[{ id, kind: new\|expansion\|contraction\|churn, label, detail, amount }]` — signed USD, from the MRR ledger; the 12 largest by absolute amount, biggest first (`id` is a stable key)                                                                                                                                                     |
| `movement_count`   | How many movements the month had (the console says "+ N smaller movements")                                                                                                                                                                                                                                                                |
| `churn_reasons`    | `[{ reason, pct }]` over the last 90 days                                                                                                                                                                                                                                                                                                  |
| `payouts`          | `[{ id, date, amount, status: Scheduled\|Paid }]` — Stripe payouts (1st and 15th), net of fees, newest first                                                                                                                                                                                                                               |
| `domain_sales`     | `{ gross, refunded, net, receipts }` for `movement_month` — **domain sales, their own line, never in MRR or plan revenue**: domain receipts paid in the month (`gross`, `receipts`) less the card refunds of those same receipts, whenever made (`refunded`; never a stray capture's late refund); `net = gross - refunded`, never below 0 |

### `GET /billing/invoices`

Paginated `Invoice[]`, newest first.

| Param              | Values                                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `status`           | `Paid` · `Past due` · `Waived` · `Credited` (any paid invoice with an issued credit note). Other values → 422 `status`.                 |
| `focus`            | Invoice id. When `page` is absent, returns the page that contains it (deep links from global search: `/revenue?invoice={id}`).          |
| `tenant`           | Tenant id: only that school's invoices (the tenant drawer's "View all invoices" opens `/revenue?tenant={id}`). Unknown id → empty page. |
| `page`, `per_page` | Standard                                                                                                                                |

`Invoice`: `id, number, tenant_id, tenant_name, plan, amount, issued_at, status, attempts, next_retry_at (null when paused or settled), dunning_paused, provider, credited, creditable, purpose`. `purpose`: `standard` · `deposit` (a checkout's trial deposit receipt, never revenue).

`status`: `Paid` · `Past due` · `Waived` · `Void` (cancelled) · `Open` (issued, not charged yet) · and, for a paid invoice
with issued credit notes, `Partially credited` · `Credited` · `Partially refunded` · `Refunded` (`Refunded` = every note
was a refund and the invoice is fully credited; `Partially refunded` = only refunds so far). `credited` = dollars of
issued credit notes; `creditable` = dollars that can still be credited or refunded (`0` unless paid; a pending refund
holds its amount). The same `Invoice` shape comes back from retry / waive / dunning.

`provider`: `paddle` · `null` (an old invoice may still say `lemon_squeezy`: Lemon Squeezy is retired, shown as "Lemon Squeezy (retired)", history only). Non-null when a merchant of record billed the invoice (schools that
checked out while `billing_provider` pointed at it — see [settings.md](settings.md#billing_provider)); `null` for
Coursiva's own Stripe invoices. The provider retries its invoices on its own schedule, so the console can't act on them
(below): the Revenue screen shows a "Billed by Paddle" tag on those rows and disables
Retry, Pause and Waive.

### `GET /billing/dunning`

`{ data: { max_attempts, retry_days: int[], auto_suspend, items: Invoice[] }, meta }` — the `Past due` invoices, oldest
failure first, one page at a time: `page`, `per_page` (max 100, default 25); `meta` is the standard pagination meta
(`current_page, last_page, per_page, total, from, to`). The Revenue screen keeps the queue's page in `?dunningPage=`.
`max_attempts` = first charge + `platform_settings.dunning_retries`; `retry_days` is the retry schedule (days after the failed charge).

### Invoice actions

| Endpoint                             | Body               | Effect                                                                                                                                                                                                                                                                                            | Audit                                                                             |
| ------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `POST /billing/invoices/{id}/retry`  | —                  | Charges the saved card. On success: invoice `Paid`, `attempts + 1`. The tenant returns to `Active` once it has no past-due invoices. A declined card is **also a 200**: the invoice stays `Past due` (`attempts + 1`) — the console checks `status === 'Paid'` before saying money was collected. | `Retried failed charge for {tenant} — ${amount} collected` / `… — declined again` |
| `POST /billing/invoices/{id}/waive`  | —                  | Invoice `Waived` (written off). Tenant settles as above.                                                                                                                                                                                                                                          | `Waived ${amount} invoice {number} for {tenant}`                                  |
| `PUT /billing/invoices/{id}/dunning` | `{ paused: bool }` | Stops/restarts automatic retries (422 `paused` if not boolean).                                                                                                                                                                                                                                   | `Paused dunning for {tenant} ({number})` / `Resumed …`                            |

All three return `{ data: Invoice }`, 404 for an unknown id, and `422 { status }` unless the invoice is `Past due`.
For a provider invoice they answer `422 { status }`: `{number} is billed by Paddle, which retries it on its own schedule. Manage it in Paddle.`

### Credit notes and refunds

Money: every response amount is dollars (a JSON number, `399` or `79.2`). The only minor-unit (cent) fields are the
request's `amount` / `lines[].amount` and the response's `creditable_minor`.

#### `GET /billing/invoices/{id}` (`billing.view`)

`{ data: InvoiceDetail }` — `Invoice` plus:

| Field                        | Notes                                                                                                                                        |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `currency`, `tax`            | `USD`; tax in dollars                                                                                                                        |
| `period_start`, `period_end` | ISO or null                                                                                                                                  |
| `paid_at`                    | ISO or null                                                                                                                                  |
| `lines`                      | `[{ kind, label, extension (extension key or null), amount }]`                                                                               |
| `creditable_minor`           | Integer cents: the exact maximum a credit or refund may be                                                                                   |
| `credit_notes`               | `CreditNote[]`, oldest first, pending and failed included                                                                                    |
| `credit_options`             | `{ credit: { available, reason }, refund: { available, reason } }` — `reason` is `""` when available, otherwise a sentence the console shows |

`credit_options` reasons: a merchant-of-record school — refund `Paddle billed INV-1003: refund it in the Paddle
dashboard. The refund is recorded here when Paddle reports it.`, credit `Paddle bills this school,
so account credit wouldn’t be used. Refund it in Paddle instead.`; paid with account credit
only — refund unavailable; not paid or nothing left — both unavailable. 404 for an unknown id.

`CreditNote`: `{ id: "icn_…", number: "CN-1001" | null (null while a refund is pending or when it failed), invoice_id,
status: issued | pending | failed, method: credit | refund, source: staff | stripe | paddle (old: lemon_squeezy, retired), amount
(dollars, includes tax), tax, currency, reason (shown to the school on the credit note), lines: [{ label, amount }]
(sum = amount), issued_at | null, created_at, has_pdf (true only when issued), issued_by?, failure_reason? }`.
`source: stripe` = recorded from a refund made in Stripe's dashboard. The console labels the method `Account credit`,
`Refund to card` (source staff/stripe) or `Refunded by Paddle` (an old Lemon Squeezy refund: `Refunded by Lemon Squeezy (retired)`).

#### `POST /billing/invoices/{id}/credit` (`billing.manage`, password confirmed in the last 15 min)

```json
{ "amount": 12000, "reason": "Service credit for the August outage.", "method": "credit" }
```

`amount`: integer cents, > 0 and ≤ `creditable_minor`. `reason`: required, ≤ 500 characters, shown to the school on the
credit note. `method`: `credit` (account credit — the school's next invoices use it first) or `refund` (back to the card).
Optional `lines: [{ label (≤ 200), amount (cents > 0) }]`, at most 20, summing to `amount`.

- **201** `{ data: { credit_note, invoice: InvoiceDetail } }` — issued.
- **202** `{ data: { credit_note (status pending), invoice }, message }` — Stripe hasn't confirmed the refund yet; it's
  retried automatically and never refunded twice. The console shows `message`.
- **409** `conflict` — the invoice isn't paid: `INV-1002 isn’t paid: only a paid invoice can be credited or refunded.`
- **422** `validation_failed`: `errors.amount` (≤ 0, over the remaining — `You can credit at most $120 on INV-1002.` — or
  nothing left), `errors.reason`, `errors.method` (an unavailable method with its reason, or `Stripe didn’t refund it: …
Nothing was changed.`), `errors.lines`.
- **423** `password_confirmation_required` — the console's password step-up, then the request is retried once.
- **429** more than 10 a minute per staff member.
- **503** card payments aren't connected (nothing refunded).

Audit (`Billing`): `Credited ${amount} on {number} to {tenant}’s account` / `Refunded ${amount} of {number} to {tenant}’s card`.

#### `GET /billing/invoices/{id}/pdf` (`billing.view`)

`application/pdf`, saved as `INV-1002.pdf`: any school's invoice. 404 for an unknown invoice. The document is drawn
from what the invoice was issued with — the platform's legal details and brand (Settings → Branding, Legal, Billing) and
the school's billing profile at issue — so a later settings change never rewrites it (invoices issued before that
snapshot existed use the current settings). Header (logo or name, title, number, status badge), From / Bill to with
addresses and tax IDs, the period, paid date, card and currency, the lines, subtotal / discount / tax (rate and country)
/ total, account credit used, payment terms, and a footer with the legal entity, address, tax ID, support email and
"Page n of m". Amounts are never printed as `$-39`.

#### `GET /billing/invoices/{id}/credit-notes/{note}/pdf` (`billing.view`)

`application/pdf`, saved as `CN-1001.pdf`. 404 unless the note is issued and belongs to the invoice. Same layout as the
invoice: the credited lines with their tax portion, **Total credited** (positive), and where the money went —
"Added to your account credit — balance after this note: $X" or "Refunded to Visa ••4242".

**Console:** the Revenue screen's invoice rows have **Details** (a drawer with the lines, the credit notes — number,
amount, method, date, status, PDF — and what's left to credit) and, for `billing.manage` staff on a `Paid` /
`Partially credited` / `Partially refunded` invoice with something left, **Credit or refund**. The dialog prefills the
amount with what's left, reads it strictly as dollars (`12.345`, `1e3`, `-1` and letters are refused) and sends cents;
an option the invoice can't use is disabled with its reason; the confirm button names the amount and method
(`Credit $120.00` / `Refund $120.00`).

## Metered overages

### `GET /billing/overages`

`{ data: { period, unbilled_total, items: Overage[] }, meta }` for the current metering month (`period` = first day, meters reset on the 1st).
Largest first, one page at a time: `page`, `per_page` (max 100, default 25); `meta` is the standard pagination meta.
`unbilled_total` covers the whole month, not just the page. The Revenue screen keeps the page in `?overagesPage=`.
`Overage`: `id, tenant_id, tenant_name, meter, usage, allowance, rate, per, amount, billed_at`.

### `POST /billing/overages/{id}/bill`

Adds the overage to the tenant's next invoice (sets `billed_at`) → `{ data: Overage }`. 422 `overage` if already billed.
For a **Paddle** school the overage becomes a one-off charge on its next Paddle renewal.
Audit: `Added ${amount} {meter} overage to {tenant}’s next invoice`.

## Plans & pricing

### `GET /billing/pricing`

`PricingConfig`:

| Field                 | Notes                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plans`               | `[{ plan, price, tenants, paying_tenants, mrr, limits: { staff_seats, students, storage_gb, live_room_minutes }, highlight }]`. `highlight` is a boolean: the recommended plan (Growth), shown as a "Recommended" badge. `price` is the list price for new signups; `limits` are plan defaults (`0` = unlimited, except `live_room_minutes` where `0` = no built-in rooms, tenants bring Zoom/Meet/Teams). |
| `annual_discount_pct` | Discount for annual billing                                                                                                                                                                                                                                                                                                                                                                                |
| `monthly_billing`     | Boolean, default `true`. On = schools choose **yearly** (always the first, preselected option) or monthly. Off = every plan is billed yearly at the annual price (list × (100 − `annual_discount_pct`) / 100 per month, × 12 per invoice); schools already on monthly keep it until they switch to annual and can't switch back. A missing stored value counts as on.                                      |
| `trial_days`          | Platform free-trial length, 0–90 — the single source, also `GET /settings` → `trial_days` (card-first trials: see Settings → `trial_requires_card`, `card_check_amount`)                                                                                                                                                                                                                                   |
| `addons`              | `[{ key, label, price, availability }]` — capacity add-ons, per month                                                                                                                                                                                                                                                                                                                                      |
| `features`            | `[{ key, label, plans: Plan[] }]` — commercial plan flags (LMS modules are in Entitlements)                                                                                                                                                                                                                                                                                                                |

The client previews the MRR impact of a draft price change from `tenants`, `paying_tenants` and `mrr`:
new signups only → `Σ (draft − price) × tenants` (projection); migrate → `Σ draft × paying_tenants − mrr` for changed plans.

### `PUT /billing/pricing`

```json
{
  "prices": [{ "plan": "Growth", "price": 449 }],
  "annual_discount_pct": 20,
  "monthly_billing": true,
  "trial_days": 14,
  "addons": [{ "key": "seat", "price": 9 }],
  "rollout": "new_signups"
}
```

All keys optional. `rollout`: `new_signups` (default — existing tenants keep their locked-in `monthly_price`) or
`migrate_all` (every tenant on a changed plan moves to the new price at its next billing cycle).
→ `{ data: { pricing: PricingConfig, migrated_tenants } }`.

422: `prices.{i}.price` (0–100,000), `prices.{i}.plan`, `addons.{i}.price`, `addons.{i}.key`, `annual_discount_pct` (integer 0–60),
`trial_days` (integer 0–90), `monthly_billing` (boolean), `rollout`. Saving revalidates the marketing pricing page.

Audit (one entry per actual change):

- `Changed {plan} plan price from ${a} to ${b} (new signups only)` / `(migrated {n} tenants)`
- `Changed {add-on} add-on price from ${a} to ${b}/mo`
- `Changed annual billing discount from {a}% to {b}%`
- `Changed free trial length from {a} to {b} days`
- `Turned monthly billing on` / `Turned monthly billing off`

### `PUT /billing/plan-features/{key}/plans/{plan}`

Body `{ included: bool }` → `{ data: PricingConfig }`. 404 for an unknown feature or plan.
Audit: `Included {feature} in the {plan} plan` / `Removed {feature} from the {plan} plan`.

## Card-first trials

Schools enter a card before any plan starts (backend `docs/billing.md` → Free trials). What the console sees:

- New schools appear only once their card is verified (pending sign-ups aren't tenants). Their subscription is
  `trialing` with a card; MRR counts them from the first charge at the trial's end.
- A card that already had a trial gets no free days: that school is `Active` from sign-up with a paid first invoice.
- Legacy card-less trials whose trial ends without a card are **paused**: tenant status `Suspended`, health reason
  `Suspended for billing`, `suspension_reason: "payment_method_required"`. No invoice is issued. Adding a card
  charges the first period and reopens the school; `POST /tenants/{id}/extend-trial` with `{ days }` gives a paused
  school a new trial and reopens it too.
- Settings: `trial_days` (0–90, one value), `trial_requires_card`, `card_check_amount` (Settings → Sign-up).

## Promo codes

Platform promotions (Plans → Promo codes). Reads need `billing.view`, writes `billing.manage`. Amounts are US dollars.
Same rules and messages as Go `internal/modules/billing/promos.go` and Laravel `PromoCodesController` /
`PromoBatchesController`.

`PromoCode`: `{ id, code, discount_type (percent|amount), percent_off, amount_off, duration, summary, starts_at,
expires_at, max_redemptions, redemptions, plans[], cycle (monthly|annual|null), new_schools_only, note, status,
batch_id, discount_given, active_discounts, terms_locked, created_at, updated_at }`. Exactly one of `percent_off` /
`amount_off` is set; `amount_off` is per billed month (`Once` = flat, next invoice only). `duration`: `Once` ·
`1 month` · `2 months` · `3 months` · `12 months` · `Forever`. `summary` is the server's wording ("20% off for 3
months", "$20 off / month for 3 months", "$50 off once"). `terms_locked` = redeemed at least once.

Status is derived, never stored: `archived` > `paused` > `scheduled` (before `starts_at`) > `expired` (`expires_at` ≤ now
or `redemptions` ≥ `max_redemptions`) > `active`. Pause blocks new redemptions only; running discounts continue.

### `GET /billing/promos?status=&search=&batch=&page=&per_page=`

One status tab (default `active`; unknown → 422 `status`), newest first, page pagination.
`meta.counts: [{ status, count }]` for every tab over the same search and batch. Batch codes are left out unless
`batch=<id>`.

### `POST /billing/promos`

Body `{ code, percent_off | amount_off, duration, starts_at?, expires_at?, max_redemptions?, plans?, cycle?,
new_schools_only?, note? }` → `201 { data: PromoCode }`. 422 messages:
`code` "The code field is required." / "Use 3–20 letters or digits." / "That code already exists." (unique among
codes not archived; trimmed + upper-cased); `percent_off` "Enter a whole percent from 1 to 100." / "Enter a percent
off or an amount off."; `amount_off` "Enter an amount from $1 to $1,000,000." / "Use a percent off or an amount off,
not both."; `duration` "The selected duration is invalid."; `expires_at` "The expiry must be after the start.";
`max_redemptions` "Enter a whole number from 1 to 1,000,000."; `plans`, `cycle`, `note` (≤ 500).
Audit: `Created promo code {code} ({summary})`.

### `GET /billing/promos/{id}` · `PATCH /billing/promos/{id}`

PATCH changes only the keys sent: `note`, `expires_at`, `max_redemptions` (never below the redemptions so far: "The
limit can’t be below the {n} redemptions so far.") any time; `starts_at` only while scheduled ("The start can only
change before the code starts."); terms (`percent_off`, `amount_off`, `duration`, `plans`, `cycle`,
`new_schools_only`) only until the first redemption — then 422 on that field with `reason: "terms_locked"`
("This code has been redeemed, so its discount can’t change. Duplicate it to offer different terms."). 404 when
archived. Audit: `Updated promo code {code} ({changed fields})`.

### `POST /billing/promos/{id}/pause` · `POST /billing/promos/{id}/resume` · `DELETE /billing/promos/{id}`

Pause/resume → `200 { data: PromoCode }`, 409 when already in that state. DELETE archives (final, `204`; the string
may be reused by a new code; existing redemptions keep their discount). Audit: `Paused|Resumed|Deactivated promo code
{code}`.

### `GET /billing/promos/{id}/redemptions?page=`

Newest first: `[{ tenant_id, tenant_name, redeemed_at, plan, cycle, source (dashboard|signup|console|api),
discount_given, active }]` (`active` = the school's subscription still runs this discount).

### Batches

- `GET /billing/promo-batches?page=` → `PromoBatch[]`: `{ id, prefix, count, used, summary, note, status
(active|paused|expired|archived), expires_at, discount_given, created_at }`.
- `POST /billing/promo-batches` `{ prefix?, count, …terms }` → `201`. `count` 1–500 ("Enter a whole number from 1 to
  500."), `prefix` ≤ 12 letters or digits ("Use up to 12 letters or digits."). Each code = PREFIX + 8 crypto-random
  characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, single-use (`max_redemptions = 1`). Audit: `Created {n}
single-use promo codes ({summary})`.
- `GET /billing/promo-batches/{id}`; its codes: `GET /billing/promos?batch={id}`.
- `GET /billing/promo-batches/{id}/export` → CSV `code,status,redeemed_by,redeemed_at` (formula-guarded). Audited.
- `POST …/{id}/pause|resume`, `DELETE …/{id}`: the batch and all its live codes. Audit: `Paused|Resumed|Deactivated a
batch of {n} promo codes`.

Console UI: filters, tab, search, page and the open drawer (`drawer=new|edit|duplicate|detail|batch`, `id`) are in the
URL (`/plans?section=promos&view=codes|batches&status=&q=&page=`).
