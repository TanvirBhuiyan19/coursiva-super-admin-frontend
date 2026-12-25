// Monitoring (docs/api/monitoring.md): the server reads Prometheus, Alertmanager, Loki and Tempo for the console. The
// browser never reaches the stack and never sends a query: panels are named ids from the server's catalogue.

/** ok; empty = no data in the range; unavailable = the source isn't connected; error = it failed. */
export type SourceState = 'ok' | 'empty' | 'unavailable' | 'error';

/** The picker's time ranges. */
export const RANGES = ['15m', '1h', '6h', '24h', '7d', '30d'] as const;
export type RangeKey = (typeof RANGES)[number];

export type SourceKey = 'prometheus' | 'alertmanager' | 'loki' | 'tempo';

/** A label, attribute or log field. Pairs, never object keys: names reach the client unchanged. */
export interface MonitoringLabel {
  name: string;
  value: string;
}

/** `GET /monitoring/sources`. No URL or host is ever returned except Grafana's (links). */
export interface MonitoringSources {
  via: 'console' | 'environment' | null;
  environment: string | null;
  grafanaUrl: string | null;
  sources: {
    key: SourceKey;
    name: string;
    configured: boolean;
    up: boolean | null;
    latencyMs: number | null;
    version: string | null;
    message: string | null;
  }[];
}

export interface MonitoringSeries {
  /** Which of the panel's queries the series came from. */
  ref: string;
  name: string;
  unit: string;
  labels: MonitoringLabel[];
  /** Aligned with the panel's timestamps; null = no sample. */
  values: (number | null)[];
}

export interface MonitoringPanel {
  id: string;
  kind: 'range' | 'instant';
  unit: string;
  status: SourceState;
  message: string | null;
  truncated: boolean;
  /** Unix seconds. */
  timestamps: number[];
  series: MonitoringSeries[];
}

/** `GET /monitoring/panels`. */
export interface MonitoringPanels {
  range: string;
  start: number;
  end: number;
  step: number;
  panels: MonitoringPanel[];
}

export interface Slo {
  key: 'availability' | 'latency' | 'jobs';
  objective: number;
  sli: number | null;
  budgetRemaining: number | null;
  burnFast: number | null;
  burnSlow: number | null;
  status: 'good' | 'warn' | 'bad' | 'unknown';
}

/** `GET /monitoring/slos`. */
export interface MonitoringSlos {
  status: SourceState;
  message: string | null;
  slos: Slo[];
}

export interface RouteRow {
  surface: string;
  method: string;
  route: string;
  rps: number;
  errorRatio: number | null;
  clientErrorRate: number;
  rateLimitedRate: number;
  p95: number | null;
}

/** `GET /monitoring/routes`. */
export interface MonitoringRoutes {
  status: SourceState;
  message: string | null;
  range: string;
  truncated: boolean;
  routes: RouteRow[];
}

export interface MonitoringAlert {
  id: string;
  name: string;
  severity: string;
  state: 'firing' | 'pending' | 'suppressed';
  summary: string;
  description: string;
  labels: MonitoringLabel[];
  startsAt: string;
  runbookUrl: string | null;
  grafanaUrl: string | null;
  silencedBy: string[];
  inhibited: boolean;
}

/** `GET /monitoring/alerts`. */
export interface MonitoringAlerts {
  status: SourceState;
  message: string | null;
  alerts: MonitoringAlert[];
  counts: { critical: number; warning: number; info: number; pending: number; suppressed: number };
  /** Prometheus's part (pending alerts). */
  pendingStatus: SourceState;
}

export interface AlertRule {
  name: string;
  group: string;
  severity: string;
  state: 'inactive' | 'pending' | 'firing';
  health: 'ok' | 'err' | 'unknown';
  lastError: string | null;
  active: number;
  forSeconds: number;
  summary: string;
  runbookUrl: string | null;
  lastEvalSecondsAgo: number | null;
}

/** `GET /monitoring/rules`. */
export interface MonitoringRules {
  status: SourceState;
  message: string | null;
  rules: AlertRule[];
}

export interface Matcher {
  name: string;
  value: string;
  isRegex: boolean;
  isEqual: boolean;
}

export interface Silence {
  id: string;
  state: 'active' | 'pending' | 'expired';
  matchers: Matcher[];
  startsAt: string;
  endsAt: string;
  createdBy: string;
  comment: string;
}

/** `GET /monitoring/silences`. */
export interface MonitoringSilences {
  status: SourceState;
  message: string | null;
  silences: Silence[];
}

/** `POST /monitoring/silences`. */
export interface SilenceInput {
  matchers: { name: string; value: string; isRegex?: boolean; isEqual?: boolean }[];
  /** 5 to 43,200 (30 days). */
  durationMinutes: number;
  comment: string;
}

export interface LogLine {
  id: string;
  /** Unix nanoseconds: the "load older" cursor. */
  ts: string;
  time: string;
  service: string;
  level: string;
  message: string;
  fields: MonitoringLabel[];
  traceId: string | null;
  requestId: string | null;
  tenantId: string | null;
}

/** `GET /monitoring/logs`. */
export interface MonitoringLogs {
  status: SourceState;
  message: string | null;
  lines: LogLine[];
  /** Pass back as `before` for older lines; null when this page wasn't full. */
  before: string | null;
}

/** The logs filter (all optional; the server builds LogQL from it). */
export interface LogFilter {
  service: '' | 'coursiva-api' | 'coursiva-worker' | 'nginx';
  level: '' | 'error' | 'warn' | 'info' | 'debug';
  q: string;
  requestId: string;
  tenantId: string;
  traceId: string;
  range: RangeKey;
}

export interface TraceSummary {
  traceId: string;
  rootService: string;
  rootName: string;
  startedAt: string;
  durationMs: number;
}

/** `GET /monitoring/traces`. */
export interface MonitoringTraces {
  status: SourceState;
  message: string | null;
  kind: 'slow' | 'errors';
  traces: TraceSummary[];
}

export interface Span {
  spanId: string;
  parentSpanId: string | null;
  name: string;
  service: string;
  kind: 'server' | 'client' | 'internal' | 'producer' | 'consumer' | 'unspecified';
  /** From the trace's start. */
  startMs: number;
  durationMs: number;
  depth: number;
  status: 'ok' | 'error' | 'unset';
  statusMessage: string | null;
  attributes: MonitoringLabel[];
}

export interface Trace {
  traceId: string;
  rootService: string;
  rootName: string;
  startedAt: string;
  durationMs: number;
  spanCount: number;
  errorCount: number;
  services: string[];
  truncated: boolean;
  /** Depth-first, children by start time. */
  spans: Span[];
}

/** `GET /monitoring/traces/{id}`. */
export interface MonitoringTrace {
  status: SourceState;
  message: string | null;
  trace: Trace | null;
}

// ---------- Settings (docs/api/monitoring.md → Settings) ----------

/** `GET /monitoring/settings`: read-only facts; URLs are edited in Connections. */
export interface MonitoringSettingsGeneral {
  environment: string | null;
  grafanaUrl: string | null;
  runbookBaseUrl: string | null;
  via: 'console' | 'environment' | null;
  /** The private ops endpoints (reached over the private network, never the public proxy). */
  alertsWebhook: { path: string; configured: boolean };
  targetsSd: { path: string; configured: boolean };
  retention: { store: string; retention: string }[];
}

export type TargetUnit = 'percent' | 'seconds' | 'count' | 'rps' | 'days';

export const TARGET_KEYS = [
  'slo_availability',
  'slo_latency',
  'slo_latency_threshold',
  'slo_jobs',
  'http_5xx_percent',
  'slow_p95_seconds',
  'rate_limited_rps',
  'queue_backlog',
  'job_failures',
  'disk_free_percent',
  'cert_days_warning',
  'cert_days_critical',
  'mysql_connections_percent',
  'redis_memory_percent',
  'probe_slow_seconds',
] as const;
export type TargetKey = (typeof TARGET_KEYS)[number];

/** One SLO objective or alert threshold (`GET /monitoring/settings/targets`). */
export interface MonitoringTarget {
  key: TargetKey;
  unit: TargetUnit;
  value: number;
  default: number;
  min: number;
  max: number;
  /** The gauge label it is published as on /metrics. */
  gauge: string;
  /** Allowed values (the latency threshold: the histogram's buckets); empty = any in min–max. */
  choices: number[];
}

export interface MonitoringTargetsInput {
  values: { key: TargetKey; value: number }[];
}

export const CHANNEL_KINDS = ['slack', 'teams', 'email', 'pagerduty', 'webhook', 'telegram', 'whatsapp'] as const;
export type ChannelKind = (typeof CHANNEL_KINDS)[number];
export const STAFF_ROLES = ['owner', 'admin', 'support', 'finance', 'read_only'] as const;
export type StaffRoleKey = (typeof STAFF_ROLES)[number];

export const WHATSAPP_PROVIDERS = ['meta', 'twilio'] as const;
export type WhatsAppProvider = (typeof WHATSAPP_PROVIDERS)[number];
/** The alert fields a WhatsApp template's numbered parameters can be filled with. */
export const WHATSAPP_FIELDS = ['alertname', 'status', 'severity', 'summary', 'component', 'starts_at', 'env', 'link'] as const;
export type WhatsAppField = (typeof WHATSAPP_FIELDS)[number];
/** The documented coursiva_alert template's mapping (the server's default when none is sent). */
export const DEFAULT_WHATSAPP_PARAMETERS: readonly WhatsAppField[] = ['status', 'alertname', 'severity', 'summary', 'link'];
export const MAX_WHATSAPP_RECIPIENTS = 10;
export const MAX_WHATSAPP_PARAMETERS = 10;

/** Secret keys on the wire: slack/teams url, pagerduty routing_key, webhook secret, telegram bot_token, whatsapp access_token (meta) or auth_token (twilio). */
export type ChannelSecretKey = 'url' | 'routing_key' | 'secret' | 'bot_token' | 'access_token' | 'auth_token';

/** An alert channel. Secrets are never returned: only whether each is set and its last 4 characters. */
export interface MonitoringChannel {
  id: string;
  kind: ChannelKind;
  name: string;
  enabled: boolean;
  roles: StaffRoleKey[];
  addresses: string[];
  /** The generic webhook's URL (not a secret); null for other kinds. */
  url: string | null;
  /** Telegram: a numeric chat id or @channelname. */
  chatId: string | null;
  /** Telegram: a forum topic. */
  messageThreadId: number | null;
  /** WhatsApp. */
  provider: WhatsAppProvider | null;
  /** WhatsApp (Meta). */
  phoneNumberId: string | null;
  /** WhatsApp (Twilio). */
  accountSid: string | null;
  /** WhatsApp (Twilio): whatsapp:+E.164. */
  from: string | null;
  /** WhatsApp (Twilio). */
  contentSid: string | null;
  /** WhatsApp (Meta): the approved template's name. */
  template: string | null;
  /** WhatsApp (Meta): the template's language code. */
  language: string | null;
  /** WhatsApp: E.164 numbers (1–10). */
  recipients: string[];
  /** WhatsApp: the alert fields filling the template's parameters, in order. */
  parameters: WhatsAppField[];
  /** This channel's hourly limit (null = Settings → Advanced's). */
  maxPerHour: number | null;
  /**
   * The alerts this channel gets, on top of what its rules route: critical only, critical + warning, or all three.
   * Spelled out (every severity when none was chosen).
   */
  severities: AlertSeverity[];
  secrets: { key: ChannelSecretKey; configured: boolean; last4: string | null }[];
  lastStatus: 'sent' | 'failed' | null;
  lastError: string | null;
  lastDeliveredAt: string | null;
}

/** Create or update: secrets left out (or empty) are kept. */
export interface MonitoringChannelInput {
  kind?: ChannelKind;
  name: string;
  enabled?: boolean;
  roles?: StaffRoleKey[];
  addresses?: string[];
  url?: string;
  secrets?: { url?: string; routingKey?: string; secret?: string; botToken?: string; accessToken?: string; authToken?: string };
  chatId?: string;
  messageThreadId?: number;
  provider?: WhatsAppProvider;
  phoneNumberId?: string;
  accountSid?: string;
  from?: string;
  contentSid?: string;
  template?: string;
  language?: string;
  recipients?: string[];
  parameters?: WhatsAppField[];
  /** 1–1000; 0 clears the override (the Advanced default applies). */
  maxPerHour?: number;
  /** The severities it accepts (at least one); absent keeps them. */
  severities?: AlertSeverity[];
}

/** `PATCH /monitoring/channels/{id}`: the channel list's quick controls (at least one field). */
export interface MonitoringChannelPatch {
  enabled?: boolean;
  severities?: AlertSeverity[];
}

export interface MonitoringChannelTest {
  ok: boolean;
  message: string;
}

export const ALERT_SEVERITIES = ['critical', 'warning', 'info'] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

export interface RuleMatcher {
  name: string;
  value: string;
  isRegex: boolean;
}

/** Routing: which severities (and labels) go to which channels. */
export interface MonitoringNotificationRule {
  id: string;
  name: string;
  severities: AlertSeverity[];
  channelIds: string[];
  matchers: RuleMatcher[];
  sendResolved: boolean;
  /** Re-send a still-firing alert every N minutes; 0 = never. */
  repeatMinutes: number;
  /** HH:MM, null = no quiet hours. Non-critical alerts are held until the end, then sent as a digest. */
  quietStart: string | null;
  quietEnd: string | null;
  timezone: string;
  enabled: boolean;
  position: number;
}

export type MonitoringNotificationRuleInput = Omit<MonitoringNotificationRule, 'id' | 'position' | 'quietStart' | 'quietEnd'> & {
  quietStart: string;
  quietEnd: string;
};

export interface AlertDelivery {
  channelId: string | null;
  channelName: string;
  channelKind: string;
  status: 'queued' | 'held' | 'grouped' | 'folded' | 'sent' | 'failed' | 'skipped' | 'suppressed';
  attempts: number;
  error: string | null;
  heldUntil: string | null;
  sentAt: string | null;
}

/** One alert notification received from Alertmanager (`GET /monitoring/alert-history`, paginated). */
export interface MonitoringAlertEvent {
  id: number;
  status: 'firing' | 'resolved';
  alertname: string;
  severity: string;
  component: string;
  summary: string;
  labels: MonitoringLabel[];
  startsAt: string;
  endsAt: string | null;
  receivedAt: string;
  /** Acknowledged (no more repeats, no escalation); null = not yet. */
  ackedAt: string | null;
  ackedByName: string | null;
  /** When an unacknowledged critical alert was escalated; null = not escalated. */
  escalatedAt: string | null;
  deliveries: AlertDelivery[];
}

export const CHECK_MODULES = ['http_2xx', 'http_reachable', 'tls_connect'] as const;
export type CheckModule = (typeof CHECK_MODULES)[number];
export const CHECK_INTERVALS = ['30s', '1m', '5m'] as const;
export type CheckInterval = (typeof CHECK_INTERVALS)[number];

export interface UptimeCheckStatus {
  /** null = no probe result yet. */
  up: boolean | null;
  durationSeconds: number | null;
  httpStatus: number | null;
  tlsDays: number | null;
  /** Prometheus has the target (from http_sd). */
  discovered: boolean;
}

export interface MonitoringUptimeCheck {
  id: string;
  name: string;
  url: string;
  module: CheckModule;
  interval: CheckInterval;
  component: string;
  enabled: boolean;
  status: UptimeCheckStatus | null;
}

/** `GET /monitoring/uptime-checks`: the checks with their live status from Prometheus. */
export interface MonitoringUptimeChecks {
  liveStatus: 'ok' | 'unavailable' | 'error';
  message: string | null;
  checks: MonitoringUptimeCheck[];
}

export type MonitoringUptimeCheckInput = Omit<MonitoringUptimeCheck, 'id' | 'status'>;

export const MAINTENANCE_SCOPES = ['all', 'components', 'checks'] as const;
export type MaintenanceScope = (typeof MAINTENANCE_SCOPES)[number];

/** A weekly maintenance window: `start` local time on each of `days` (ISO weekdays, 1 = Monday … 7 = Sunday) in `timezone`, lasting `durationMinutes` (5–1440). */
export interface MonitoringRecurrence {
  days: number[];
  /** HH:MM, 24-hour. */
  start: string;
  durationMinutes: number;
  /** IANA, e.g. Europe/London. */
  timezone: string;
}

export interface MonitoringMaintenance {
  id: string;
  startsAt: string;
  endsAt: string;
  scope: MaintenanceScope;
  components: string[];
  checkIds: string[];
  comment: string;
  silenceIds: string[];
  createdByName: string | null;
  cancelledAt: string | null;
  state: 'upcoming' | 'active' | 'ended' | 'cancelled';
  /** Weekly (null = a one-off). A recurring window's startsAt/endsAt are its current or next run. */
  recurrence: MonitoringRecurrence | null;
  /** A recurring window's next start after now (null for a one-off or once cancelled). */
  nextOccurrenceAt: string | null;
}

/** startsAt and endsAt for a one-off window; recurrence for a weekly one (startsAt and endsAt are then ignored). */
export interface MonitoringMaintenanceInput {
  startsAt?: string;
  endsAt?: string;
  recurrence?: MonitoringRecurrence;
  scope: MaintenanceScope;
  components: string[];
  checkIds: string[];
  comment: string;
}

/** The master switch and per-component toggles (`GET/PUT /monitoring/settings/runtime`). */
export interface MonitoringRuntimeSettings {
  enabled: boolean;
  tracing: boolean;
  exemplars: boolean;
  collectors: boolean;
  notifications: boolean;
  uptimeChecks: boolean;
  sampleRatio: number;
  collectorSeconds: number;
  logMaxRangeHours: number;
  logMaxLines: number;
  panelCacheSeconds: number;
  channelMaxPerHour: number;
  groupWaitSeconds: number;
  escalationMinutes: number;
  escalationChannelIds: string[];
}

export interface MonitoringInstance {
  id: string;
  kind: string;
  version: number;
  enabled: boolean;
  forced: boolean;
  tracing: boolean;
  seenAt: string;
}

export interface MonitoringRuntime extends MonitoringRuntimeSettings {
  /** MONITORING_ENABLED=false on the server forces everything off. */
  forced: boolean;
  /** What applies now, after `forced`: enabled, tracing, exemplars, collectors, notifications, uptime_checks. */
  effective: Record<'enabled' | 'tracing' | 'exemplars' | 'collectors' | 'notifications' | 'uptimeChecks', boolean>;
  version: number;
  instances: MonitoringInstance[];
  switchedAt: string | null;
  switchedBy: string | null;
}

export type MonitoringRuntimeInput = Partial<MonitoringRuntimeSettings>;

/** The per-component toggles under the master switch. */
export const RUNTIME_COMPONENTS = ['tracing', 'exemplars', 'collectors', 'notifications', 'uptimeChecks'] as const;
export type RuntimeComponent = (typeof RUNTIME_COMPONENTS)[number];

export interface MonitoringTokenState {
  configured: boolean;
  /** The token is set and well-formed. */
  validFormat: boolean;
}

export interface MonitoringHealthInstance extends MonitoringInstance {
  /** Behind the settings version. */
  lagging: boolean;
  /** No heartbeat for 30 s. */
  stale: boolean;
}

export interface MonitoringHealthComponent {
  key: SourceKey | 'grafana';
  name: string;
  configured: boolean;
  up: boolean | null;
  latencyMs: number | null;
  version: string | null;
  message: string | null;
}

export interface MonitoringHealthChannel {
  id: string;
  name: string;
  kind: string;
  enabled: boolean;
  lastStatus: string | null;
  lastDeliveredAt: string | null;
  lastError: string | null;
}

/** `GET /monitoring/settings/health`: is monitoring itself working? */
export interface MonitoringHealth {
  components: MonitoringHealthComponent[];
  webhookToken: MonitoringTokenState;
  targetsToken: MonitoringTokenState;
  /** Enabled uptime checks served over http_sd now (0 while uptime checks are switched off). */
  sdTargets: number;
  lastAlertReceivedAt: string | null;
  channels: MonitoringHealthChannel[];
  switch: { enabled: boolean; forced: boolean; version: number; effective: boolean };
  instances: MonitoringHealthInstance[];
}

/**
 * `GET /monitoring/settings/export` and the body of `POST /monitoring/settings/import`. Secrets are never exported
 * (each is "re-enter"); rules, escalation channels and maintenance refer to channels and checks by name. The browser
 * downloads and uploads the file as it is.
 */
export interface MonitoringSettingsExport {
  version: 1;
  exportedAt?: string;
  /** Target key → value. */
  targets?: Record<string, number>;
  /** MonitoringRuntimeSettings with escalation_channel_ids replaced by escalation_channels (channel names). On import any subset. */
  runtime?: Record<string, unknown>;
  channels?: {
    name: string;
    kind: string;
    enabled: boolean;
    /** The kind's fields as in MonitoringChannelInput; empty ones left out. */
    config: Record<string, unknown>;
    /** "re-enter" on export; on import "re-enter" or empty keeps the stored secret. */
    secrets: Record<string, string>;
  }[];
  rules?: {
    name: string;
    severities: string[];
    /** Channel names. */
    channels: string[];
    matchers?: RuleMatcher[];
    sendResolved?: boolean;
    repeatMinutes?: number;
    quietStart?: string | null;
    quietEnd?: string | null;
    timezone?: string;
    enabled?: boolean;
  }[];
  uptimeChecks?: { name: string; url: string; module: string; interval?: string; component?: string; enabled?: boolean }[];
  maintenance?: {
    scope: string;
    components?: string[];
    /** Uptime check names. */
    checks?: string[];
    comment: string;
    recurrence: MonitoringRecurrence;
  }[];
}

/** One setting's change in an import preview. */
export interface MonitoringFieldChange {
  key: string;
  from: unknown;
  to: unknown;
}

/** The labels of the items an import adds, changes and leaves as they are. */
export interface MonitoringDiffSet {
  add: string[];
  update: string[];
  unchanged: string[];
}

/** `POST /monitoring/settings/import[?dry_run=1]`: the preview (dry run) or what was applied. */
export interface MonitoringImportResult {
  dryRun: boolean;
  targets: MonitoringFieldChange[];
  runtime: MonitoringFieldChange[];
  channels: MonitoringDiffSet;
  rules: MonitoringDiffSet;
  uptimeChecks: MonitoringDiffSet;
  maintenance: MonitoringDiffSet;
  warnings: string[];
}
