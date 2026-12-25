# Monitoring

Types: `src/features/monitoring/types.ts` · Mock: `src/features/monitoring/mock.ts` · Tests: `src/features/monitoring/monitoring.test.tsx`

Screen: Platform → Monitoring (`/platform/monitoring`, permission `platform.view`), sections `overview`, `alerts`, `api`,
`jobs`, `datastores`, `infra`, `uptime`, `logs`, `traces`, `settings` (`?section=`). URL params: `range`, `refresh=on`, `route` +
`method` (API drill-down), `service`, `level`, `q`, `requestId`, `tenantId`, `traceId` (logs), `trace` (a trace's waterfall).

The server reads Prometheus, Alertmanager, Loki and Tempo for the console (Go `internal/modules/monitoring`, Laravel
`App\Modules\Platform\Monitoring`). The browser never reaches the stack, and **no endpoint accepts PromQL, LogQL or
TraceQL**: panels are named ids from a server-side catalogue, logs are searched with validated filters that the server
turns into LogQL (escaping every value), and traces are listed with two fixed TraceQL templates.

Every read needs `platform.view`; silences and every settings write need `platform.manage`, a password confirmed in the
last 15 minutes (`423 password_confirmation_required`) and are audited (Security).

## The connection

The stack is the `monitoring` connection (Platform → Connections → Monitoring, `kind: monitoring`), verified and sealed
like every connection ([platform.md](platform.md)), else `MONITORING_*` in the server environment:

| Field                                                                    | Env fallback                    | Notes                                                                                     |
| ------------------------------------------------------------------------ | ------------------------------- | ----------------------------------------------------------------------------------------- |
| `prometheus_url` (required), `alertmanager_url`, `loki_url`, `tempo_url` | `MONITORING_{SERVICE}_URL`      | http/https, a host, no credentials, query or fragment; a path prefix is kept (proxies)    |
| `{service}_username`                                                     | `MONITORING_{SERVICE}_USERNAME` | optional; with a username the secret is a basic-auth password                             |
| `{service}_secret` (secret)                                              | `MONITORING_{SERVICE}_SECRET`   | optional; without a username it is sent as a bearer token                                 |
| `grafana_url`                                                            | `MONITORING_GRAFANA_URL`        | links only ("Open in Grafana", alert dashboards)                                          |
| `runbook_base_url`                                                       | `MONITORING_RUNBOOK_BASE_URL`   | alert runbook links become `{base}/{AlertName}.md`                                        |
| `environment`                                                            | `MONITORING_ENVIRONMENT`        | every metric and log query is filtered by `env="…"`                                       |
| `alerts_token` (secret)                                                  | `MONITORING_ALERTS_TOKEN`       | ≥ 32 random characters; Alertmanager's bearer token for `POST /api/ops/monitoring/alerts` |
| `targets_token` (secret)                                                 | `MONITORING_TARGETS_TOKEN`      | ≥ 32 random characters; Prometheus' bearer token for `GET /api/ops/monitoring/targets`    |

Verification (on save and `POST /platform/connections/monitoring/test`) reads each configured service's build info
(Grafana: `/api/health`). A failure rejects the save naming the services, never a host: "Monitoring stack rejected these
credentials: Loki refused the credentials; Tempo didn't answer at its URL".

**Guards.** Calls time out after 10 s, at most 8 run at once per process, responses over 16 MB fail, redirects are
followed only to the same scheme and host, proxies from the environment are ignored, and link-local (cloud metadata),
multicast and unspecified addresses are refused at dial time. Private and loopback addresses are allowed: the stack lives
on the private network and is entered by platform staff. Results are cached 20 s (per panel, range and step); errors
are never cached. Messages never name a host.

## Statuses

Every part answers `status`: `ok` · `empty` (it ran; no data in the range) · `unavailable` (the source isn't connected) ·
`error` (it failed or refused; `message` says why without naming a host). The console shows "No data in this range",
"{Source} isn't connected — set it up in Platform → Connections" (linking `/platform/connections?section=monitoring#conn-monitoring`)
or the message.

## `GET /monitoring/sources`

`{ data: { via: console|environment|null, environment, grafana_url, sources: [{ key, name, configured, up, latency_ms, version, message }] } }`
— `key`: prometheus, alertmanager, loki, tempo. Each configured source is pinged (cached 20 s).

## `GET /monitoring/panels?panels=a,b&range=1h[&step=60][&route=…&method=…]`

At most 16 catalogue ids (unknown → 422 `panels`); `range` one of `15m 1h 6h 24h 7d 30d` (422 `range`). `step` (seconds)
is clamped to ≥ 15 s (the scrape interval), ≤ 11,000 points and ≤ range / 10; defaults 15 s, 30 s, 2 min, 5 min, 30 min,
2 h. The window ends at `now` aligned to the step, so every viewer shares cached points. Drill-down panels
(`api.route_traffic`, `api.route_latency`) need `route` (a route template, `^/[A-Za-z0-9/_:.{}*~-]{0,200}$`) and `method`
(an HTTP method), escaped as PromQL strings.

```
{ data: { range, start, end, step, panels: [{
  id, kind: range|instant, unit, status, message, truncated,
  timestamps: [unix seconds…],                       // one shared x axis per panel
  series: [{ ref, name, unit, labels: [{ name, value }], values: [number|null…] }]   // aligned with timestamps
}] } }
```

At most 50 series per panel (`truncated: true`). `instant` panels have one timestamp and one value per series. Labels
are name/value pairs (never object keys: they reach the client unchanged). Values keep 6 significant digits.

| Section  | Panels                                                                                                                                                                                                                                       |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| overview | `stat_rps`, `stat_errors`, `stat_p95`, `stat_inflight`, `traffic`, `errors`, `latency` (p50/p95/p99), `inflight`, `instances` (refs `up`, `configured` by job), `versions`, `readiness` (refs `up`, `latency`), `readiness_latency`, `queue` |
| api      | `traffic`, `status`, `errors`, `p95`, `latency`, `client_errors`, `rate_limited`, `inflight`, `route_traffic`, `route_latency`                                                                                                               |
| jobs     | `stat_rate`, `stat_failed`, `stat_retries`, `queue_now`, `outcomes`, `by_queue`, `by_type`, `p95`, `queue_depth`, `failures`, `slowest`, `provisioning`, `mail`                                                                              |
| db       | `calls`, `p95`, `errors`, `slowest`, `platform_pool`, `platform_waits`, `tenant_pools`, `tenant_waits`, `redis_commands`, `redis_p95`, `redis_pool`, `outbound`, `outbound_failures`, `outbound_p95`                                         |
| infra    | `host_now`, `host_cpu`, `host_memory`, `host_disk`, `host_network`, `mysql_now`, `mysql_connections`, `mysql_qps`, `mysql_slow`, `mysql_buffer`, `redis_now`, `redis_memory`, `redis_ops`, `redis_hit_ratio`, `redis_evictions`, `targets`   |
| uptime   | `probes` (refs `up`, `availability`, `duration`, `tls_days`, `http_status` by probe), `history`, `duration`, `tls`                                                                                                                           |

Ids are `{section}.{panel}`. The expressions mirror `backend-golang/deploy/monitoring/grafana/dashboards` and read the
recording rules wherever one exists. Units: `reqps`, `percentunit`, `s`, `ms`, `ops`, `qps`, `short`, `bytes`, `Bps`, `d`.

## `GET /monitoring/slos`

`{ data: { status, message, slos: [{ key: availability|latency|jobs, objective, sli, budget_remaining, burn_fast, burn_slow, status }] } }`
— 30-day SLI and budget from `env:coursiva_slo_*`, burn rates over 1 h (fast) and 1 d (slow) as multiples of the budget.
`status`: `bad` (budget ≤ 0 or fast burn ≥ 14.4), `warn` (budget < 25 %, slow burn ≥ 3 or fast burn ≥ 6), `good`, `unknown`.

## `GET /monitoring/routes?range=1h`

`{ data: { status, message, range, truncated, routes: [{ surface, method, route, rps, error_ratio, client_error_rate, rate_limited_rate, p95 }] } }`
— every route template over the range, busiest first, at most 200.

## Alerts

### `GET /monitoring/alerts`

`{ data: { status, message, alerts: Alert[], counts: { critical, warning, info, pending, suppressed }, pending_status } }`

`Alert`: `id, name, severity, state (firing|pending|suppressed), summary, description, labels, starts_at, runbook_url,
grafana_url, silenced_by[], inhibited`. Firing alerts come from Alertmanager (`/api/v2/alerts`), pending ones from
Prometheus (`/api/v1/alerts`, `pending_status` is its part). The Watchdog (`severity="none"`) is left out. Critical
first. `runbook_url` is the alert's, rebased on the connection's runbook base (`{base}/{AlertName}.md`); only http(s).
`grafana_url` is the dashboard of the alert's `component`.

### `GET /monitoring/rules`

`{ data: { status, message, rules: [{ name, group, severity, state (inactive|pending|firing), health (ok|err|unknown), last_error, active, for_seconds, summary, runbook_url, last_eval_seconds_ago }] } }`
— Prometheus alerting rules; recording rules left out.

### `GET /monitoring/silences`

`{ data: { status, message, silences: [{ id, state (active|pending|expired), matchers: [{ name, value, is_regex, is_equal }], starts_at, ends_at, created_by, comment }] } }`
— active and pending first (soonest end first), then the 20 most recently ended.

### `POST /monitoring/silences`

Permission `platform.manage` + recent password (423). Body `{ matchers: [{ name, value, is_regex?, is_equal? }], duration_minutes, comment }`:
1–10 matchers (422 `matchers`; label names `^[a-zA-Z_][a-zA-Z0-9_]{0,99}$` → `matchers.{i}.name`; values one line ≤ 200,
regexes must compile → `matchers.{i}.value`); at least one matcher must match a non-empty value (no match-all silence);
`duration_minutes` 5–43,200 (`duration_minutes`); `comment` 3–500 (`comment`). Starts now. `created_by` is
`Coursiva console · {email}`. → `201 { data: Silence }`. 409 when Alertmanager isn't connected, 503 when it doesn't answer.

| Audit (Security)                                                                               |
| ---------------------------------------------------------------------------------------------- |
| `Silenced alerts matching alertname="X", env=~"prod.*" for 2 h` (`monitoring.silence_created`) |

### `DELETE /monitoring/silences/{id}`

Permission `platform.manage` + recent password. Expires the silence now → `204`. 404 for an id that isn't a UUID or
that Alertmanager doesn't know. Audit (Security): `Expired alert silence {id}` (`monitoring.silence_expired`).

## `GET /monitoring/logs`

Filters: `service` (`coursiva-api` · `coursiva-worker` · `nginx`; default both app services), `level`
(`error warn info debug`), `q` (≤ 200 characters, one line), `request_id`, `tenant_id` (`^[A-Za-z0-9._:-]{1,64}$`),
`trace_id` (16 or 32 hex), `range` (logs search at most 7 days: `30d` is capped), `limit` 1–200 (default 100),
`before` (the `ts` of the oldest line shown). Each invalid filter is a 422 on its name.

The server builds `{env="…", service=…, level=…} | request_id="…" | tenant_id="…" | trace_id="…" |~ "(?i)<escaped text>"`:
values are LogQL strings (backslash, quote and control characters escaped), and free text is matched as a regular
expression with every metacharacter escaped, so it can't add a pipeline stage.

`{ data: { status, message, lines: [{ id, ts, time, service, level, message, fields: [{ name, value }], trace_id, request_id, tenant_id }], before } }`
— newest first. `before` is the cursor for older lines (null when this page wasn't full). Lines are capped at 8 KB and 40
fields; `msg`, `level` and `time` become columns.

## Traces

### `GET /monitoring/traces?kind=slow|errors&range=1h[&min_ms=500][&limit=20]`

`slow`: `{ trace:duration > {min_ms}ms }` (`min_ms` 100, 250, 500, 1000, 2000 or 5000); `errors`: `{ status = error }`.
At most the last 24 hours. `limit` 1–50. → `{ data: { status, message, kind, traces: [{ trace_id, root_service, root_name, started_at, duration_ms }] } }`
(slow: longest first; errors: newest first).

### `GET /monitoring/traces/{id}`

`id`: 16 or 32 hex (422 `id`). → `{ data: { status, message, trace } }` with `trace`:
`{ trace_id, root_service, root_name, started_at, duration_ms, span_count, error_count, services[], truncated, spans[] }`;
spans depth-first (children by start time): `{ span_id, parent_span_id, name, service, kind, start_ms, duration_ms, depth, status (ok|error|unset), status_message, attributes: [{ name, value }] }`
(span attributes, then `resource.*`). At most 2,000 spans. `status: empty` (trace null) when Tempo has no such trace.

## Settings

Section `settings` (`?section=settings`), cards in order `mon-settings-switch`, `-advanced`, `-health`, `-general`,
`-targets`, `-channels`, `-rules`, `-history`, `-checks`, `-maintenance`, `-transfer`. URL params for the history:
`hStatus`, `hSeverity`, `page`. Reads need `platform.view`; every write needs `platform.manage`, a password confirmed in
the last 15 minutes (423) and is audited (Security). Validation errors are 422 keyed by field (`values.{key}` for
targets, `secrets.{key}` for channel secrets; the client camelizes each dot-separated segment, e.g. `secrets.bot_token`
→ `secrets.botToken`).

While monitoring is off (`effective.enabled` false) the page header shows a badge and every other section starts with a
"Monitoring is off" callout (with a link to `?section=settings#mon-settings-switch` for `platform.manage`).

### Master switch and Advanced: `GET /monitoring/settings/runtime` · `PUT /monitoring/settings/runtime`

`MonitoringRuntime`: the stored `MonitoringRuntimeSettings` plus `forced` (MONITORING_ENABLED=false on the server forces
everything off), `effective` (what applies now: `enabled`, `tracing`, `exemplars`, `collectors`, `notifications`,
`uptime_checks`), the settings `version`, each API/worker process's heartbeat (`instances`) and the last switch change
(`switched_at`, `switched_by`). `PUT` is partial: only the fields sent change; every process applies it within a few
seconds. Audit: `monitoring.switched_on` / `switched_off` when `enabled` changes, else `monitoring.runtime_updated`
("Updated monitoring settings: collector_seconds 30 → 60, …", wire names sorted; nothing when nothing changed).

| Field                                                                  | Rule                                                                     |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `enabled`                                                              | the master switch (card `mon-settings-switch`, confirms first)           |
| `tracing`, `exemplars`, `collectors`, `notifications`, `uptime_checks` | per-component toggles; each applies only while `enabled`                 |
| `sample_ratio`                                                         | 0–1 ("The sample ratio is between 0 and 1 (0.05–0.1 recommended).")      |
| `collector_seconds`                                                    | 10–600                                                                   |
| `log_max_range_hours`, `log_max_lines`, `panel_cache_seconds`          | 1–720, 10–1000, 5–300 (console limits)                                   |
| `channel_max_per_hour`                                                 | 1–1000: deliveries per channel per rolling hour; more fold into a digest |
| `group_wait_seconds`                                                   | 0–600: non-critical alerts wait, then leave as one message per channel   |
| `escalation_minutes`, `escalation_channel_ids`                         | 0–1440 (0 = off); channels required (and must exist) when > 0            |

Integers out of range answer "Enter a whole number between {min} and {max}.". The Advanced card (`mon-settings-advanced`)
saves only the changed fields, tracks unsaved changes and shows each component's effective state. The data retention of
the stack stays read-only under General.

Turning monitoring off never stops the monitoring host: the API never controls Docker. Ops stop the stack with
`deploy/monitoring/monitoring.sh down` (and start it again with `up`).

### Monitoring health: `GET /monitoring/settings/health`

`MonitoringHealth` (card `mon-settings-health`, `platform.view`, cached 10 s): `components` (Prometheus, Alertmanager,
Loki, Tempo pinged like `/monitoring/sources`; Grafana is a link only: `up` null), `webhook_token` / `targets_token`
(`{ configured, valid_format }`), `sd_targets` (enabled uptime checks served over http_sd now; 0 while uptime checks are
off), `last_alert_received_at`, `channels` (each one's last delivery), `switch` (`enabled`, `forced`, `version`,
`effective`) and `instances` (heartbeats with `lagging`: behind the settings version, `stale`: no heartbeat for 30 s).

### `GET /monitoring/settings`

`MonitoringSettingsGeneral`: environment, Grafana and runbook base URLs and where they come from (`via`), whether the
private ops endpoints have their tokens (`alerts_webhook`, `targets_sd`: `{ path, configured }`) and the shipped data
retention (`retention: [{ store, retention }]`). Read-only: the URLs and tokens are edited in Connections.

### `GET /monitoring/settings/targets` · `PUT /monitoring/settings/targets`

`MonitoringTarget[]`: `{ key, unit, value, default, min, max, choices, gauge }`. `PUT` takes
`{ values: [{ key, value }] }` (only the changed ones); values outside min–max are refused, the latency threshold must be
one of `choices` (the latency histogram's buckets: 0.25, 0.5, 1, 2.5, 5 s), and `cert_days_critical` must be below
`cert_days_warning`. Audit: "Updated monitoring targets: queue_backlog 500 → 800, …".

| Key                                                 | Unit    | Default      | Gauge on `/metrics`                                                              |
| --------------------------------------------------- | ------- | ------------ | -------------------------------------------------------------------------------- |
| `slo_availability`, `slo_latency`, `slo_jobs`       | percent | 99.9, 99, 99 | `coursiva_slo_objective{slo="availability"\|"latency"\|"jobs"}` (ratio)          |
| `slo_latency_threshold`                             | seconds | 1            | `coursiva_slo_latency_threshold_seconds`                                         |
| `http_5xx_percent`                                  | percent | 2            | `coursiva_alert_threshold{name="http_5xx_ratio"}` (ratio)                        |
| `slow_p95_seconds`, `probe_slow_seconds`            | seconds | 1.5, 3       | `coursiva_alert_threshold{name="<key>"}`                                         |
| `rate_limited_rps`                                  | rps     | 5            | `coursiva_alert_threshold{name="rate_limited_rps"}`                              |
| `queue_backlog`, `job_failures`                     | count   | 500, 5       | `coursiva_alert_threshold{name="<key>"}`                                         |
| `disk_free_percent`                                 | percent | 10           | `coursiva_alert_threshold{name="disk_free_ratio"}` (ratio)                       |
| `cert_days_warning`, `cert_days_critical`           | days    | 14, 7        | `coursiva_alert_threshold{name="<key>"}`                                         |
| `mysql_connections_percent`, `redis_memory_percent` | percent | 80, 90       | `coursiva_alert_threshold{name="mysql_connections_ratio"\|"redis_memory_ratio"}` |

The API reads the settings with a 30 s cache. The alert rules compare with the gauge and fall back to the default when it
is absent, so a change reaches the rules within a scrape plus 30 s.

### Alert channels

- `GET /monitoring/channels` → `MonitoringChannel[]` (secrets only as `{ key, configured, last4 }`, last 4 only for
  secrets of 12+ characters; never the value).
- `POST /monitoring/channels` (`kind`, `name`, `enabled`, kind fields) · `PUT /monitoring/channels/{id}` (kind fixed;
  secrets left out or empty are kept) · `DELETE /monitoring/channels/{id}` (rules stop sending to it).
- `POST /monitoring/channels/{id}/test` → `{ ok, message }`: sends a test now and records the channel's last status.
- `PATCH /monitoring/channels/{id}` (`enabled` and/or `severities`) → `MonitoringChannel`: the channel list's quick
  controls, a one-click on/off switch and which alerts it gets (`["critical"]`, `["critical","warning"]` or all three).
  A channel gets an alert only when a rule routes it there **and** the channel accepts its severity; `severities` is
  spelled out on every channel (all three when none was chosen). Takes effect at once: a new alert fans out only to
  channels that are on and accept its severity, and a delivery already queued is marked `skipped` when it runs if the
  channel no longer takes it. Nothing is written or audited when the channel already is that way. Audited
  `monitoring.channel_enabled` / `monitoring.channel_disabled` and `monitoring.channel_updated`.

| Kind        | Fields                                                                  | Rules                                                                                                                         |
| ----------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `slack`     | `secrets.url`                                                           | an incoming webhook on `https://hooks.slack.com/(services\|workflows\|triggers)/…`                                            |
| `teams`     | `secrets.url`                                                           | a public `https://` workflow webhook URL                                                                                      |
| `pagerduty` | `secrets.routing_key`                                                   | the 32-character Events API v2 key; trigger/resolve with `dedup_key` = the fingerprint                                        |
| `webhook`   | `url`, `secrets.secret`                                                 | http(s), no credentials, no metadata/link-local host (private hosts outside production only); secret ≥ 16 chars               |
| `email`     | `roles` (owner, admin, support, finance, read_only), `addresses` (≤ 20) | at least one; sent through the platform's branded mailer to active staff in those roles                                       |
| `telegram`  | `secrets.bot_token`, `chat_id`, `message_thread_id`                     | token from @BotFather (`digits:30–64 chars`); chat id numeric (e.g. `-1001234567890`) or `@channelname`; topic ≥ 0 (0 = none) |
| `whatsapp`  | `provider`, `recipients`, `parameters` + the provider's fields          | see below                                                                                                                     |

WhatsApp sends one approved template message per recipient: `recipients` 1–10 E.164 numbers (`+447700900123`),
`parameters` (at most 10, in order) fill the template's numbered placeholders from `alertname`, `status`, `severity`,
`summary`, `component`, `starts_at`, `env`, `link` (default `status, alertname, severity, summary, link`).
`provider: meta`: `phone_number_id` (5–20 digits), `template` (`[a-z0-9_]`, e.g. `coursiva_alert`), `language`
(default `en_US`), `secrets.access_token`. `provider: twilio`: `account_sid` (`AC` + 32 hex), `from`
(`whatsapp:+E.164`), `content_sid` (`HX` + 32 hex), `secrets.auth_token` (32 hex). Changing the provider drops the other
provider's secret; blank fields keep the stored value while the provider stays. The channel form shows the template to
submit (category Utility, `en_US`, name `coursiva_alert`); the steps are in the backend's `docs/monitoring.md` → Alert
channels.

Any kind takes `max_per_hour` (1–1000; 0 clears it so Advanced's `channel_max_per_hour` applies; returned as null when
not set). Errors: "Enter a whole number between 1 and 1000, or 0 for the default.".

Signed webhooks: the body is `{ version: "1", type: "alert"|"digest"|"test", title, alerts: [...] }` with headers
`X-Coursiva-Timestamp` (Unix seconds) and `X-Coursiva-Signature: sha256=<hex HMAC-SHA256 of "timestamp.body">`.
Receivers should reject timestamps more than 5 minutes old.

### Notification rules

`GET /monitoring/notification-rules` → `MonitoringNotificationRule[]` · `POST` · `PUT /{id}` · `DELETE /{id}`. A rule
matches an alert's `severity` (`critical`, `warning`, `info`) and every optional label matcher (`{ name, value,
is_regex }`, at most 10); its channels get the alert. `send_resolved` (default true), `repeat_minutes` (0 = never, else
5–10,080: a still-firing alert is sent again), quiet hours `quiet_start`/`quiet_end` (HH:MM, may cross midnight) in
`timezone` (IANA): non-critical alerts are held until the window ends, then sent as one digest per channel. Critical
alerts always go through.

### `GET /monitoring/alert-history?status=&severity=&page=&per_page=`

Paginated `MonitoringAlertEvent` newest first: `alertname`, `status`, `severity`, `component`, `summary`, `labels`
(pairs), `starts_at`, `ends_at`, `received_at`, `acked_at`, `acked_by_name`, `escalated_at` and `deliveries`
(`channel_name`, `channel_kind`, `status` queued | held (quiet hours) | grouped (group wait) | folded (over the hourly
limit: sent later as a digest) | sent | failed | skipped | suppressed (monitoring off), `attempts`, `error`,
`held_until`, `sent_at`). Events are deduplicated by fingerprint + status + start; history is kept 90 days.

### `POST /monitoring/alert-history/{id}/ack`

Acknowledges an alert (`platform.manage`, recent password): the event and the still-firing events of its fingerprint
stop repeating and never escalate. Acknowledging again changes nothing. Returns the `MonitoringAlertEvent`; 404 "Alert
not found.". Audit: "Acknowledged alert ProbeFailed (critical)". The history shows **Acknowledge** on firing,
unacknowledged events, then "Acknowledged by {name}, {time}"; an unacknowledged critical alert escalates to Advanced's
`escalation_channel_ids` after `escalation_minutes` ("Escalated {time}").

### Uptime checks

`GET /monitoring/uptime-checks` → `{ live_status, message, checks: MonitoringUptimeCheck[] }` with each check's
`status` from Prometheus (`up`, `duration_seconds`, `http_status`, `tls_days`, `discovered`; null when disabled or
Prometheus can't be read). `POST` · `PUT /{id}` · `DELETE /{id}` with `name` (unique, 2–60 lower-case letters, digits,
hyphens: the `probe` label), `url` (http/https, ≤ 500 chars, no credentials, no metadata/link-local host; `host:port`
for `tls_connect`), `module` (`http_2xx`, `http_reachable` = any non-5xx answer, `tls_connect`), `interval` (`30s`,
`1m`, `5m`), `component` (label, default `probe`) and `enabled`. Prometheus reads them from the private http_sd endpoint
within a minute; the built-in core probes stay in the static file.

### Maintenance windows

`GET /monitoring/maintenance` → `MonitoringMaintenance[]` (upcoming and active first, then the 50 latest past) ·
`POST /monitoring/maintenance` (`starts_at`, `ends_at` ISO 8601, at most 7 days, not more than 5 minutes in the past;
`scope` `all` | `components` (+ `components`) | `checks` (+ `check_ids`); `comment` 3–500) creates the Alertmanager
silence(s) with that start (pending until then): every alert but the Watchdog, narrowed by `component=~…` or
`probe=~…` · `POST /monitoring/maintenance/{id}/cancel` expires them (409 once over). 409 when Alertmanager isn't
connected, 503 when it doesn't answer.

**Recurring (weekly) windows.** Send `recurrence: { days, start, duration_minutes, timezone }` instead of `starts_at` /
`ends_at`: ISO weekdays 1 = Monday … 7 = Sunday, `start` HH:MM local time in `timezone` (IANA, default UTC),
`duration_minutes` 5–1440. Errors are keyed `recurrence.days` ("Choose the days it repeats on (1 = Monday … 7 =
Sunday)."), `recurrence.start`, `recurrence.duration_minutes`, `recurrence.timezone`. Each run starts at the local time
(a DST change moves it in UTC, never locally); the silences of runs in the next 24 hours are created as they come.
A recurring window's `starts_at` / `ends_at` are its current or next run, `next_occurrence_at` the next start after now
(null once cancelled), and its state is upcoming, active or cancelled (never ended). Audit: "Scheduled recurring
maintenance Mon, Wed 02:00 for 60 min (Europe/London) (all): …".

### Export and import

- `GET /monitoring/settings/export` (`platform.manage`, audited "Exported monitoring settings (N channels, N rules, N
  uptime checks)") → `{ data: MonitoringSettingsExport }` as an attachment `coursiva-monitoring-settings.json`:
  `version` 1, `exported_at`, `targets` (key → value), `runtime` (Advanced settings with `escalation_channels` by name),
  `channels` (`name`, `kind`, `enabled`, `config`: the kind's fields, `secrets`: every value `"re-enter"`), `rules`
  (channels by name), `uptime_checks` and recurring `maintenance` (checks by name). The console saves the file as it is.
- `POST /monitoring/settings/import[?dry_run=1]` (`platform.manage`, recent password) takes that file (the console
  unwraps `data`; at most 1 MB, 413 above). With `dry_run=1` nothing is written: `MonitoringImportResult` lists
  `targets` / `runtime` field changes (`{ key, from, to }`), `channels` / `rules` / `uptime_checks` / `maintenance` as
  `{ add, update, unchanged }` labels and `warnings` (e.g. "Channel Ops Telegram (telegram) needs its secrets re-entered;
  it is imported disabled."). Without it the same plan is applied at once and audited ("Imported monitoring settings:
  channels +1 ~0, …"). Imports add and update, never delete: channels match by name and kind, rules and uptime checks by
  name, recurring maintenance by comment, scope and recurrence. Errors are keyed `version`, `targets.{key}`,
  `runtime.{field}`, `channels.{i}.{field}`, `rules.{i}.{field}`, `uptime_checks.{i}.{field}`,
  `maintenance.{i}.{field}`; the card (`mon-settings-transfer`) lists them. Flow: choose a file → preview → **Apply
  import**.

### The stack's private endpoints (not under `/api/v1`)

- `POST /api/ops/monitoring/alerts`: Alertmanager's webhook (payload v4, at most 1 MB and 500 alerts), bearer token
  `alerts_token` from the Monitoring connection (`MONITORING_ALERTS_TOKEN` as a fallback), compared in constant time.
  404 without a token configured, 401 for a wrong one, 413 too large, 422 not a v4 payload. Deliveries go through the
  worker queue with retries and backoff (6 tries); a 4xx from a receiver fails at once.
- `GET /api/ops/monitoring/targets`: Prometheus http_sd JSON for the enabled checks, bearer token `targets_token`
  (`MONITORING_TARGETS_TOKEN`).

Both are reached over the private network only: the public Nginx answers 404 for `/api/ops/`.

## Client behaviour

- The range picker and auto-refresh (30 s) apply to every section; refresh pauses while the tab is hidden, and only the
  visible section refreshes.
- Charts are uPlot (lazy, in the monitoring chunk only) with an accessible summary, a legend that toggles series, a
  tooltip and an sr-only table (latest, min, max). Series past seven fold into "Other" (colours never cycle).
- "Open in Grafana" links the section's dashboard (`coursiva-overview`, `coursiva-api`, `coursiva-jobs`,
  `coursiva-datastores`, `coursiva-host`, `coursiva-mysql`, `coursiva-redis`, `coursiva-uptime`, `coursiva-logs`) with the
  range, when a Grafana URL is set.
- A log line's `trace_id` opens Traces (`?section=traces&trace=…`); a trace links to its logs (`?section=logs&traceId=…`).
