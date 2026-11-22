# Extensions

Types: `src/features/extensions/types.ts` · Mock: `src/features/extensions/mock.ts` · Tests: `src/features/extensions/extensions.test.tsx`

The paid add-on catalogue. Extension keys are opaque strings (`ai`, `rooms`, …) from the catalogue seeder.
Install counts, MRR and attach rates are **computed server-side** so every screen reports the same numbers.

Permission: reads `billing.view`, writes `billing.manage`.

## Rules (server-side)

- `included_plans` — plans that get the extension free. Defaults come from the catalogue's `free_from` plan (that plan and above);
  once staff set it, the stored list wins. **Plan entitlements and the tenant drawer read the same table**: for an extension with
  `gates_module: true` the tenant module is on for exactly these plans (unless an entitlement override says otherwise).
- Money follows billing exactly: `paying_installs` = tenants billed for it as an add-on (added, not included by their
  plan, not comped, available) or covered by the all-access bundle; `free_installs = installs − paying_installs`.
- A row's `mrr` = the locked prices of its billed add-ons (bundle revenue is counted once, in the summary's
  `bundle_mrr`). `attach_pct = installs ÷ tenants` (installs include free-by-plan and comps).
- Hidden extensions stay installed (and billed) for existing tenants, can't be added by new ones, and are left out of
  the bundle comparison.

## `GET /extensions`

Paginated `Extension[]` (the catalogue is small — the console asks for `per_page=100`).

`Extension`: `key, name, category, blurb, features[], offer_note, module, gates_module, price, status (Live|Beta|Hidden), hidden, included_plans[], installs, paying_installs, free_installs, mrr, attach_pct`.
`features[]` = what schools get today, derived from the platform's capabilities (the dashboard store's `perks[]` and
coursiva.com's pricing show the same list); `offer_note` (null when nothing is held back) tells staff what isn't
offered and how to change it. `drm` is **Video protection**: five protections always, plus "Studio-grade DRM (Widevine
& FairPlay)" only while `drm_encryption` is available; otherwise `offer_note` is e.g. "DRM: not offered — add a Mux DRM
configuration ID to include it." The catalogue row shows both.

## `GET /extensions/summary`

`{ data: { mrr, bundle_mrr, bundles, paying_installs, free_installs, tenants, tenants_with_any, attach_pct, avg_per_tenant, trial_conversion_pct, extensions, catalogue_extensions, categories } }`

- `mrr` = what billing charges each month for extensions: every billed add-on at its locked price (hidden extensions
  too) + `bundle_mrr` (bundle price × `bundles` tenants on the bundle).
- `tenants_with_any` = **paying customers**: tenants billed for an add-on or the bundle, or trialling one. Plan-included
  and comped extensions don't count. `attach_pct = tenants_with_any ÷ tenants`; `avg_per_tenant = mrr ÷ tenants_with_any`.
  Console labels: "Attach rate — {n} of {tenants} tenants pay for or trial at least one (plan-included don't count)",
  "Avg per paying tenant — {extensions} of {catalogue_extensions} extensions offered now".
- `extensions` = offered now (not hidden in the console or by platform availability); `catalogue_extensions` = all.

## `GET /extensions/export`

CSV attachment `extension-revenue.csv` (extension, category, status, price, free on, installs, paying, free, MRR, attach %).
Audit: `Exported extension revenue for {n} extensions` (Billing).

## `GET /extensions/{key}`

`{ data: Extension }`. 404 `Extension not found.`

## `PATCH /extensions/{key}`

Body any of `{ price: int, hidden: bool }` → `{ data: Extension }`.

| Field    | Rule (422 message)                                                           |
| -------- | ---------------------------------------------------------------------------- |
| `price`  | whole number 1–999 — "The price must be a whole number between $1 and $999." |
| `hidden` | boolean                                                                      |

Audit (Billing): `Changed {name} price from ${a} to ${b}/mo` · `Hid {name} from the extension catalogue` · `Published {name} in the extension catalogue`.

## `PUT /extensions/{key}/plans`

Body `{ plans: ["Growth", "Scale"] }` (array; may be empty = paid on every plan) → `{ data: Extension }`.
Duplicates are dropped and the list is stored in plan order. 422 `plans`: "Choose plans from Launch, Growth and Scale."

Side effects: tenant module access and `GET /entitlements` change for gating extensions; tenants on a newly-included plan stop being billed for it.

Audit (Billing), one entry per direction: `{name}: included free on {plans}` · `{name}: now charged on {plans}`.

## Settings

### `GET /extensions/settings`

`{ data: { bundle_price, by_plan: [BundlePlanValue], trial_days (0|7|14|30), rules: [{ key, label, description, enabled }] } }`

`by_plan` (Launch, Growth, Scale) is the bundle's value per plan, the one server function the school dashboard also uses
(`GET /workspace` `bundle_separate_price` / `bundle_saving` / `bundle_saving_pct` for the school's plan):
`BundlePlanValue = { plan, bundle_price, separate_price, saving, saving_pct, extensions[] }`.

- `separate_price` = monthly list prices of every **offered** extension (not hidden, not hidden by platform
  availability; Live and Beta — the store sells both) that the plan does **not include**; `extensions[]` are their keys.
- `saving = separate_price − bundle_price` (may be ≤ 0); `saving_pct` = whole percent of `separate_price`, 0 unless
  `saving > 0`. Monthly basis (annual billing multiplies both by 12).
- The console's All-access bundle tab shows a per-plan table (separately → saving) and, for every plan with
  `saving ≤ 0`, the warning "On {plan} the bundle costs {amount} more than buying every extension; schools on {plan}
  won't be shown it as a saving." The dashboard only shows the bundle as a deal when `saving > 0`, and prompts a switch
  only when a school's billed add-ons (four or more) cost more than the bundle.
- The former single `separate_price` / `bundle_discount_pct` (all 12 list prices, plan-included and unavailable ones
  too) are removed.

Rule keys: `self_serve`, `prorate`, `retain_data`, `auto_include_on_upgrade`.

### `PATCH /extensions/settings`

Body any of `{ bundle_price: int, trial_days: 0|7|14|30, rules: [{ key, enabled }] }` → `{ data: ExtensionSettings }`.

| Field                                 | Rule (422 message)                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| `bundle_price`                        | whole number 1–9999 — "The bundle price must be a whole number between $1 and $9,999." |
| `trial_days`                          | one of 0, 7, 14, 30 — "Choose no trial, 7, 14 or 30 days."                             |
| `rules.{i}.key` / `rules.{i}.enabled` | known key / boolean                                                                    |

Audit (Billing): `Changed all-access bundle price from ${a} to ${b}/mo` · `Set the extension free trial to {n days|no trial}` ·
`Turned on|off extension selling rule "{label}"`.

## Related

- One-off comps for a single tenant: `POST|DELETE /tenants/{id}/extensions/{key}/comp` ([tenants.md](tenants.md)).
