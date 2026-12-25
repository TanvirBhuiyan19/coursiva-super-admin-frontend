# Console settings

Types: `src/features/settings/types.ts` · Mock: `src/features/settings/mock.ts` · Tests: `src/features/settings/settings.test.tsx`

The Settings screen has two kinds of settings:

| Kind                                               | Where it lives                           | API                             |
| -------------------------------------------------- | ---------------------------------------- | ------------------------------- |
| **Personal appearance** — brand colour, light/dark | The browser (`useUi()` → `localStorage`) | None. Never sent to the server. |
| **Platform settings** — everything below           | Shared server-side records               | This document                   |

Permissions: every `GET` needs `platform.view`; every write needs `platform.manage`.

## Platform settings

### `GET /settings`

`{ data: PlatformSettings }` (the `platformSettings` singleton):

| Field                                                | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `support_email`                                      | email                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `primary_domain`                                     | hostname, **must be a verified platform domain** (`coursiva.io`, `coursiva.com`, `coursiva.app`) — new tenants get `{slug}.{primary_domain}`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `trial_days`                                         | integer 0–90 — free-trial length of new schools (the **single source**: the same value as `GET /billing/pricing` → `trial_days`; 0 = schools pay the first period at sign-up)                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `trial_requires_card`                                | bool, default `true` — sign-up needs a card before the trial starts (the trial deposit below, kept and credited). `false` restores card-less trials (they pause at the trial's end until a card is added)                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `card_check_amount`                                  | integer `0` or 50–10000, default `100` (missing = `100`; only a stored `0` turns it off) — UI label **“Trial deposit”** (key unchanged): charged at checkout in minor units of the **platform billing currency** (`billing_currency`; Stripe's minimum is 50 = $0.50 in USD), credited to the first payment, refunded on a trial cancel / school closed in its trial / console end-trial with refund. Stripe: exactly this amount, never taxed. Paddle: this amount + applicable tax (only the amount is credited). `0` = no deposit: the card is checked (Stripe SetupIntent / Paddle card-required trial), nothing charged or refunded. New sign-ups only |
| `billing_currency`                                   | read-only ISO code (`USD` today; backend config `coursiva.billing.currency`) — the currency Coursiva bills schools in. Show `card_check_amount` as `amount / 100` in it. Ignored by `PATCH`                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `default_plan`                                       | `Launch` · `Growth` · `Scale`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `dunning_retries`                                    | integer 1–5 — failed-payment retries before suspension                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `auto_suspend`                                       | bool                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `require_staff_two_factor`                           | bool                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `enforce_sso`                                        | bool — **always false for now**: there is no staff identity provider, so `true` is a 422 (`Staff single sign-on isn’t available yet — …`); the console shows the toggle disabled                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `session_hours`                                      | `4` · `8` · `12` · `24`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `weekly_digest`, `billing_alerts`, `incident_alerts` | bool                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

### `PATCH /settings`

Body: any subset of the fields above (the client sends only changed fields). → `{ data: PlatformSettings }`.

422 per field, e.g. `trial_days: The trial length must be between 0 and 90 days.`,
`card_check_amount: Use $0 for no deposit, or at least $0.50.` (1–49) or `The trial deposit can be $0, or from $0.50 to $100.00.` (anything else out of range),
`primary_domain: coursiva.dev isn’t a verified platform domain. Verify its DNS first (…)`. The UI shows them inline.

Audit (Security), listing the fields that actually changed: `Updated platform settings: trial length, SSO enforcement`.

### Sections and the full field list

The screen groups `PlatformSettings` into sections (`SettingsSection`); each has its own Save, Restore defaults and
"Where these values are read". Every field below is also accepted by `PATCH /settings`.

| Section         | Fields (wire names) and rules                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `platform`      | `platform_name` (2–60) · `support_email` · `primary_domain` (above) · `help_centre_url` (https URL or `''`) · `default_timezone` (IANA zone, e.g. `Europe/London`)                                                                                                                                                                                                                                                                                                        |
| `signup`        | `public_signup` (bool) · `default_plan` · `trial_days`, `trial_requires_card`, `card_check_amount` (above) · `reserved_subdomains` (≤ 200 of `a-z0-9-`, 1–40 each; added to the built-in list, which can't be removed) · `min_subdomain_length` (3–20)                                                                                                                                                                                                                    |
| `branding`      | `default_brand_color` (`#RRGGBB`) · `default_data_region` (`US` · `EU` · `APAC`) · `footer_text` (≤ 300) · `document_accent_color` (`#RRGGBB`, default `#4F46E5`: the accent of invoice and credit note PDFs) · `marketing_brand` (`auto` · `logo` · `name` · `logo_name`, default `auto`: see [Marketing site brand](#marketing-site-brand)). Read-only here: `brand_assets` (see below; the Logo is the documents' logo)                                                |
| `legal`         | `legal_company_name` (≤ 160) · `legal_address` (≤ 300; one line per line on documents) · `legal_tax_id` (`''` or 2–40 of letters, digits, space, `. - /`) · `legal_tax_id_label` (≤ 20, e.g. `VAT`; `''` prints “Tax ID”) · `legal_website` (https URL or `''`) · `terms_url`, `privacy_url` (https URL or `''`) · `social_links` (≤ 10 https URLs). Platform emails and invoices show them. (Page SEO and analytics belong to the marketing and school sites, not here.) |
| `email`         | `mail_from_name` (1–80) · `mail_from_address` (email) · `mail_reply_to` (email or `''`) · `email_footer` (≤ 500)                                                                                                                                                                                                                                                                                                                                                          |
| `security`      | `require_staff_two_factor` · `enforce_sso` · `session_hours` · `idle_lock_minutes` (above) · `console_ip_allowlist` (≤ 50 IPv4/IPv6 addresses or CIDR ranges; **422 when it would lock out the request's own IP**) · `impersonation_requires_reason` (bool) · `impersonation_max_minutes` (15–240) · `google_one_tap_schools` (bool, default `false`) · `google_one_tap_hosts` (≤ 200 host names, see [Google One Tap](#get-settingsgoogle-one-tap))                      |
| `billing`       | `billing_provider` (below) · `dunning_retries` · `auto_suspend` (above) · `invoice_paper_size` (`auto` · `a4` · `letter`; auto = Letter for schools in North America, else A4) · `invoice_footer_note` (≤ 300) · `invoice_payment_terms` (≤ 500)                                                                                                                                                                                                                          |
| `notifications` | `weekly_digest`, `billing_alerts`, `incident_alerts`                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `sounds`        | `sounds_console`, `sounds_dashboard`, `sounds_school_sites` (bool, default `true`) · `sounds_marketing_site` (bool, default `false`) · `sounds_volume` (integer 5–100, default `40`). See [UI sound effects](#ui-sound-effects)                                                                                                                                                                                                                                           |
| `maintenance`   | `maintenance_mode` (bool) · `maintenance_message` (≤ 300, **required when turning maintenance on**) · `maintenance_exempt_tenants` (≤ 100 existing tenant ids)                                                                                                                                                                                                                                                                                                            |

Shipped defaults (as `GET /settings/meta` reports them): `platform_name` app name · `support_email`, `mail_from_address`,
`mail_from_name`, `default_plan`, `trial_days`, `idle_lock_minutes`, `dunning_retries`, `auto_suspend` from config ·
`primary_domain` none and `billing_provider` `stripe` (both not resettable → `default: null`) · `default_timezone` `UTC` · `public_signup` `true` ·
`trial_requires_card` `true` · `card_check_amount` `100` ·
`min_subdomain_length` `3` · `default_brand_color` `#4F46E5` · `default_data_region` `US` · `require_staff_two_factor`,
`enforce_sso`, `google_one_tap_schools` `false` · `session_hours` `12` · `impersonation_requires_reason` `true` · `impersonation_max_minutes` `30` ·
notifications `true` · sounds as above · `maintenance_mode` `false` · strings `''` · lists `[]`.

Normalisation: emails and `primary_domain` lowercased, strings trimmed, `default_brand_color` uppercased; list items
trimmed, blanks and duplicates dropped (`reserved_subdomains` lowercased). A list longer than its limit is a 422 on the
field (`console_ip_allowlist: Add up to 50 IP addresses or CIDR ranges, like 203.0.113.0/24.`); an invalid item is a 422 on
`{field}.{index}` with the same message — the UI shows either on the list. Cross-field 422s:
`maintenance_message: Tell tenants what’s happening before turning maintenance on.` and
`console_ip_allowlist: Your own address ({ip}) isn’t on the list — saving it would lock you out.` and, when an operator
without 2FA turns the requirement on,
`require_staff_two_factor: Turn on two-factor authentication for your own account first (Account → Security) — requiring it now would lock you out.`

### UI sound effects

Section `sounds` (between `notifications` and `maintenance`) decides where short click sounds play. The full contract
is `backend-golang/docs/ui-sounds.md`; Laravel and Go serve the same one.

| Key                     | Default | Effect (`GET /settings/meta`)                                                                             |
| ----------------------- | ------- | --------------------------------------------------------------------------------------------------------- |
| `sounds_console`        | `true`  | Clicks in the platform console                                                                            |
| `sounds_dashboard`      | `true`  | Clicks in school dashboards                                                                               |
| `sounds_school_sites`   | `true`  | Lets schools turn sounds on for their site (Site builder → Settings); off here = off on every school site |
| `sounds_marketing_site` | `false` | Clicks on the marketing site                                                                              |
| `sounds_volume`         | `40`    | Loudness of every interface sound (percent)                                                               |

- 422: the booleans `Must be on or off.`; `sounds_volume: Volume must be between 5 and 100.`
- Audit labels: `console sounds`, `dashboard sounds`, `school site sounds`, `marketing site sounds`, `sound volume`.
- Read by: `GET /auth/me` → `ui_sounds` (console, see [auth.md](auth.md)), `GET /tenant/auth/me` → `ui_sounds` (dashboard,
  plus `school_sites`), `GET /site` → `ui_sounds` (school sites), `GET /marketing/branding` → `ui_sounds`.
- After a change (or a section reset that changes them): `sounds_marketing_site` / `sounds_volume` revalidate the marketing
  tag `m:branding`; `sounds_school_sites` / `sounds_volume` queue a revalidation of every ready school's `t:<slug>:content`.
- UI: four toggles and a Volume slider (5–100, step 5) with its value shown and a **Preview sound** button that plays the
  `tap` sound at the chosen, unsaved volume (even while console sounds are off; not while this device has muted sounds).
- Each staff member can mute sounds on their own device (Account → Sound effects, `localStorage` `coursiva.sounds`); the
  switch is hidden while `sounds_console` is off.

### `billing_provider`

Where schools check out and pay their subscription (dashboard Plan & billing) — for **new** checkouts only; schools
already subscribed keep theirs until their subscription ends there. Values:

| Value    | Who bills                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------ |
| `stripe` | Coursiva charges cards itself (default; always available)                                              |
| `paddle` | Paddle Billing, merchant of record: collects the payment, handles sales tax/VAT and issues the invoice |

- Not resettable: `GET /settings/meta` reports `default: null` and Restore defaults (`POST /settings/sections/{section}/reset` for `billing`)
  leaves it. The shipped value is `stripe`. The screen never counts it as "changed from default".
- `PATCH /settings` with a changed value (in this order):
  - 422 `billing_provider`: `Choose Stripe or Paddle.` for any other value;
  - 403 `Changing the billing provider needs the billing.manage permission.` (on top of `platform.manage`);
  - 422 `billing_provider`: `Connect Paddle in Platform → Connections first.`
    while that connection isn't set up (see [platform.md](platform.md#connections)).
- `effect`: `Where schools check out and pay their subscription (dashboard Plan & billing); schools already subscribed keep theirs`.
  Audit label: `billing provider`.
- UI: first field of Billing & dunning, a segmented control (Stripe · Paddle). It names the providers
  whose connection isn't set up (from `GET /platform/connections`, linking to Connections) but leaves them selectable —
  the 422 above shows on the field. Without `billing.manage` the control is disabled with an explanation.

The same `impersonation_*` settings drive `POST /tenants/{id}/impersonate` (optional `reason`, required while
`impersonation_requires_reason` is on; the session lasts `impersonation_max_minutes`) — see tenants.md.

List fields are sent whole (the new list replaces the old one). Audit (Security) names the changed fields, as above;
turning maintenance on or off is its own entry: `Turned maintenance mode on — tenant dashboards and school sites answer 503` /
`Turned maintenance mode off`.

Switching `maintenance_mode` **on** takes every school offline, so it needs a password confirmed in the last 15 minutes
(`423 password_confirmation_required`, see [auth.md](auth.md)) in both backends; switching it off doesn't. The console
asks for `MAINTENANCE` typed back in a dialog that names how many schools go offline (all schools minus the exempt ones).

### `GET /settings/google-one-tap`

`platform.view` → `{ data: GoogleOneTapSetup }`. Google only shows One Tap on origins listed in the OAuth client's
**Authorized JavaScript origins**, and allows no wildcards — so every school host needs its own entry. One Tap is for
school sites only (the marketing site has no sign-in): a school site offers it while the platform Google OAuth app
(connection `oauth_google`) is connected, `google_one_tap_schools` is on and its host is in `google_one_tap_hosts`. Schools can still turn it
off for their own site (dashboard `PATCH /api/v1/tenant/settings/sign-in`).

| Field                 | Meaning                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `connected`           | the `oauth_google` connection is connected                                                                                 |
| `schools_enabled`     | `google_one_tap_schools`                                                                                                   |
| `offered_to_learners` | learners see One Tap on at least one listed school site now (connected, schools enabled, at least one listed primary host) |
| `marketing_origin`    | always `null` — One Tap is for school sites only; the key stays for compatibility                                          |
| `javascript_origins`  | each listed host's origin — exactly what goes into Authorized JavaScript origins                                           |
| `redirect_uri`        | the client's Authorized redirect URI                                                                                       |
| `hosts[]`             | `{ host, origin, school: { id, name } \| null, primary }` per listed host                                                  |

`primary: false` or `school: null` means the host isn't a school's verified primary host — One Tap only works there, so
the console flags the row. `google_one_tap_hosts`: lower-cased host names (`learn.example.com`, `amplify.coursiva.io`; a
single label and `*.localhost` are allowed for development), no scheme, port, path or wildcard;
an invalid item is a 422 on `google_one_tap_hosts.{index}`:
`Add up to 200 school hosts, like learn.example.com (no https://, path or wildcard).` Audit labels:
`Google One Tap on school sites`, `One Tap school hosts`.

The Security section shows the setup as a card: the steps (connect Google in Platform → Connections; add each origin
under Authorized JavaScript origins and the redirect URI under Authorized redirect URIs; turn the setting on and list the
hosts), the origins with copy buttons and a copy-all, the redirect URI and each host's status.

### `GET /settings/meta`

`{ data: { fields: [{ key, section, default, effect }] } }`: every field's section, its shipped default (JSON; `null`
when it has none or can't be restored, like `primary_domain`) and **where the value is read** (plain text such as
`Marketing sign-up (POST /signup) and subdomain checks`). The screen uses it for the "changed from default" counts,
Restore defaults and the "Where these values are read" list. Not translated. `key` is the snake_case setting name as a
**value** (`public_signup`); the API client camelises object keys only, so `useSettingsMeta` maps it to the app key.

### `POST /settings/sections/{section}/reset`

Restores the shipped defaults of every field in the section that has one → `{ data: PlatformSettings }`. `404` unknown
section. Audit (Security), only when something changed: `Restored the default {section} settings ({fields})` — `{section}`
is the section key, e.g. `Restored the default signup settings (trial length)`.

### Brand assets

`brand_assets` in `GET /settings`: `[{ slot, url, updated_at }]` for `logo`, `logo_dark`, `favicon`, `og_image`
(`url` null when not uploaded).

- `POST /settings/brand-assets/{slot}` — multipart `file`: PNG, JPEG or WebP, ≤ 2 MB (`favicon` ≤ 512 KB). **SVG is
  refused**: it can carry script, and served from the platform's origin that would be stored XSS against every operator
  and tenant. 422 `file`: `Choose an image to upload.` · `That image is too large (max 2 MB).` (`512 KB` for the favicon) ·
  `Upload a PNG, JPEG or WebP image. SVG isn’t accepted: it can carry script.` Replacing an asset deletes the previous file. → `{ data: BrandAsset[] }`.
  Audit (Security): `Uploaded the platform {slot label}`.
- `DELETE /settings/brand-assets/{slot}` → `{ data: BrandAsset[] }`. Audit: `Removed the platform {slot label}`.

Where the images are read (the help text under each upload says the same — keep them in sync):

| Slot        | Readers                                                                                                               |
| ----------- | --------------------------------------------------------------------------------------------------------------------- |
| `logo`      | Console sign-in and lock screens, console sidebar (when there is no `logo_dark`), platform email header, coursiva.com |
| `logo_dark` | Console sidebar (dark in both themes) and the sign-in / lock screens in dark theme; falls back to `logo`              |
| `favicon`   | Console browser tab, coursiva.com                                                                                     |
| `og_image`  | Link previews of coursiva.com pages (`og:image`)                                                                      |

The console reads `logo`, `logo_dark` and `favicon` from the public `GET /platform/branding` ([auth.md](auth.md)); coursiva.com
reads them through the marketing API. After an upload or removal the console updates its cached branding from the
response (the public endpoint is HTTP-cached for 5 minutes, so other browsers and coursiva.com see it within that).

### `GET /settings/documents/preview?kind=invoice|credit_note` (`platform.view`)

A sample invoice or credit note PDF (`inline; filename="invoice-preview.pdf"`) drawn with the **saved** brand, legal
and billing-document settings, to an example school. Nothing is stored. 422 for another `kind`; 30 a minute per staff
member. Settings → Branding, Legal and Billing show **Preview invoice PDF** and **Preview credit note PDF**. Issued
documents keep the details they were issued with (a snapshot taken at issue), so a change here only affects new ones.

### `POST /settings/email/test`

Sends a test email with the saved email settings to the signed-in staff member → `202 { data: { sent_to } }`.
Throttled (5 per 10 minutes → `429`). Audit (Security): `Sent a test platform email to {address}`.

## Integration marketplace

### `GET /settings/integrations`

```json
{
  "data": {
    "live_apps": 54,
    "categories": 20,
    "policies": [],
    "adoption": [{ "name": "Stripe", "category": "Payments", "tenants": 9, "total_tenants": 10, "note": "…" }],
    "requests": [{ "id": "rq_kajabi", "name": "Kajabi import", "requests": 3, "on_roadmap": false }]
  }
}
```

`policies` is always empty: the old `byo_processor`, `hris_scale_only`, `proctoring` and `self_hosted` policies were folded into
[feature availability](platform.md#feature-availability) (`pay_stripe`, `sso`, `exams`; `self_hosted` enforced nothing and is gone).
Adoption counts are computed from tenant connections.

### `POST /settings/integrations/requests/{id}/roadmap`

Marks a tenant request as on the roadmap (requesters are notified on launch) → `{ data: IntegrationSettings }`.
Audit (Security): `Added "{name}" to the integration roadmap`.

## Tax & invoicing

### `GET /settings/tax`

`{ data: { stripe_tax, tax_inclusive, invoice_prefix, next_invoice_number, min_next_invoice_number, next_invoice_preview, regions: [{ id, region, kind, rate, status, active_from, expires_at }], registrations_available, handled_by } }`

SaaS tax on **Coursiva's invoices to schools** (school checkout tax is separate):

- `stripe_tax`: Stripe Tax calculates tax on renewals and one-off invoices of schools that pay by card through Stripe, from each
  school's billing profile (dashboard → Plan & billing → Billing profile), after the invoice is issued and before it is charged. A school
  without an address is charged without tax (`tax_status: no_address`) and sees a banner; a renewal is never blocked. When paid, a Stripe
  Tax transaction is recorded; a refund reverses the refunded part. The console labels this switch **Charge tax on school
  purchases**: when off, schools pay no tax on any Coursiva purchase — the checkout quote and first period at marketing checkout
  (`tax_mode: "off"`, no tax row), renewals, add-ons, one-off invoices and domain charges all carry `tax: 0, tax_status: "off"`, and
  the billing profile no longer asks for an address. The card-first trial deposit on Stripe is never taxed either way. While
  a merchant of record (Paddle) bills schools (`handled_by` set) the switch is disabled: Paddle always collects tax itself, and
  its trial deposit is the console amount + applicable tax.
- `tax_inclusive`: price-book prices include tax (the tax is carved out instead of added).
- `regions` are the platform Stripe account's **tax registrations** (`GET /v1/tax/registrations`, cached 10 minutes): `region` = ISO
  country, `kind` = Stripe's registration type, `rate` always null (Stripe computes it per invoice). `registrations_available` is false
  when Stripe isn't connected or unreachable.
- `handled_by`: `paddle` when a merchant of record bills schools and collects tax itself; the toggles are shown
  disabled ("handled by {provider}") and `regions` is empty.

### `POST /settings/tax/regions`

Permission `platform.manage` **and a password confirmed in the last 15 minutes** (423 `password_confirmation_required`). Body
`{ country (ISO-2), type, active_from? (date, today or later) }` → `{ data: TaxSettings }`. Creates the registration on Stripe.
409 under a merchant of record · 503 when Stripe isn't connected · 422 `country` with Stripe's refusal.
Audit (Billing): `Added a {type} tax registration for {country} on Stripe Tax`.

### `PATCH /settings/tax`

Body: any of `{ stripe_tax, tax_inclusive, invoice_prefix, next_invoice_number }` → `{ data: TaxSettings }`.
422: `invoice_prefix` (1–8 of `A–Z 0–9 -`), `next_invoice_number` (integer ≤ 999999 and **greater than the last issued number** —
numbering is sequential and gap-free), `stripe_tax`, `tax_inclusive`.
Audit (Billing): `Updated tax & invoicing: Stripe Tax off, invoice numbering → CV-020300`.

### `DELETE /settings/tax/regions/{id}`

`204`. Permission `platform.manage` **and a recent password** (423). `id` is Stripe's registration id; the registration ends at Stripe now
(`expires_at=now`), so new invoices there carry no tax. 404 unknown id.
Audit (Billing): `Ended the {country} tax registration on Stripe Tax: new invoices there carry no tax`.

## Payments (school payment modes)

How schools may take learner payments: **Coursiva Stripe Connect** (`connect`: Coursiva's platform key, the `Stripe-Account`
header, the application fee) or the school's **own Stripe keys** (`own_keys`: the school's key, no header, no fee). This is the
platform default; each school can be overridden in the tenant drawer ([tenants.md](tenants.md) → Payments policy). Stored as the
platform setting `payments.school_modes`. The console shows it as Settings → Payments (`?section=payments`).

### `GET /settings/payments`

Permission `platform.view`. `{ data: { school_modes: { connect: bool, own_keys: bool } } }`. Default `{ connect: true, own_keys: false }`
(today's behaviour). The keys are fixed words, never data values.

### `PUT /settings/payments`

Permission `platform.manage` (the console's settings permission; the backend names it `settings.manage` internally) **and a password
confirmed in the last 15 minutes** (423 `password_confirmation_required` → the console's password prompt, then one retry).
Body `{ school_modes: { connect, own_keys }, reason }` → `{ data: { school_modes } }`. 422: `school_modes.connect`,
`school_modes.own_keys` (booleans), `reason` (10–500 characters). Audit (Billing, action `payments.school_modes_updated`):
`Updated school payment modes: {changes}. Reason: {reason}`.

Turning a mode off **never stops money already in motion**: renewals, instalments, dunning retries, refunds, disputes, payouts and
the billing portal keep using the account recorded on the order. It only blocks new checkouts, upsells and new plan or membership
sign-ups with `payments_unavailable` ("This school isn't taking payments right now.").

## Image delivery (Storage)

Every image is stored once, as a WebP master (PNG for logos) in the public assets bucket. An image CDN in front of the bucket
resizes it per screen for `srcset`s — always `format=webp`, never AVIF or `format=auto`. **Cloudflare** Image Transformations
is the default (`https://{host}/cdn-cgi/image/width={W},quality={Q},format=webp,fit=scale-down/{key}`); **Bunny** Optimizer
is the backup/scale option, switchable at any time (`https://{host}/{key}?width={W}&quality={Q}&format=webp`; turn on WebP and
the Dynamic Image API on the pull zone). Stored as the platform setting `images.delivery` `{ provider, host, enabled, quality }`; `{Q}` is `quality` (60–90, default 80); off
(or no host) means every `srcset` is null and pages load the master. The console shows it on Video & storage → Storage
(`/platform/media?section=storage`, below the storage connection), card `#setting-image-delivery`, with a warning while it is off in production.

### `GET /settings/image-delivery`

Permission `platform.view`. `{ data: { provider: 'cloudflare' | 'bunny', host: string | null, enabled: bool, quality: number, production: bool,
probe_url: string | null, has_bunny_api_key: bool } }`. Default `{ provider: 'cloudflare', host: null, enabled: false, quality: 80 }`.
`production`: the API runs in production. `probe_url`: what Verify requests. `has_bunny_api_key`: a Bunny API key is stored
(the key itself is never returned).

The card shows a **Bunny API key** password field while Bunny is chosen. With a key stored it shows "Key saved" and a
**Replace key** action instead of the field (the key is never displayed or prefilled); an empty field keeps the stored key.

### `PUT /settings/image-delivery`

Permission `platform.manage` **and a password confirmed in the last 15 minutes** (423 `password_confirmation_required`). Any of
`provider`, `host`, `enabled`, `quality`, `bunny_api_key` → the resource. `quality`: an integer 60–90 (422 “Choose a quality from 60 to 90.”); the card offers 60–90 in steps of 5, 80 recommended. `bunny_api_key` is write-only: the Bunny account API key used to
purge Bunny's cache when an image is replaced or deleted; it replaces the stored one (sealed at rest), absent keeps it, and it
is never read back (only `has_bunny_api_key`). 422 `bunny_api_key` when it is empty or malformed. 422: `provider` (“Choose Cloudflare or Bunny.”), `host` (a public host name: no
scheme, port, path, IP literal, `localhost` or `.local`/`.internal`/`.lan`/`.home.arpa` name — “Enter the public host name
images are served from, like images.example.com.”; a bucket's own address `*.r2.cloudflarestorage.com`, `*.r2.dev` or `*.amazonaws.com` — “That is the bucket's own address, and it can't resize images. Connect a custom domain to the bucket (like images.example.com) and enter that.”; `enabled: true` without one — “Enter the host before turning image delivery
on.”). Saving with a host writes the probe (a 1×1 platform master `platform/img/{id}.webp`; 503 `storage_unavailable` without a
bucket in production). Takes effect on the next request. Audit (Security, `platform.image_delivery_updated`):
`Image delivery {on|off} ({Cloudflare|Bunny}, {host|no host})`.

### `POST /settings/image-delivery/verify`

Permission `platform.manage` and a recent password (423). Body `{ provider?, host? }` (the draft; absent → the saved values;
validated as above). Requests the probe at width 16, WebP: Cloudflare is ok with 200, `image/webp` and a `cf-resized` header
without `err=`; Bunny with 200, `image/webp` and a decoded width ≤ 16. Public addresses only (checked after DNS), no redirects,
10 s timeout, 1 MB cap. → `{ data: { ok, resized, reason: string | null, url } }` — a failed check is `ok: false` with a short
`reason`, never an error. Nothing is saved.

### `default_timezone` — where it is read

The time zone a **new** school starts with (`site.timezone`, set by the tenant seeder only when absent; existing schools are never
changed): the sign-up's browser time zone when the marketing sign-up (or the console's create-tenant `timezone`) sent a valid IANA zone,
else this setting. Readers of `site.timezone` include SMS quiet hours, analytics reports, assignment deadlines and social publishing.

### `idle_lock_minutes`

One of `5, 10, 15, 30, 60` (default `15`); `422 errors.idle_lock_minutes` = `Choose an idle lock of 5, 10, 15, 30 or 60 minutes.`
Reported to every staff user in `GET /auth/me` → `idle_lock_minutes`. Distinct from `session_hours` (absolute
session lifetime).

## Image masters

Brand asset uploads are platform masters (`platform/img/{id}.{ext}`): `logo`, `logo_dark` and `favicon` are **logo masters** (PNG), `og_image` a **share master** (JPEG 1200 × 630). Each `brand_assets[]` row adds `image`; `url` has no `?v=` for a master. (README → Image descriptors)

## Marketing site brand

`marketing_brand` (Branding section; 422 `Choose Auto, Logo, Name or Logo and name.` for anything else) chooses what the
marketing site's header, mobile menu, footer and checkout header show, with the same four options and rule as a school's
header Brand option (tenant dashboard → Site builder → Header → Brand):

| Value       | Label              | Shows                                                      |
| ----------- | ------------------ | ---------------------------------------------------------- |
| `auto`      | Auto (recommended) | The Logo brand asset when uploaded, else the platform name |
| `logo`      | Logo               | The logo alone (the name when no logo is uploaded)         |
| `name`      | Name               | The platform name alone (with its initial tile)            |
| `logo_name` | Logo and name      | The logo and the platform name side by side                |

The name is `platform_name`. Both reach the site in `GET /marketing/branding` as `brand` and `name`
(marketing-site `docs/api/branding.md`); a change to either revalidates the marketing tag `m:branding`, and so does a
Branding section reset that moves `marketing_brand`.
