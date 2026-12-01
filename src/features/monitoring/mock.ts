// Mock implementation of /monitoring (what the Go and Laravel monitoring modules do against the real stack): the panel
// catalogue with synthetic series, SLOs, routes, alerts, rules, silences, logs and traces. `monitoringStack` sets each
// source's state for tests (ok, empty, unavailable, error).
import { http, HttpResponse } from 'msw';
import { camelizeKeys, snakeizeKeys, toCamel, toSnake } from '@/lib/api/case';
import { currentUser } from '@/mocks/http';
import { ago, collection, fromNow, singleton } from '@/mocks/db';
import {
  authorize,
  handle,
  HttpError,
  invalid,
  noContent,
  notFound,
  ok,
  paginate,
  query,
  readBody,
  recordAudit,
  requireRecentPassword,
  route,
} from '@/mocks/http';
import {
  ALERT_SEVERITIES,
  CHANNEL_KINDS,
  CHECK_INTERVALS,
  CHECK_MODULES,
  MAINTENANCE_SCOPES,
  RANGES,
  STAFF_ROLES,
  TARGET_KEYS,
  DEFAULT_WHATSAPP_PARAMETERS,
  MAX_WHATSAPP_PARAMETERS,
  MAX_WHATSAPP_RECIPIENTS,
  WHATSAPP_FIELDS,
  type AlertSeverity,
  type ChannelKind,
  type ChannelSecretKey,
  type MonitoringHealth,
  type MonitoringImportResult,
  type MonitoringFieldChange,
  type MonitoringDiffSet,
  type MonitoringRecurrence,
  type MonitoringSettingsExport,
  type WhatsAppField,
  type WhatsAppProvider,
  type CheckModule,
  type MaintenanceScope,
  type MonitoringAlertEvent,
  type MonitoringChannel,
  type MonitoringChannelInput,
  type MonitoringMaintenance,
  type MonitoringMaintenanceInput,
  type MonitoringNotificationRule,
  type MonitoringNotificationRuleInput,
  type MonitoringRuntime,
  type MonitoringRuntimeInput,
  type MonitoringRuntimeSettings,
  type MonitoringSettingsGeneral,
  type MonitoringTarget,
  type MonitoringTargetsInput,
  type MonitoringUptimeCheck,
  type MonitoringUptimeCheckInput,
  type MonitoringUptimeChecks,
  type TargetKey,
  type TargetUnit,
  type UptimeCheckStatus,
  type LogLine,
  type MonitoringAlert,
  type MonitoringLabel,
  type MonitoringPanel,
  type MonitoringSeries,
  type RangeKey,
  type Silence,
  type SilenceInput,
  type SourceState,
  type Span,
  type SourceKey,
} from './types';

type Mode = Exclude<SourceState, 'empty'> | 'empty';

/** Each source's behaviour (tests flip these). */
export const monitoringStack = singleton<Record<SourceKey, Mode> & { grafana: boolean }>('monitoringStack', () => ({
  prometheus: 'ok',
  alertmanager: 'ok',
  loki: 'ok',
  tempo: 'ok',
  grafana: true,
}));

const RANGE_SECONDS: Record<RangeKey, number> = { '15m': 900, '1h': 3600, '6h': 21600, '24h': 86400, '7d': 604800, '30d': 2592000 };
const RANGE_STEP: Record<RangeKey, number> = { '15m': 15, '1h': 30, '6h': 120, '24h': 300, '7d': 1800, '30d': 7200 };
const SOURCE_NAMES: Record<SourceKey, string> = { prometheus: 'Prometheus', alertmanager: 'Alertmanager', loki: 'Loki', tempo: 'Tempo' };

const unavailable = (k: SourceKey) => `${SOURCE_NAMES[k]} isn't connected.`;
const failedMsg = (k: SourceKey) => `${SOURCE_NAMES[k]} didn't answer. Try again in a moment.`;
const lbl = (o: Record<string, string>): MonitoringLabel[] =>
  Object.entries(o)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => a.name.localeCompare(b.name));

// ---------- the panel catalogue (ids, kinds, units and series shape as the server's) ----------

interface MockSeries {
  ref: string;
  name: string;
  labels: Record<string, string>;
  base: number;
  amp?: number;
  unit?: string;
}
interface MockPanel {
  kind: 'range' | 'instant';
  unit: string;
  series: MockSeries[];
  params?: boolean;
}

const s = (ref: string, name: string, labels: Record<string, string>, base: number, amp = base * 0.3, unit?: string): MockSeries => ({
  ref,
  name,
  labels,
  base,
  amp,
  ...(unit ? { unit } : {}),
});
const SURFACES = ['learner', 'tenant', 'platform', 'marketing', 'webhooks'];
const bySurface = (ref: string, base: number) => SURFACES.map((x, i) => s(ref, x, { surface: x }, base / (i + 1)));
const R = (unit: string, ...series: MockSeries[]): MockPanel => ({ kind: 'range', unit, series });
const I = (unit: string, ...series: MockSeries[]): MockPanel => ({ kind: 'instant', unit, series });
const QUEUES = ['default', 'mail', 'media'];
const PROBES = ['api-health', 'api-ready', 'marketing', 'dashboard', 'console', 'canary-school'];

export const MOCK_PANELS: Record<string, MockPanel> = {
  'overview.stat_rps': I('reqps', s('rps', 'Requests / s', {}, 42.7, 0)),
  'overview.stat_errors': I('percentunit', s('errors', '5xx ratio', {}, 0.0012, 0)),
  'overview.stat_p95': I('s', s('p95', 'p95', {}, 0.184, 0)),
  'overview.stat_inflight': I('short', s('inflight', 'In flight', {}, 3, 0)),
  'overview.traffic': R('reqps', ...bySurface('rps', 24)),
  'overview.errors': R('percentunit', ...bySurface('ratio', 0.002)),
  'overview.latency': R('s', s('p50', 'p50', {}, 0.04), s('p95', 'p95', {}, 0.18), s('p99', 'p99', {}, 0.52)),
  'overview.inflight': R('short', ...bySurface('inflight', 2)),
  'overview.instances': I(
    'short',
    s('up', 'coursiva-api', { job: 'coursiva-api' }, 2, 0),
    s('up', 'coursiva-worker', { job: 'coursiva-worker' }, 1, 0),
    s('configured', 'coursiva-api', { job: 'coursiva-api' }, 2, 0),
    s('configured', 'coursiva-worker', { job: 'coursiva-worker' }, 2, 0),
  ),
  'overview.versions': I(
    'short',
    s('count', 'v1.42.0', { job: 'coursiva-api', instance: '10.0.0.11:9090', service_version: 'v1.42.0' }, 1, 0),
    s('count', 'v1.42.0', { job: 'coursiva-api', instance: '10.0.0.12:9090', service_version: 'v1.42.0' }, 1, 0),
    s('count', 'v1.41.3', { job: 'coursiva-worker', instance: '10.0.0.11:9091', service_version: 'v1.41.3' }, 1, 0),
  ),
  'overview.readiness': I(
    'short',
    s('up', 'platform_db', { check: 'platform_db' }, 1, 0),
    s('up', 'redis', { check: 'redis' }, 1, 0),
    s('up', 'storage', { check: 'storage' }, 0, 0),
    s('latency', 'platform_db', { check: 'platform_db' }, 0.0021, 0, 's'),
    s('latency', 'redis', { check: 'redis' }, 0.0008, 0, 's'),
    s('latency', 'storage', { check: 'storage' }, 0.31, 0, 's'),
  ),
  'overview.readiness_latency': R(
    's',
    s('latency', 'platform_db', { check: 'platform_db' }, 0.002),
    s('latency', 'redis', { check: 'redis' }, 0.001),
  ),
  'overview.queue': R('short', ...QUEUES.map((q) => s('depth', `${q} queued`, { queue: q, status: 'queued' }, 4))),
  'api.traffic': R('reqps', ...bySurface('rps', 24)),
  'api.status': R(
    'reqps',
    s('rps', '2xx', { status: '2xx' }, 38),
    s('rps', '3xx', { status: '3xx' }, 2),
    s('rps', '4xx', { status: '4xx' }, 3),
    s('rps', '5xx', { status: '5xx' }, 0.05),
  ),
  'api.errors': R('percentunit', ...bySurface('ratio', 0.002)),
  'api.p95': R('s', ...bySurface('p95', 0.3)),
  'api.latency': R(
    's',
    ...SURFACES.slice(0, 3).flatMap((x) => [s('p50', `p50 ${x}`, { surface: x }, 0.04), s('p99', `p99 ${x}`, { surface: x }, 0.6)]),
  ),
  'api.client_errors': R('reqps', ...bySurface('rps', 2)),
  'api.rate_limited': R('reqps', s('rps', 'learner', { surface: 'learner' }, 0.08)),
  'api.inflight': R('short', ...bySurface('inflight', 2)),
  'api.route_traffic': {
    ...R('reqps', s('rps', 'Requests / s', {}, 3), s('errors', '5xx / s', {}, 0.01), s('client', '4xx / s', {}, 0.2)),
    params: true,
  },
  'api.route_latency': { ...R('s', s('p50', 'p50', {}, 0.03), s('p95', 'p95', {}, 0.15), s('p99', 'p99', {}, 0.4)), params: true },
  'jobs.stat_rate': I('ops', s('rate', 'Jobs / s', {}, 1.8, 0)),
  'jobs.stat_failed': I('short', s('failed', 'Failed', {}, 3, 0)),
  'jobs.stat_retries': I('short', s('retries', 'Retries', {}, 11, 0)),
  'jobs.queue_now': I(
    'short',
    ...QUEUES.flatMap((q, i) => [
      s('depth', `${q} queued`, { queue: q, status: 'queued' }, 6 - i * 2, 0),
      s('depth', `${q} running`, { queue: q, status: 'running' }, 1, 0),
      s('depth', `${q} failed`, { queue: q, status: 'failed' }, i === 1 ? 2 : 0, 0),
    ]),
  ),
  'jobs.outcomes': R(
    'ops',
    s('rate', 'succeeded', { outcome: 'succeeded' }, 1.7),
    s('rate', 'retry', { outcome: 'retry' }, 0.05),
    s('rate', 'failed', { outcome: 'failed' }, 0.01),
  ),
  'jobs.by_queue': R('ops', ...QUEUES.map((q, i) => s('rate', q, { queue: q }, 1 / (i + 1)))),
  'jobs.by_type': R(
    'ops',
    ...['mail.send', 'analytics.flush', 'media.transcode', 'webhooks.deliver'].map((x, i) => s('rate', x, { type: x }, 0.8 / (i + 1))),
  ),
  'jobs.p95': R('s', ...QUEUES.map((q, i) => s('p95', q, { queue: q }, 0.3 * (i + 1)))),
  'jobs.queue_depth': R('short', ...QUEUES.map((q) => s('depth', `${q} queued`, { queue: q, status: 'queued' }, 4))),
  'jobs.failures': I(
    'short',
    s('count', 'mail.send', { queue: 'mail', type: 'mail.send', outcome: 'retry' }, 9, 0),
    s('count', 'mail.send', { queue: 'mail', type: 'mail.send', outcome: 'failed' }, 2, 0),
    s('count', 'media.transcode', { queue: 'media', type: 'media.transcode', outcome: 'failed' }, 1, 0),
  ),
  'jobs.slowest': I(
    'short',
    s('p95', 'media.transcode', { queue: 'media', type: 'media.transcode' }, 41.2, 0, 's'),
    s('p95', 'exports.build', { queue: 'default', type: 'exports.build' }, 8.4, 0, 's'),
    s('p95', 'mail.send', { queue: 'mail', type: 'mail.send' }, 0.62, 0, 's'),
  ),
  'jobs.provisioning': R('short', s('runs', 'ready', { outcome: 'ready' }, 0.2)),
  'jobs.mail': R('ops', s('rate', 'sent', { outcome: 'sent' }, 0.4), s('rate', 'failed', { outcome: 'failed' }, 0.01)),
  'db.calls': R(
    'ops',
    s('rate', 'platform', { coursiva_db_role: 'platform' }, 120),
    s('rate', 'tenant', { coursiva_db_role: 'tenant' }, 340),
  ),
  'db.p95': R(
    's',
    s('p95', 'platform', { coursiva_db_role: 'platform' }, 0.004),
    s('p95', 'tenant', { coursiva_db_role: 'tenant' }, 0.007),
  ),
  'db.errors': R('ops', s('rate', 'tenant deadlock', { coursiva_db_role: 'tenant', error_type: 'deadlock' }, 0.002)),
  'db.slowest': I(
    's',
    s('p95', 'SELECT', { job: 'coursiva-api', coursiva_db_role: 'tenant', db_operation_name: 'SELECT' }, 0.021, 0),
    s('p95', 'INSERT', { job: 'coursiva-worker', coursiva_db_role: 'tenant', db_operation_name: 'INSERT' }, 0.012, 0),
  ),
  'db.platform_pool': R(
    'short',
    s('open', 'coursiva-api inuse', { job: 'coursiva-api', status: 'inuse' }, 4),
    s('open', 'coursiva-api idle', { job: 'coursiva-api', status: 'idle' }, 6),
    s('max', 'coursiva-api max', { job: 'coursiva-api' }, 25, 0),
  ),
  'db.platform_waits': R('ops', s('rate', 'coursiva-api', { job: 'coursiva-api' }, 0.01)),
  'db.tenant_pools': R(
    'short',
    s('pools', 'coursiva-api pools', { job: 'coursiva-api' }, 12, 1),
    s('connections', 'coursiva-api open', { job: 'coursiva-api', state: 'open' }, 30),
  ),
  'db.tenant_waits': R('ops', s('rate', 'coursiva-api', { job: 'coursiva-api' }, 0.02)),
  'db.redis_commands': R('ops', s('rate', 'coursiva-api ok', { job: 'coursiva-api', status: 'ok' }, 210)),
  'db.redis_p95': R('ms', s('p95', 'coursiva-api', { job: 'coursiva-api' }, 1.2)),
  'db.redis_pool': R('short', s('usage', 'coursiva-api used', { job: 'coursiva-api', state: 'used' }, 3)),
  'db.outbound': R('ops', s('rate', 'stripe', { provider: 'stripe' }, 0.4), s('rate', 'postmark', { provider: 'postmark' }, 0.3)),
  'db.outbound_failures': R('ops', s('rate', 'postmark 5xx', { provider: 'postmark', status_class: '5xx' }, 0.004)),
  'db.outbound_p95': R('s', s('p95', 'stripe', { provider: 'stripe' }, 0.42), s('p95', 'postmark', { provider: 'postmark' }, 0.21)),
  'infra.host_now': I(
    'percentunit',
    s('cpu', 'app-1', { instance: 'app-1' }, 0.31, 0),
    s('memory', 'app-1', { instance: 'app-1' }, 0.62, 0),
    s('disk', 'app-1', { instance: 'app-1' }, 0.48, 0),
    s('load', 'app-1', { instance: 'app-1' }, 0.7, 0, 'short'),
  ),
  'infra.host_cpu': R('percentunit', s('cpu', 'app-1', { instance: 'app-1' }, 0.3)),
  'infra.host_memory': R('percentunit', s('memory', 'app-1', { instance: 'app-1' }, 0.6, 0.05)),
  'infra.host_disk': R('percentunit', s('disk', 'app-1', { instance: 'app-1' }, 0.48, 0.01)),
  'infra.host_network': R(
    'Bps',
    s('rx', 'app-1 in', { instance: 'app-1' }, 2_400_000),
    s('tx', 'app-1 out', { instance: 'app-1' }, 3_100_000),
  ),
  'infra.mysql_now': I(
    'short',
    s('up', 'db-1', { instance: 'db-1' }, 1, 0),
    s('connections', 'db-1', { instance: 'db-1' }, 48, 0),
    s('max_connections', 'db-1', { instance: 'db-1' }, 500, 0),
    s('qps', 'db-1', { instance: 'db-1' }, 820, 0, 'qps'),
    s('slow', 'db-1', { instance: 'db-1' }, 2, 0),
    s('buffer_hit', 'db-1', { instance: 'db-1' }, 0.9987, 0, 'percentunit'),
    s('buffer_used', 'db-1', { instance: 'db-1' }, 1_700_000_000, 0, 'bytes'),
    s('buffer_size', 'db-1', { instance: 'db-1' }, 2_147_483_648, 0, 'bytes'),
  ),
  'infra.mysql_connections': R('short', s('connected', 'Connected', {}, 48), s('running', 'Running', {}, 4), s('max', 'Max', {}, 500, 0)),
  'infra.mysql_qps': R('qps', s('qps', 'db-1', { instance: 'db-1' }, 820)),
  'infra.mysql_slow': R('ops', s('slow', 'Slow queries', {}, 0.001), s('aborted', 'Aborted connects', {}, 0.0005)),
  'infra.mysql_buffer': R(
    'bytes',
    s('data', 'Data', {}, 1_700_000_000, 1e7),
    s('dirty', 'Dirty', {}, 2e7),
    s('size', 'Pool size', {}, 2_147_483_648, 0),
  ),
  'infra.redis_now': I(
    'short',
    s('up', 'redis-1', { instance: 'redis-1' }, 1, 0),
    s('memory', 'redis-1', { instance: 'redis-1' }, 180_000_000, 0, 'bytes'),
    s('max_memory', 'redis-1', { instance: 'redis-1' }, 1_073_741_824, 0, 'bytes'),
    s('clients', 'redis-1', { instance: 'redis-1' }, 37, 0),
    s('ops', 'redis-1', { instance: 'redis-1' }, 640, 0, 'ops'),
    s('hit_ratio', 'redis-1', { instance: 'redis-1' }, 0.94, 0, 'percentunit'),
    s('evicted', 'redis-1', { instance: 'redis-1' }, 0, 0),
  ),
  'infra.redis_memory': R('bytes', s('used', 'Used', {}, 180_000_000, 1e7), s('max', 'Max', {}, 1_073_741_824, 0)),
  'infra.redis_ops': R('ops', s('ops', 'redis-1', { instance: 'redis-1' }, 640)),
  'infra.redis_hit_ratio': R('percentunit', s('ratio', 'redis-1', { instance: 'redis-1' }, 0.94, 0.02)),
  'infra.redis_evictions': R('ops', s('evicted', 'Evicted', {}, 0, 0), s('expired', 'Expired', {}, 2.4)),
  'infra.targets': I(
    'short',
    ...['coursiva-api', 'coursiva-worker', 'mysql', 'redis', 'blackbox', 'prometheus', 'loki', 'tempo'].map((j) =>
      s('up', j, { job: j }, 1, 0),
    ),
  ),
  'uptime.probes': I(
    'short',
    ...PROBES.flatMap((p, i) => [
      s('up', p, { probe: p }, p === 'console' ? 0 : 1, 0),
      s('availability', p, { probe: p }, p === 'console' ? 0.97 : 1, 0, 'percentunit'),
      s('duration', p, { probe: p }, 0.08 + i * 0.03, 0, 's'),
      s('http_status', p, { probe: p }, p === 'console' ? 502 : 200, 0),
      ...(p.startsWith('api') ? [] : [s('tls_days', p, { probe: p }, p === 'canary-school' ? 9.4 : 61.2, 0, 'd')]),
    ]),
  ),
  'uptime.history': R('short', ...PROBES.map((p) => s('up', p, { probe: p }, 1, 0))),
  'uptime.duration': R('s', ...PROBES.map((p, i) => s('duration', p, { probe: p }, 0.08 + i * 0.03))),
  'uptime.tls': R(
    'd',
    ...PROBES.filter((p) => !p.startsWith('api')).map((p) => s('days', p, { probe: p }, p === 'canary-school' ? 9.4 : 61.2, 0)),
  ),
};

/** A smooth deterministic wave per series (same range → same values, like the server's aligned window). */
function wave(series: MockSeries, i: number, n: number, seed: number) {
  if (!series.amp) return series.base;
  const v =
    series.base + series.amp * Math.sin((i / Math.max(1, n)) * Math.PI * 4 + seed) + (series.amp / 3) * Math.sin(i * 1.7 + seed * 2);
  return Math.max(0, Number(v.toPrecision(5)));
}

function buildPanel(id: string, range: RangeKey, step: number, end: number): MonitoringPanel {
  const def = MOCK_PANELS[id]!;
  const mode = monitoringStack.get().prometheus;
  const base = { id, kind: def.kind, unit: def.unit, truncated: false };
  if (mode === 'unavailable') return { ...base, status: 'unavailable', message: unavailable('prometheus'), timestamps: [], series: [] };
  if (mode === 'error') return { ...base, status: 'error', message: failedMsg('prometheus'), timestamps: [], series: [] };
  if (mode === 'empty') return { ...base, status: 'empty', message: null, timestamps: def.kind === 'range' ? [] : [end], series: [] };
  const n = def.kind === 'range' ? Math.floor(RANGE_SECONDS[range] / step) + 1 : 1;
  const timestamps = def.kind === 'range' ? Array.from({ length: n }, (_, i) => end - (n - 1 - i) * step) : [end];
  const series: MonitoringSeries[] = def.series.map((x, k) => ({
    ref: x.ref,
    name: x.name,
    unit: x.unit ?? def.unit,
    labels: lbl(x.labels),
    values: timestamps.map((_, i) => wave(x, i, n, k + 1)),
  }));
  return { ...base, status: 'ok', message: null, timestamps, series };
}

const rangeOf = (raw: string | undefined): RangeKey => {
  const r = raw ?? '1h';
  if (!(RANGES as readonly string[]).includes(r)) throw invalid({ range: 'The range is one of 15m, 1h, 6h, 24h, 7d or 30d.' });
  return r as RangeKey;
};

// ---------- alerts, rules, silences ----------

const alertLabels = (name: string, severity: string, extra: Record<string, string> = {}) =>
  lbl({ alertname: name, severity, env: 'production', ...extra });

const ALERTS: MonitoringAlert[] = [
  {
    id: 'fp-probe-console',
    name: 'ProbeFailed',
    severity: 'critical',
    state: 'firing',
    summary: 'Probe console is failing',
    description: 'The console probe has failed for 5 minutes (HTTP 502).',
    labels: alertLabels('ProbeFailed', 'critical', { component: 'probe', probe: 'console' }),
    startsAt: ago({ m: 18 }),
    runbookUrl: 'https://github.com/example/coursiva/blob/main/backend-golang/docs/runbooks/ProbeFailed.md',
    grafanaUrl: 'https://grafana.example.com/d/coursiva-uptime',
    silencedBy: [],
    inhibited: false,
  },
  {
    id: 'fp-tls',
    name: 'TLSCertificateExpiresIn14Days',
    severity: 'warning',
    state: 'firing',
    summary: 'Certificate of canary-school expires in 9 days',
    description: 'Renew it before it expires: the probe sees 9.4 days left.',
    labels: alertLabels('TLSCertificateExpiresIn14Days', 'warning', { component: 'tls', probe: 'canary-school' }),
    startsAt: ago({ h: 26 }),
    runbookUrl: 'https://github.com/example/coursiva/blob/main/backend-golang/docs/runbooks/TLSCertificateExpiresIn14Days.md',
    grafanaUrl: 'https://grafana.example.com/d/coursiva-uptime',
    silencedBy: [],
    inhibited: false,
  },
  {
    id: 'pending-slow',
    name: 'CoursivaSlowRequests',
    severity: 'warning',
    state: 'pending',
    summary: 'p95 latency above 1 s on learner',
    description: '',
    labels: alertLabels('CoursivaSlowRequests', 'warning', { component: 'api', surface: 'learner' }),
    startsAt: ago({ m: 3 }),
    runbookUrl: 'https://github.com/example/coursiva/blob/main/backend-golang/docs/runbooks/CoursivaSlowRequests.md',
    grafanaUrl: 'https://grafana.example.com/d/coursiva-api',
    silencedBy: [],
    inhibited: false,
  },
];

const RULE_NAMES: [string, string, string][] = [
  ['CoursivaAPIDown', 'coursiva-api', 'critical'],
  ['CoursivaHigh5xxRate', 'coursiva-api', 'warning'],
  ['CoursivaSlowRequests', 'coursiva-api', 'warning'],
  ['CoursivaJobFailures', 'coursiva-jobs', 'warning'],
  ['CoursivaQueueBacklog', 'coursiva-jobs', 'warning'],
  ['MySQLDown', 'mysql', 'critical'],
  ['RedisDown', 'redis', 'critical'],
  ['ProbeFailed', 'probes', 'critical'],
  ['TLSCertificateExpiresIn14Days', 'probes', 'warning'],
  ['CoursivaAvailabilityBudgetBurnFast', 'coursiva-slo-alerts', 'critical'],
];

export const silences = collection<Silence>('monitoringSilences', () => [
  {
    id: '6c1f6e6e-0a0b-4c4c-9d9d-0123456789ab',
    state: 'active',
    matchers: [
      { name: 'alertname', value: 'HostDiskSpaceLow', isRegex: false, isEqual: true },
      { name: 'instance', value: 'app-2', isRegex: false, isEqual: true },
    ],
    startsAt: ago({ h: 2 }),
    endsAt: fromNow({ h: 4 }),
    createdBy: 'Coursiva console · sam@coursiva.io',
    comment: 'Disk resize in progress',
  },
  {
    id: '1a2b3c4d-0000-4000-8000-000000000001',
    state: 'expired',
    matchers: [{ name: 'alertname', value: 'CoursivaQueueBacklog', isRegex: false, isEqual: true }],
    startsAt: ago({ d: 2 }),
    endsAt: ago({ d: 1 }),
    createdBy: 'Coursiva console · ops@coursiva.io',
    comment: 'Bulk import',
  },
]);

const LABEL_NAME = /^[a-zA-Z_][a-zA-Z0-9_]{0,99}$/;

function validateSilence(body: SilenceInput) {
  const errors: Record<string, string> = {};
  const ms = Array.isArray(body.matchers) ? body.matchers : [];
  if (ms.length === 0 || ms.length > 10) errors.matchers = 'Add between 1 and 10 matchers.';
  let positive = false;
  ms.slice(0, 10).forEach((m, i) => {
    if (!LABEL_NAME.test(m.name)) errors[`matchers.${i}.name`] = 'A label name is letters, digits and underscores, e.g. alertname.';
    const isRegex = m.isRegex ?? false;
    const isEqual = m.isEqual ?? true;
    if (typeof m.value !== 'string' || m.value.length > 200 || /[\r\n\0]/.test(m.value)) {
      errors[`matchers.${i}.value`] = 'The value is a single line of at most 200 characters.';
      return;
    }
    if (isRegex) {
      try {
        if (new RegExp(`^(?:${m.value})$`).test('')) return;
      } catch {
        errors[`matchers.${i}.value`] = 'The value isn’t a valid regular expression.';
        return;
      }
    }
    if (isEqual && m.value !== '') positive = true;
  });
  if (!errors.matchers && ms.length && !positive)
    errors.matchers = 'At least one matcher must match a non-empty value (e.g. alertname=…): a silence can’t match every alert.';
  const d: unknown = body.durationMinutes;
  if (typeof d !== 'number' || !Number.isInteger(d) || d < 5 || d > 43_200)
    errors.durationMinutes = 'The duration is between 5 minutes and 30 days.';
  const c = (body.comment ?? '').trim();
  if (c.length < 3 || c.length > 500) errors.comment = 'Say why in 3–500 characters (it shows in Alertmanager).';
  if (Object.keys(errors).length) throw invalid(errors);
}

const matchersText = (ms: SilenceInput['matchers']) =>
  ms
    .map((m) => `${m.name}${(m.isRegex ?? false) ? ((m.isEqual ?? true) ? '=~' : '!~') : (m.isEqual ?? true) ? '=' : '!='}"${m.value}"`)
    .join(', ');

function durationText(min: number) {
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  return [d && `${d} d`, h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ');
}

// ---------- logs ----------

const MESSAGES: [string, string, string, Record<string, string>][] = [
  ['coursiva-api', 'info', 'request', { method: 'GET', route: '/api/v1/learner/courses', status: '200', duration_ms: '18' }],
  [
    'coursiva-api',
    'warn',
    'slow request',
    { method: 'POST', route: '/api/v1/tenant/courses/:id/publish', status: '200', duration_ms: '1240' },
  ],
  ['coursiva-worker', 'info', 'job succeeded', { job_type: 'mail.send', attempt: '1', duration_ms: '312' }],
  [
    'coursiva-api',
    'error',
    'request failed',
    { method: 'POST', route: '/api/v1/webhooks/stripe', status: '500', error: 'stripe: signature mismatch' },
  ],
  ['coursiva-worker', 'error', 'job failed', { job_type: 'media.transcode', attempt: '3', error: 'mux: asset errored' }],
  ['coursiva-api', 'debug', 'cache miss', { key_kind: 'site' }],
];

const NS = 1_000_000n;

/** A fixed set of lines, newest first, one every 37 seconds, so paging is deterministic. */
function logLines(): LogLine[] {
  const now = BigInt(Date.UTC(2026, 10, 24, 10, 0, 0)) * NS;
  return Array.from({ length: 260 }, (_, i) => {
    const [service, level, message, fields] = MESSAGES[i % MESSAGES.length]!;
    const ts = (now - BigInt(i) * 37_000n * NS).toString();
    const traceId = i % 3 === 0 ? (i === 0 ? MOCK_TRACE_ID : i.toString(16).padStart(32, 'a')) : null;
    return {
      id: `${ts}-${i}`,
      ts,
      time: new Date(Number(BigInt(ts) / NS)).toISOString(),
      service,
      level,
      message: i === 7 ? 'boom: "quoted" (paren) .* regex chars' : message,
      fields: lbl(fields),
      traceId,
      requestId: service === 'coursiva-api' ? `01JREQ${String(i).padStart(4, '0')}` : null,
      tenantId: i % 4 === 0 ? 'tn_amplify' : null,
    };
  });
}

const ID = /^[A-Za-z0-9._:-]{1,64}$/;
const TRACE = /^[0-9a-f]{32}$|^[0-9a-f]{16}$/;

// ---------- traces ----------

export const MOCK_TRACE_ID = '039a4db7df7711800ac3c209444af23c';

function mockTrace(id: string) {
  const spans: Span[] = [
    {
      spanId: '0000000000000001',
      parentSpanId: null,
      name: 'POST /api/v1/tenant/courses/:id/publish',
      service: 'coursiva-api',
      kind: 'server',
      startMs: 0,
      durationMs: 412.5,
      depth: 0,
      status: 'error',
      statusMessage: 'HTTP 500',
      attributes: lbl({
        'http.route': '/api/v1/tenant/courses/:id/publish',
        'http.response.status_code': '500',
        'coursiva.surface': 'tenant',
      }),
    },
    {
      spanId: '0000000000000002',
      parentSpanId: '0000000000000001',
      name: 'redis GET',
      service: 'coursiva-api',
      kind: 'client',
      startMs: 1.2,
      durationMs: 0.4,
      depth: 1,
      status: 'unset',
      statusMessage: null,
      attributes: lbl({ 'db.system.name': 'redis' }),
    },
    {
      spanId: '0000000000000003',
      parentSpanId: '0000000000000001',
      name: 'sql.conn.query',
      service: 'coursiva-api',
      kind: 'client',
      startMs: 2.1,
      durationMs: 8.3,
      depth: 1,
      status: 'unset',
      statusMessage: null,
      attributes: lbl({
        'db.system.name': 'mysql',
        'coursiva.db.role': 'tenant',
        'db.query.text': 'SELECT id, title FROM courses WHERE id = ?',
      }),
    },
    {
      spanId: '0000000000000004',
      parentSpanId: '0000000000000001',
      name: 'POST api.mux.com',
      service: 'coursiva-api',
      kind: 'client',
      startMs: 12,
      durationMs: 390,
      depth: 1,
      status: 'error',
      statusMessage: 'HTTP 503',
      attributes: lbl({ 'server.address': 'api.mux.com', 'http.response.status_code': '503' }),
    },
  ];
  return {
    traceId: id,
    rootService: 'coursiva-api',
    rootName: spans[0]!.name,
    startedAt: ago({ m: 7 }),
    durationMs: 412.5,
    spanCount: spans.length,
    errorCount: 2,
    services: ['coursiva-api'],
    truncated: false,
    spans,
  };
}

// ---------- handlers ----------

const mode = (k: SourceKey) => monitoringStack.get()[k];

const SOURCE_KEYS: SourceKey[] = ['prometheus', 'alertmanager', 'loki', 'tempo'];
/** Each source pinged, as /monitoring/sources (and the health check) report it. */
function sourceStatuses() {
  const st = monitoringStack.get();
  return SOURCE_KEYS.map((k) => ({
    key: k,
    name: SOURCE_NAMES[k],
    configured: st[k] !== 'unavailable',
    up: st[k] === 'unavailable' ? null : st[k] !== 'error',
    latencyMs: st[k] === 'unavailable' ? null : 12,
    version:
      st[k] === 'ok' || st[k] === 'empty' ? { prometheus: '3.16.0', alertmanager: '0.35.0', loki: '3.7.9', tempo: 'v3.1.1' }[k] : null,
    message: st[k] === 'error' ? failedMsg(k) : null,
  }));
}

// ---------- Settings (docs/api/monitoring.md → Settings) ----------

/** [unit, default, min, max, gauge] as the backends' TargetDefs. */
const TARGET_DEFS: Record<TargetKey, [TargetUnit, number, number, number, string]> = {
  slo_availability: ['percent', 99.9, 90, 99.999, 'slo:availability'],
  slo_latency: ['percent', 99, 90, 99.999, 'slo:latency'],
  slo_latency_threshold: ['seconds', 1, 0.25, 5, 'latency'],
  slo_jobs: ['percent', 99, 90, 99.999, 'slo:jobs'],
  http_5xx_percent: ['percent', 2, 0.1, 50, 'http_5xx_ratio'],
  slow_p95_seconds: ['seconds', 1.5, 0.1, 30, 'slow_p95_seconds'],
  rate_limited_rps: ['rps', 5, 0.1, 1000, 'rate_limited_rps'],
  queue_backlog: ['count', 500, 10, 100000, 'queue_backlog'],
  job_failures: ['count', 5, 1, 1000, 'job_failures'],
  disk_free_percent: ['percent', 10, 1, 50, 'disk_free_ratio'],
  cert_days_warning: ['days', 14, 2, 90, 'cert_days_warning'],
  cert_days_critical: ['days', 7, 1, 60, 'cert_days_critical'],
  mysql_connections_percent: ['percent', 80, 10, 99, 'mysql_connections_ratio'],
  redis_memory_percent: ['percent', 90, 10, 99, 'redis_memory_ratio'],
  probe_slow_seconds: ['seconds', 3, 0.5, 60, 'probe_slow_seconds'],
};
const LATENCY_BUCKETS = [0.25, 0.5, 1, 2.5, 5];
const fmtNum = (v: number) => String(Number(v.toFixed(6)));

export const monitoringTargets = singleton<Record<TargetKey, number>>(
  'monitoringTargets',
  () => Object.fromEntries(TARGET_KEYS.map((k) => [k, TARGET_DEFS[k][1]])) as Record<TargetKey, number>,
);

const targetViews = (v: Record<TargetKey, number>): MonitoringTarget[] =>
  TARGET_KEYS.map((key) => {
    const [unit, def, min, max, gauge] = TARGET_DEFS[key];
    return { key, unit, value: v[key], default: def, min, max, gauge, choices: key === 'slo_latency_threshold' ? LATENCY_BUCKETS : [] };
  });

/** The kind-specific fields a stored row may lack (rows seeded before Telegram and WhatsApp). */
type ChannelExtra =
  | 'chatId'
  | 'messageThreadId'
  | 'provider'
  | 'phoneNumberId'
  | 'accountSid'
  | 'from'
  | 'contentSid'
  | 'template'
  | 'language'
  | 'recipients'
  | 'parameters'
  | 'maxPerHour'
  | 'severities';

/** A channel with its secrets (the mock's sealed column; never returned). */
interface ChannelRow extends Omit<MonitoringChannel, 'secrets' | ChannelExtra>, Partial<Pick<MonitoringChannel, ChannelExtra>> {
  secrets: Partial<Record<ChannelSecretKey, string>>;
}
const CHANNEL_SECRETS: Record<ChannelKind, ChannelSecretKey[]> = {
  slack: ['url'],
  teams: ['url'],
  pagerduty: ['routing_key'],
  webhook: ['secret'],
  email: [],
  telegram: ['bot_token'],
  whatsapp: [],
};
/** A channel's secret keys (WhatsApp's depend on the provider), as the backends' SecretKeys. */
const secretKeysOf = (kind: ChannelKind, provider: string | null | undefined): ChannelSecretKey[] =>
  kind === 'whatsapp' ? (provider === 'meta' ? ['access_token'] : provider === 'twilio' ? ['auth_token'] : []) : CHANNEL_SECRETS[kind];
/** Receivers whose host contains this refuse deliveries (tests). */
export const MOCK_REFUSING_HOST = 'refuses.example.com';

export const monitoringChannels = collection<ChannelRow>('monitoringChannels', () => [
  {
    id: 'mch_01jq0w3e5d7d2v4k8m9n0p1q2r',
    kind: 'slack',
    name: 'Ops Slack',
    enabled: true,
    roles: [],
    addresses: [],
    url: null,
    secrets: { url: 'https://hooks.slack.com/services/T000/B000/XXXXXXXXXXXXXXXXXXXX1234' },
    lastStatus: 'sent',
    lastError: null,
    lastDeliveredAt: ago({ h: 2 }),
  },
  {
    id: 'mch_01jq0w3e5d7d2v4k8m9n0p1q2s',
    kind: 'email',
    name: 'On-call email',
    enabled: true,
    roles: ['owner', 'admin'],
    addresses: ['oncall@example.com'],
    url: null,
    secrets: {},
    lastStatus: null,
    lastError: null,
    lastDeliveredAt: null,
  },
  {
    id: 'mch_01jq0w3e5d7d2v4k8m9n0p1q2x',
    kind: 'webhook',
    name: 'Old status page hook',
    enabled: false,
    roles: [],
    addresses: [],
    url: 'https://hooks.example.com/coursiva',
    secrets: { secret: 'old-signing-secret-0123456789' },
    lastStatus: 'failed',
    lastError: 'the receiver answered HTTP 410',
    lastDeliveredAt: ago({ d: 9 }),
  },
]);

const SEVERITIES_MESSAGE = 'Choose at least one of critical, warning and info.';

/** A channel's severities in canonical order without duplicates; null when empty or anything else is in it. */
function normalizeSeverities(v: unknown): AlertSeverity[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.some((x) => !(ALERT_SEVERITIES as readonly unknown[]).includes(x))) return null;
  return ALERT_SEVERITIES.filter((s) => v.includes(s));
}

const channelView = (c: ChannelRow): MonitoringChannel => ({
  ...c,
  chatId: c.chatId ?? null,
  messageThreadId: c.messageThreadId ?? null,
  provider: c.provider ?? null,
  phoneNumberId: c.phoneNumberId ?? null,
  accountSid: c.accountSid ?? null,
  from: c.from ?? null,
  contentSid: c.contentSid ?? null,
  template: c.template ?? null,
  language: c.language ?? null,
  recipients: c.recipients ?? [],
  parameters: c.parameters ?? [],
  maxPerHour: c.maxPerHour ?? null,
  severities: c.severities?.length ? c.severities : [...ALERT_SEVERITIES],
  secrets: secretKeysOf(c.kind, c.provider).map((key) => {
    const v = c.secrets[key] ?? '';
    return { key, configured: v !== '', last4: v.length >= 12 ? v.slice(-4) : null };
  }),
});
const missingSecrets = (c: Pick<ChannelRow, 'kind' | 'provider' | 'secrets'>) =>
  secretKeysOf(c.kind, c.provider).some((k) => !c.secrets[k]);

export const monitoringRules = collection<MonitoringNotificationRule>('monitoringRules', () => [
  {
    id: 'mrt_01jq0w3e5d7d2v4k8m9n0p1q2t',
    name: 'Everything to Slack',
    severities: ['critical', 'warning'],
    channelIds: ['mch_01jq0w3e5d7d2v4k8m9n0p1q2r'],
    matchers: [],
    sendResolved: true,
    repeatMinutes: 0,
    quietStart: null,
    quietEnd: null,
    timezone: 'UTC',
    enabled: true,
    position: 1,
  },
  {
    id: 'mrt_01jq0w3e5d7d2v4k8m9n0p1q2y',
    name: 'Critical by email (nights)',
    severities: ['critical'],
    channelIds: ['mch_01jq0w3e5d7d2v4k8m9n0p1q2s'],
    matchers: [{ name: 'component', value: 'mysql|redis', isRegex: true }],
    sendResolved: false,
    repeatMinutes: 60,
    quietStart: '22:00',
    quietEnd: '07:00',
    timezone: 'Europe/London',
    enabled: true,
    position: 2,
  },
]);

/** Events keyed by a string (the mock table's id); `seq` is the wire id. */
type AlertEventRow = Omit<MonitoringAlertEvent, 'id' | 'ackedAt' | 'ackedByName' | 'escalatedAt'> &
  Partial<Pick<MonitoringAlertEvent, 'ackedAt' | 'ackedByName' | 'escalatedAt'>> & { id: string; seq: number };
const eventView = ({ seq, ...e }: AlertEventRow): MonitoringAlertEvent => ({
  ...e,
  id: seq,
  ackedAt: e.ackedAt ?? null,
  ackedByName: e.ackedByName ?? null,
  escalatedAt: e.escalatedAt ?? null,
});
export const alertEvents = collection<AlertEventRow>('monitoringAlertEvents', () => [
  {
    id: 'ev4',
    seq: 4,
    status: 'firing',
    alertname: 'MySQLDown',
    severity: 'critical',
    component: 'mysql',
    summary: 'MySQL is not answering on db-1',
    labels: lbl({ alertname: 'MySQLDown', severity: 'critical', component: 'mysql', instance: 'db-1' }),
    startsAt: ago({ m: 25 }),
    endsAt: null,
    receivedAt: ago({ m: 25 }),
    ackedAt: null,
    ackedByName: null,
    escalatedAt: ago({ m: 10 }),
    deliveries: [
      {
        channelId: 'mch_01jq0w3e5d7d2v4k8m9n0p1q2r',
        channelName: 'Ops Slack',
        channelKind: 'slack',
        status: 'sent',
        attempts: 1,
        error: null,
        heldUntil: null,
        sentAt: ago({ m: 25 }),
      },
      {
        channelId: 'mch_01jq0w3e5d7d2v4k8m9n0p1q2s',
        channelName: 'On-call email',
        channelKind: 'email',
        status: 'sent',
        attempts: 1,
        error: null,
        heldUntil: null,
        sentAt: ago({ m: 10 }),
      },
    ],
  },
  {
    id: 'ev3',
    seq: 3,
    status: 'firing',
    alertname: 'QueueBacklogHigh',
    severity: 'warning',
    component: 'queue',
    summary: 'The mail queue has 1,240 jobs waiting',
    labels: lbl({ alertname: 'QueueBacklogHigh', severity: 'warning', component: 'queue', queue: 'mail' }),
    startsAt: ago({ h: 1 }),
    endsAt: null,
    receivedAt: ago({ h: 1 }),
    ackedAt: ago({ m: 45 }),
    ackedByName: 'Sam Rivera',
    escalatedAt: null,
    deliveries: [
      {
        channelId: 'mch_01jq0w3e5d7d2v4k8m9n0p1q2r',
        channelName: 'Ops Slack',
        channelKind: 'slack',
        status: 'grouped',
        attempts: 0,
        error: null,
        heldUntil: null,
        sentAt: null,
      },
      {
        channelId: 'mch_01jq0w3e5d7d2v4k8m9n0p1q2s',
        channelName: 'On-call email',
        channelKind: 'email',
        status: 'folded',
        attempts: 0,
        error: null,
        heldUntil: null,
        sentAt: null,
      },
    ],
  },
  {
    id: 'ev2',
    seq: 2,
    status: 'resolved',
    alertname: 'ProbeFailed',
    severity: 'critical',
    component: 'probe',
    summary: 'Probe www-example failed',
    labels: lbl({ alertname: 'ProbeFailed', severity: 'critical', component: 'probe', probe: 'www-example' }),
    startsAt: ago({ h: 3 }),
    endsAt: ago({ h: 2 }),
    receivedAt: ago({ h: 2 }),
    deliveries: [
      {
        channelId: 'mch_01jq0w3e5d7d2v4k8m9n0p1q2r',
        channelName: 'Ops Slack',
        channelKind: 'slack',
        status: 'sent',
        attempts: 1,
        error: null,
        heldUntil: null,
        sentAt: ago({ h: 2 }),
      },
    ],
  },
  {
    id: 'ev1',
    seq: 1,
    status: 'firing',
    alertname: 'ProbeFailed',
    severity: 'critical',
    component: 'probe',
    summary: 'Probe www-example failed',
    labels: lbl({ alertname: 'ProbeFailed', severity: 'critical', component: 'probe', probe: 'www-example' }),
    startsAt: ago({ h: 3 }),
    endsAt: null,
    receivedAt: ago({ h: 3 }),
    deliveries: [
      {
        channelId: 'mch_01jq0w3e5d7d2v4k8m9n0p1q2r',
        channelName: 'Ops Slack',
        channelKind: 'slack',
        status: 'failed',
        attempts: 6,
        error: 'the receiver answered HTTP 404',
        heldUntil: null,
        sentAt: null,
      },
    ],
  },
]);

export const uptimeChecks = collection<Omit<MonitoringUptimeCheck, 'status'>>('monitoringUptimeChecks', () => [
  {
    id: 'muc_01jq0w3e5d7d2v4k8m9n0p1q2u',
    name: 'www-example',
    url: 'https://www.example.com/',
    module: 'http_2xx',
    interval: '1m',
    component: 'marketing',
    enabled: true,
  },
  {
    id: 'muc_01jq0w3e5d7d2v4k8m9n0p1q2z',
    name: 'status-page',
    url: 'https://status.example.com/',
    module: 'http_reachable',
    interval: '5m',
    component: 'status',
    enabled: false,
  },
]);

/** A stored window: a recurring one's times and state are worked out when read. */
type MaintenanceRow = Omit<MonitoringMaintenance, 'recurrence' | 'nextOccurrenceAt'> & { recurrence?: MonitoringRecurrence | null };
export const maintenanceWindows = collection<MaintenanceRow>('monitoringMaintenance', () => [
  {
    id: 'mmw_01jq0w3e5d7d2v4k8m9n0p1q3a',
    startsAt: ago({ d: 3 }),
    endsAt: ago({ d: 3, h: -1 }),
    scope: 'components',
    components: ['mysql'],
    checkIds: [],
    comment: 'Weekly backup verification',
    silenceIds: [],
    createdByName: 'Sam Rivera',
    cancelledAt: null,
    state: 'upcoming',
    recurrence: { days: [7], start: '03:00', durationMinutes: 60, timezone: 'Europe/London' },
  },
  {
    id: 'mmw_01jq0w3e5d7d2v4k8m9n0p1q2v',
    startsAt: ago({ d: 2 }),
    endsAt: ago({ d: 2, h: -1 }),
    scope: 'all',
    components: [],
    checkIds: [],
    comment: 'MySQL 8.4 upgrade',
    silenceIds: ['1b1f6e6e-0a0b-4c4c-9d9d-0123456789ab'],
    createdByName: 'Sam Rivera',
    cancelledAt: null,
    state: 'ended',
  },
  {
    id: 'mmw_01jq0w3e5d7d2v4k8m9n0p1q2w',
    startsAt: fromNow({ d: 1 }),
    endsAt: fromNow({ d: 1, h: 2 }),
    scope: 'components',
    components: ['mysql'],
    checkIds: [],
    comment: 'MySQL minor upgrade',
    silenceIds: ['2c2f6e6e-0a0b-4c4c-9d9d-0123456789ab'],
    createdByName: 'Sam Rivera',
    cancelledAt: null,
    state: 'upcoming',
  },
]);

const ulid = (prefix: string) =>
  `${prefix}_${Array.from({ length: 26 }, () => '0123456789abcdefghjkmnpqrstvwxyz'[Math.floor(Math.random() * 32)]).join('')}`;
const NAME = /^\S.{0,79}$/u;
const isUrl = (v: string, https: boolean) => {
  try {
    const u = new URL(v);
    return (u.protocol === 'https:' || (!https && u.protocol === 'http:')) && u.hostname !== '' && u.username === '' && u.password === '';
  } catch {
    return false;
  }
};
const metadataHost = (h: string) => /^(169\.254\.|\[?fe80:|metadata\.google\.internal$|\[?fd00:ec2::254)/i.test(h);
const MANAGE = () => {
  authorize('platform.manage');
  requireRecentPassword();
};

type ChannelBody = Partial<Omit<MonitoringChannelInput, 'secrets'>> & { secrets?: Record<string, unknown> };
type ChannelFields = Omit<ChannelRow, 'id' | 'lastStatus' | 'lastError' | 'lastDeliveredAt'>;

const TELEGRAM_TOKEN = /^\d{5,12}:[A-Za-z0-9_-]{30,64}$/;
const TELEGRAM_CHAT = /^(-?\d{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/;
const E164 = /^\+[1-9]\d{6,14}$/;
const WA_PHONE_ID = /^\d{5,20}$/;
const WA_TEMPLATE = /^[a-z0-9_]{1,512}$/;
const WA_LANGUAGE = /^[a-z]{2,3}(_[A-Z]{2})?$/;
const WA_TOKEN = /^[A-Za-z0-9_.|-]{20,512}$/;
const TWILIO_SID = /^AC[0-9a-f]{32}$/;
const TWILIO_TOKEN = /^[0-9a-fA-F]{32}$/;
const TWILIO_FROM = /^whatsapp:\+[1-9]\d{6,14}$/;
const TWILIO_CONTENT = /^HX[0-9a-f]{32}$/;
/** An export's placeholder for a secret ("re-enter" it after importing). */
const RE_ENTER = 're-enter';

/**
 * Checks a channel like the backends' validateChannel (errors keyed as the client reads them). `requireSecrets` false
 * (an import) accepts a channel whose secrets are still to be entered, still checking any that are given.
 */
function checkChannel(body: ChannelBody, current: ChannelRow | undefined, requireSecrets = true) {
  const errors: Record<string, string> = {};
  const kind = current?.kind ?? body.kind;
  if (!kind || !(CHANNEL_KINDS as readonly string[]).includes(kind))
    return { row: null, errors: { kind: 'The kind is slack, teams, email, pagerduty, webhook, telegram or whatsapp.' } };
  const name = (body.name ?? '').trim();
  if (!NAME.test(name)) errors.name = 'Name the channel in 1–80 characters.';
  let maxPerHour = current?.maxPerHour ?? null;
  if (body.maxPerHour !== undefined) {
    const m = body.maxPerHour;
    if (typeof m !== 'number' || !Number.isInteger(m) || m < 0 || m > 1000)
      errors.maxPerHour = 'Enter a whole number between 1 and 1000, or 0 for the default.';
    else maxPerHour = m === 0 ? null : m;
  }
  let severities = current?.severities;
  if (body.severities !== undefined) {
    const s = normalizeSeverities(body.severities);
    if (!s) errors.severities = SEVERITIES_MESSAGE;
    else severities = s;
  }
  let provider: WhatsAppProvider | null = null;
  let secrets: ChannelRow['secrets'] = { ...(current?.secrets ?? {}) };
  if (kind === 'whatsapp') {
    const p = (body.provider ?? '').trim() || current?.provider || '';
    if (p !== 'meta' && p !== 'twilio') errors.provider = 'The provider is meta or twilio.';
    else provider = p;
    // A provider change drops the other provider's secrets.
    const allowed = secretKeysOf(kind, provider);
    secrets = Object.fromEntries(Object.entries(secrets).filter(([k]) => (allowed as string[]).includes(k)));
  }
  const keys = secretKeysOf(kind, provider);
  for (const [k, raw] of Object.entries(body.secrets ?? {})) {
    const wire = toSnake(k) as ChannelSecretKey;
    if (!keys.includes(wire)) {
      errors[`secrets.${k}`] = 'Unknown secret.';
      continue;
    }
    const v = typeof raw === 'string' ? raw.trim() : '';
    if (v === '' || v === RE_ENTER) continue;
    if (v.length > 500 || /[\r\n\0]/.test(v)) {
      errors[`secrets.${k}`] = 'Enter a single line of at most 500 characters.';
      continue;
    }
    secrets[wire] = v;
  }
  // A secret is checked when given, else only when required.
  const check = (k: ChannelSecretKey) => requireSecrets || Boolean(secrets[k]);
  const row: ChannelFields = {
    kind,
    name,
    enabled: body.enabled ?? current?.enabled ?? true,
    roles: [],
    addresses: [],
    url: null,
    secrets,
    maxPerHour,
    severities,
  };
  if (
    kind === 'slack' &&
    check('url') &&
    !/^https:\/\/hooks\.slack\.com\/(services|workflows|triggers)\/[A-Za-z0-9/_-]{10,300}$/.test(secrets.url ?? '')
  )
    errors['secrets.url'] = 'Paste the Slack incoming webhook URL (https://hooks.slack.com/services/…).';
  if (kind === 'teams' && check('url') && !isUrl(secrets.url ?? '', true))
    errors['secrets.url'] = 'Paste the Teams workflow webhook URL (https://…).';
  if (kind === 'pagerduty' && check('routing_key') && !/^[A-Za-z0-9]{32}$/.test(secrets.routing_key ?? ''))
    errors['secrets.routingKey'] = 'The routing key is the 32-character Events API v2 integration key.';
  if (kind === 'webhook') {
    row.url = (body.url ?? '').trim() || current?.url || null;
    if (!row.url || !isUrl(row.url, false)) errors.url = 'Enter an http:// or https:// address.';
    else if (metadataHost(new URL(row.url).hostname)) errors.url = 'That address is a cloud metadata or link-local address.';
    if (check('secret') && (secrets.secret ?? '').length < 16)
      errors['secrets.secret'] = 'The signing secret is at least 16 characters (for example: openssl rand -hex 32).';
  }
  if (kind === 'email') {
    const roles = body.roles ?? current?.roles ?? [];
    const addresses = body.addresses ?? current?.addresses ?? [];
    if (roles.some((r) => !(STAFF_ROLES as readonly string[]).includes(r)))
      errors.roles = 'A role is owner, admin, support, finance or read_only.';
    row.roles = [...new Set(roles)];
    addresses.forEach((a, i) => {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.trim())) errors[`addresses.${String(i)}`] = 'Enter an email address.';
    });
    row.addresses = [...new Set(addresses.map((a) => a.trim().toLowerCase()))];
    if (row.addresses.length > 20) errors.addresses = 'At most 20 addresses.';
    if (row.roles.length === 0 && row.addresses.length === 0 && !errors.roles) errors.roles = 'Choose at least one staff role or address.';
  }
  if (kind === 'telegram') {
    row.chatId = (body.chatId ?? '').trim() || current?.chatId || '';
    if (!TELEGRAM_CHAT.test(row.chatId)) errors.chatId = 'The chat id is a number (e.g. -1001234567890) or @channelname.';
    row.messageThreadId = current?.messageThreadId ?? null;
    if (body.messageThreadId !== undefined) {
      const t = body.messageThreadId;
      if (typeof t !== 'number' || !Number.isInteger(t) || t < 0 || t > 2 ** 31 - 1)
        errors.messageThreadId = 'The topic id is a positive whole number (0 for none).';
      else row.messageThreadId = t > 0 ? t : null;
    }
    if (check('bot_token') && !TELEGRAM_TOKEN.test(secrets.bot_token ?? ''))
      errors['secrets.botToken'] = 'Paste the bot token from @BotFather (digits, a colon, then 30–64 letters, digits, - or _).';
  }
  if (kind === 'whatsapp') {
    row.provider = provider;
    // Blank keeps the stored value while the provider stays the same.
    const keep = (v: string | undefined, old: string | null | undefined) =>
      (v ?? '').trim() || (current && current.provider === provider ? (old ?? '') : '');
    const recipients = body.recipients ?? current?.recipients ?? [];
    const kept: string[] = [];
    recipients.forEach((r, i) => {
      const n = r.trim().replaceAll(' ', '');
      if (!E164.test(n)) errors[`recipients.${String(i)}`] = 'Enter a number in international format, e.g. +447700900123.';
      else if (!kept.includes(n)) kept.push(n);
    });
    if (recipients.length === 0 || kept.length > MAX_WHATSAPP_RECIPIENTS) errors.recipients = 'Add 1–10 recipients.';
    row.recipients = kept;
    let params: string[] = body.parameters ?? current?.parameters ?? [];
    if (params.length === 0) params = [...DEFAULT_WHATSAPP_PARAMETERS];
    row.parameters = [];
    params.forEach((p, i) => {
      if (!(WHATSAPP_FIELDS as readonly string[]).includes(p))
        errors[`parameters.${String(i)}`] = 'A parameter is alertname, status, severity, summary, component, starts_at, env or link.';
      else row.parameters?.push(p as WhatsAppField);
    });
    if (params.length > MAX_WHATSAPP_PARAMETERS) errors.parameters = 'Map at most 10 parameters.';
    if (provider === 'meta') {
      row.phoneNumberId = keep(body.phoneNumberId, current?.phoneNumberId);
      row.template = keep(body.template, current?.template);
      row.language = keep(body.language, current?.language) || 'en_US';
      if (!WA_PHONE_ID.test(row.phoneNumberId))
        errors.phoneNumberId = 'The phone number id is the 5–20 digit id from WhatsApp Manager (API Setup).';
      if (!WA_TEMPLATE.test(row.template))
        errors.template = 'The template name is lower-case letters, digits and underscores, e.g. coursiva_alert.';
      if (!WA_LANGUAGE.test(row.language)) errors.language = 'The language is the template’s code, e.g. en or en_US.';
      if (check('access_token') && !WA_TOKEN.test(secrets.access_token ?? ''))
        errors['secrets.accessToken'] = 'Paste a Cloud API access token (a permanent system user token).';
    }
    if (provider === 'twilio') {
      row.accountSid = keep(body.accountSid, current?.accountSid);
      row.from = keep(body.from, current?.from);
      row.contentSid = keep(body.contentSid, current?.contentSid);
      if (!TWILIO_SID.test(row.accountSid)) errors.accountSid = 'The Account SID is AC followed by 32 lower-case hex characters.';
      if (!TWILIO_FROM.test(row.from))
        errors.from = 'The sender is whatsapp: and the number in international format, e.g. whatsapp:+14155238886.';
      if (!TWILIO_CONTENT.test(row.contentSid)) errors.contentSid = 'The Content SID is HX followed by 32 lower-case hex characters.';
      if (check('auth_token') && !TWILIO_TOKEN.test(secrets.auth_token ?? ''))
        errors['secrets.authToken'] = 'The auth token is the 32-character token from the Twilio console.';
    }
  }
  return { row, errors };
}

function validateChannel(body: ChannelBody, current: ChannelRow | undefined) {
  const { row, errors } = checkChannel(body, current);
  if (!row || Object.keys(errors).length) throw invalid(errors);
  return row;
}

function validateRule(body: Partial<MonitoringNotificationRuleInput>) {
  const { rule, errors } = checkRule(
    body,
    monitoringChannels.all().map((c) => c.id),
  );
  if (Object.keys(errors).length) throw invalid(errors);
  return rule;
}

/** `ids`: the channels that exist (an import adds its own). */
function checkRule(body: Partial<MonitoringNotificationRuleInput>, ids: string[]) {
  const errors: Record<string, string> = {};
  const name = (body.name ?? '').trim();
  if (!NAME.test(name)) errors.name = 'Name the rule in 1–80 characters.';
  const severities = [...new Set(body.severities ?? [])];
  if (severities.length === 0 || severities.some((s) => !(ALERT_SEVERITIES as readonly string[]).includes(s)))
    errors.severities = 'Choose at least one severity.';
  const channelIds = [...new Set(body.channelIds ?? [])];
  if (channelIds.length === 0) errors.channelIds = 'Choose at least one channel.';
  else if (channelIds.some((c) => !ids.includes(c))) errors.channelIds = 'Choose channels that exist.';
  const matchers = (body.matchers ?? []).slice(0, 10);
  matchers.forEach((m, i) => {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,99}$/.test(m.name))
      errors[`matchers.${String(i)}.name`] = 'A label name is letters, digits and underscores, e.g. component.';
  });
  const repeat = body.repeatMinutes ?? 0;
  if (repeat < 0 || repeat > 10080 || (repeat > 0 && repeat < 5))
    errors.repeatMinutes = 'Repeat every 5 minutes to 7 days, or 0 for never.';
  const qs = (body.quietStart ?? '').trim();
  const qe = (body.quietEnd ?? '').trim();
  const hm = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (qs !== '' || qe !== '') {
    if (!hm.test(qs)) errors.quietStart = 'Quiet hours start at HH:MM (24-hour).';
    if (!hm.test(qe) || qe === qs) errors.quietEnd = 'Quiet hours end at HH:MM (24-hour), not when they start.';
  }
  const rule = {
    name,
    severities,
    channelIds,
    matchers: matchers.map((m) => ({ name: m.name, value: m.value, isRegex: m.isRegex })),
    sendResolved: body.sendResolved ?? true,
    repeatMinutes: repeat,
    quietStart: qs || null,
    quietEnd: qs ? qe : null,
    timezone: (body.timezone ?? '').trim() || 'UTC',
    enabled: body.enabled ?? true,
  };
  return { rule, errors };
}

function validateCheck(body: Partial<MonitoringUptimeCheckInput>, selfId: string | null) {
  const { check, errors } = checkCheck(body, selfId);
  if (Object.keys(errors).length) throw invalid(errors);
  return check;
}

function checkCheck(body: Partial<MonitoringUptimeCheckInput>, selfId: string | null) {
  const errors: Record<string, string> = {};
  const name = (body.name ?? '').trim();
  const url = (body.url ?? '').trim();
  const module = body.module ?? ('' as CheckModule);
  const interval = body.interval ?? '1m';
  const component = (body.component ?? '').trim() || 'probe';
  if (!/^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$/.test(name))
    errors.name = 'The name is 2–60 lower-case letters, digits and hyphens (it becomes the probe label).';
  else if (uptimeChecks.all().some((c) => c.name === name && c.id !== selfId)) errors.name = 'Another uptime check has this name.';
  if (!(CHECK_MODULES as readonly string[]).includes(module))
    errors.module = 'The expected result is http_2xx, http_reachable or tls_connect.';
  if (!(CHECK_INTERVALS as readonly string[]).includes(interval)) errors.interval = 'Probe every 30s, 1m or 5m.';
  if (!/^[a-z][a-z0-9_-]{0,39}$/.test(component)) errors.component = 'The component is a short lower-case label, e.g. api or marketing.';
  if (module === 'tls_connect') {
    const m = /^(\[[0-9a-fA-F:.]+\]|[^:/\s]+):(\d{1,5})$/.exec(url);
    if (!m) errors.url = 'A TLS check probes host:port, e.g. example.com:443.';
    else if (metadataHost(m[1] ?? '')) errors.url = 'That address is a cloud metadata or link-local address.';
  } else if (url.length > 500 || !isUrl(url, false)) {
    errors.url = /^[a-z]+:\/\/[^/]*@/i.test(url) ? 'Leave credentials out of the address.' : 'Enter an http:// or https:// address.';
  } else if (metadataHost(new URL(url).hostname)) errors.url = 'That address is a cloud metadata or link-local address.';
  return { check: { name, url, module, interval, component, enabled: body.enabled ?? true }, errors };
}

const checkStatus = (c: Omit<MonitoringUptimeCheck, 'status'>): UptimeCheckStatus | null =>
  !c.enabled
    ? null
    : c.url.includes(MOCK_REFUSING_HOST) || c.url.includes(':1/') || c.url.endsWith(':1')
      ? { up: false, durationSeconds: 0.004, httpStatus: 0, tlsDays: null, discovered: true }
      : { up: true, durationSeconds: 0.182, httpStatus: c.module === 'tls_connect' ? null : 200, tlsDays: 61.4, discovered: true };

const stateAt = (startsAt: string, endsAt: string, cancelled: boolean, now: number): MonitoringMaintenance['state'] =>
  cancelled ? 'cancelled' : now < Date.parse(startsAt) ? 'upcoming' : now < Date.parse(endsAt) ? 'active' : 'ended';

// ---------- weekly recurrence (as the backends' recurrence.go) ----------

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_NAMES = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const validZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz.length <= 64;
  } catch {
    return false;
  }
};

/** The wall-clock fields of an instant in a time zone. */
function zoneParts(ms: number, tz: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
  return { y: p.year ?? 1970, m: p.month ?? 1, d: p.day ?? 1, h: p.hour ?? 0, mi: p.minute ?? 0, s: p.second ?? 0 };
}
const zoneOffset = (ms: number, tz: string) => {
  const p = zoneParts(ms, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
};
/** The instant of a wall-clock time in a time zone. */
function zonedUtc(y: number, m: number, d: number, h: number, mi: number, tz: string) {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const first = guess - zoneOffset(guess, tz);
  return guess - zoneOffset(first, tz);
}

function checkRecurrence(input: Partial<MonitoringRecurrence>) {
  const errors: Record<string, string> = {};
  const days: number[] = [];
  for (const d of input.days ?? []) {
    if (!Number.isInteger(d) || d < 1 || d > 7) {
      errors['recurrence.days'] = 'Choose the days it repeats on (1 = Monday … 7 = Sunday).';
      break;
    }
    if (!days.includes(d)) days.push(d);
  }
  days.sort((a, b) => a - b);
  if (days.length === 0 && !errors['recurrence.days'])
    errors['recurrence.days'] = 'Choose the days it repeats on (1 = Monday … 7 = Sunday).';
  const start = (input.start ?? '').trim();
  if (!HHMM.test(start)) errors['recurrence.start'] = 'It starts at HH:MM (24-hour).';
  const durationMinutes = input.durationMinutes ?? 0;
  if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 1440)
    errors['recurrence.durationMinutes'] = 'It lasts 5 to 1440 minutes.';
  const timezone = (input.timezone ?? '').trim() || 'UTC';
  if (!validZone(timezone)) errors['recurrence.timezone'] = 'Choose a time zone, e.g. Europe/London.';
  return { recurrence: { days, start, durationMinutes, timezone } satisfies MonitoringRecurrence, errors };
}

/** The runs overlapping [from, to), in order: `start` local time on each chosen day, lasting durationMinutes. */
function occurrences(r: MonitoringRecurrence, from: number, to: number) {
  const [h = 0, mi = 0] = r.start.split(':').map(Number);
  const f = zoneParts(from, r.timezone);
  const out: { start: number; end: number }[] = [];
  for (let i = -2; ; i++) {
    const noon = new Date(Date.UTC(f.y, f.m - 1, f.d + i, 12));
    const start = zonedUtc(noon.getUTCFullYear(), noon.getUTCMonth() + 1, noon.getUTCDate(), h, mi, r.timezone);
    if (start >= to) break;
    const wd = noon.getUTCDay() === 0 ? 7 : noon.getUTCDay();
    if (!r.days.includes(wd)) continue;
    const end = start + r.durationMinutes * 60_000;
    if (end > from) out.push({ start, end });
  }
  return out;
}
const currentRun = (r: MonitoringRecurrence, now: number) => occurrences(r, now, now + 8 * 86_400_000)[0] ?? { start: now, end: now };
const nextRun = (r: MonitoringRecurrence, now: number) =>
  occurrences(r, now, now + 15 * 86_400_000).find((o) => o.start > now) ?? { start: now, end: now };
/** "Mon, Wed 02:00 for 60 min (Europe/London)". */
const describeRecurrence = (r: MonitoringRecurrence) =>
  `${r.days.map((d) => DAY_NAMES[d] ?? '').join(', ')} ${r.start} for ${String(r.durationMinutes)} min (${r.timezone})`;

/** A window as read: a recurring one's current or next run, its state (never ended) and its next start. */
function maintenanceView(w: MaintenanceRow, now = Date.now()): MonitoringMaintenance {
  const r = w.recurrence ?? null;
  if (!r) return { ...w, recurrence: null, nextOccurrenceAt: null, state: stateAt(w.startsAt, w.endsAt, Boolean(w.cancelledAt), now) };
  const run = currentRun(r, now);
  const startsAt = new Date(run.start).toISOString();
  const endsAt = new Date(run.end).toISOString();
  return {
    ...w,
    startsAt,
    endsAt,
    recurrence: r,
    nextOccurrenceAt: w.cancelledAt ? null : new Date(nextRun(r, now).start).toISOString(),
    state: stateAt(startsAt, endsAt, Boolean(w.cancelledAt), now),
  };
}
const maintenanceState = (w: MaintenanceRow, now = Date.now()) => maintenanceView(w, now).state;

const settingsHandlers = [
  http.get(
    route('/monitoring/settings'),
    handle(() => {
      authorize('platform.view');
      const stack = monitoringStack.get();
      return ok({
        environment: 'production',
        grafanaUrl: stack.grafana ? 'https://grafana.example.com' : null,
        runbookBaseUrl: 'https://github.com/example/coursiva/blob/main/backend-golang/docs/runbooks',
        via: stack.prometheus === 'unavailable' ? null : 'console',
        alertsWebhook: { path: '/api/ops/monitoring/alerts', configured: true },
        targetsSd: { path: '/api/ops/monitoring/targets', configured: false },
        retention: [
          { store: 'Prometheus (metrics)', retention: '45 days or 20 GB' },
          { store: 'Loki (logs)', retention: '30 days (Nginx 14 days)' },
          { store: 'Tempo (traces)', retention: '14 days' },
          { store: 'Alertmanager (silences)', retention: '5 days after they end' },
          { store: 'Alert history (this console)', retention: '90 days' },
        ],
      } satisfies MonitoringSettingsGeneral);
    }),
  ),
  http.get(
    route('/monitoring/settings/targets'),
    handle(() => {
      authorize('platform.view');
      return ok(targetViews(monitoringTargets.get()));
    }),
  ),
  http.put(
    route('/monitoring/settings/targets'),
    handle(async ({ request }) => {
      MANAGE();
      const body = await readBody<MonitoringTargetsInput>(request);
      const cur = monitoringTargets.get();
      const next = { ...cur };
      const errors: Record<string, string> = {};
      if (!Array.isArray(body.values) || body.values.length === 0) throw invalid({ values: 'Send at least one value.' });
      for (const { key, value } of body.values) {
        const camel = key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
        const d = (TARGET_DEFS as Partial<Record<string, (typeof TARGET_DEFS)[TargetKey]>>)[key];
        if (!d) errors[`values.${camel}`] = 'Unknown setting.';
        else if (typeof value !== 'number' || Number.isNaN(value)) errors[`values.${camel}`] = 'Enter a number.';
        else if (key === 'slo_latency_threshold' && !LATENCY_BUCKETS.includes(value))
          errors[`values.${camel}`] = 'Choose one of 0.25, 0.5, 1, 2.5, 5 seconds (the latency histogram’s buckets).';
        else if (value < d[2] || value > d[3]) errors[`values.${camel}`] = `Enter a value between ${fmtNum(d[2])} and ${fmtNum(d[3])}.`;
        else next[key] = value;
      }
      if (Object.keys(errors).length === 0 && next.cert_days_critical >= next.cert_days_warning)
        errors['values.certDaysCritical'] = 'The critical certificate warning must come later (fewer days) than the warning one.';
      if (Object.keys(errors).length) throw invalid(errors);
      const changes = TARGET_KEYS.filter((k) => cur[k] !== next[k]).map((k) => `${k} ${fmtNum(cur[k])} → ${fmtNum(next[k])}`);
      monitoringTargets.set(next);
      if (changes.length) recordAudit(`Updated monitoring targets: ${changes.join(', ')}`, 'Security');
      return ok(targetViews(next));
    }),
  ),
  http.get(
    route('/monitoring/channels'),
    handle(() => {
      authorize('platform.view');
      return ok(monitoringChannels.all().map(channelView));
    }),
  ),
  http.post(
    route('/monitoring/channels'),
    handle(async ({ request }) => {
      MANAGE();
      const row = validateChannel(await readBody(request), undefined);
      const c: ChannelRow = { ...row, id: ulid('mch'), lastStatus: null, lastError: null, lastDeliveredAt: null };
      monitoringChannels.insert(c);
      recordAudit(`Added alert channel ${c.name} (${c.kind})`, 'Security');
      return ok(channelView(c), 201);
    }),
  ),
  http.post(
    route('/monitoring/channels/:id/test'),
    handle(({ params }) => {
      MANAGE();
      const c = monitoringChannels.find(String(params.id));
      if (!c) throw notFound('Channel');
      const target = c.url ?? c.secrets.url ?? '';
      const error = target.includes(MOCK_REFUSING_HOST) ? 'the receiver answered HTTP 403' : null;
      monitoringChannels.update(c.id, {
        lastStatus: error ? 'failed' : 'sent',
        lastError: error,
        lastDeliveredAt: new Date().toISOString(),
      });
      recordAudit(`Sent a test alert to channel ${c.name}${error ? ` (failed: ${error})` : ''}`, 'Security');
      return ok({ ok: error === null, message: error ?? `Delivered to ${c.name}.` });
    }),
  ),
  http.put(
    route('/monitoring/channels/:id'),
    handle(async ({ request, params }) => {
      MANAGE();
      const cur = monitoringChannels.find(String(params.id));
      if (!cur) throw notFound('Channel');
      const row = validateChannel(await readBody(request), cur);
      monitoringChannels.update(cur.id, row);
      recordAudit(`Updated alert channel ${row.name}`, 'Security');
      return ok(channelView({ ...cur, ...row }));
    }),
  ),
  // The channel list's quick controls: on/off and which alerts it gets. Nothing written when nothing changes.
  http.patch(
    route('/monitoring/channels/:id'),
    handle(async ({ request, params }) => {
      MANAGE();
      const cur = monitoringChannels.find(String(params.id));
      if (!cur) throw notFound('Channel');
      const body: { enabled?: unknown; severities?: unknown } = await readBody(request);
      if (body.enabled === undefined && body.severities === undefined) throw invalid({ enabled: 'Send enabled, severities or both.' });
      if (body.enabled !== undefined && typeof body.enabled !== 'boolean')
        throw invalid({ enabled: 'The enabled field must be true or false.' });
      let severities: AlertSeverity[] | null = null;
      if (body.severities !== undefined) {
        severities = normalizeSeverities(body.severities);
        if (!severities) throw invalid({ severities: SEVERITIES_MESSAGE });
      }
      const view = channelView(cur);
      if (typeof body.enabled === 'boolean' && body.enabled !== cur.enabled) {
        monitoringChannels.update(cur.id, { enabled: body.enabled });
        recordAudit(`Turned ${body.enabled ? 'on' : 'off'} alert channel ${cur.name}`, 'Security');
      }
      if (severities && severities.join() !== view.severities.join()) {
        monitoringChannels.update(cur.id, { severities });
        recordAudit(`Alert channel ${cur.name} now receives ${severities.join(' + ')} alerts`, 'Security');
      }
      return ok(channelView(monitoringChannels.find(cur.id)!));
    }),
  ),
  http.delete(
    route('/monitoring/channels/:id'),
    handle(({ params }) => {
      MANAGE();
      const c = monitoringChannels.find(String(params.id));
      if (!c) throw notFound('Channel');
      monitoringChannels.remove(c.id);
      for (const r of monitoringRules.all())
        if (r.channelIds.includes(c.id)) monitoringRules.update(r.id, { channelIds: r.channelIds.filter((x) => x !== c.id) });
      recordAudit(`Deleted alert channel ${c.name}`, 'Security');
      return noContent();
    }),
  ),
  http.get(
    route('/monitoring/notification-rules'),
    handle(() => {
      authorize('platform.view');
      return ok([...monitoringRules.all()].sort((a, b) => a.position - b.position));
    }),
  ),
  http.post(
    route('/monitoring/notification-rules'),
    handle(async ({ request }) => {
      MANAGE();
      const r = validateRule(await readBody(request));
      const row: MonitoringNotificationRule = {
        ...r,
        id: ulid('mrt'),
        position: Math.max(0, ...monitoringRules.all().map((x) => x.position)) + 1,
      };
      monitoringRules.insert(row);
      recordAudit(`Added notification rule ${row.name}`, 'Security');
      return ok(row, 201);
    }),
  ),
  http.put(
    route('/monitoring/notification-rules/:id'),
    handle(async ({ request, params }) => {
      MANAGE();
      const cur = monitoringRules.find(String(params.id));
      if (!cur) throw notFound('Rule');
      const r = validateRule(await readBody(request));
      monitoringRules.update(cur.id, r);
      recordAudit(`Updated notification rule ${r.name}`, 'Security');
      return ok({ ...cur, ...r });
    }),
  ),
  http.delete(
    route('/monitoring/notification-rules/:id'),
    handle(({ params }) => {
      MANAGE();
      const cur = monitoringRules.find(String(params.id));
      if (!cur) throw notFound('Rule');
      monitoringRules.remove(cur.id);
      recordAudit(`Deleted notification rule ${cur.name}`, 'Security');
      return noContent();
    }),
  ),
  http.get(
    route('/monitoring/alert-history'),
    handle(({ request }) => {
      authorize('platform.view');
      const q = query(request);
      const status = q.get('status');
      const severity = q.get('severity');
      const errors: Record<string, string> = {};
      if (status && status !== 'firing' && status !== 'resolved') errors.status = 'The status is firing or resolved.';
      if (severity && !(ALERT_SEVERITIES as readonly string[]).includes(severity))
        errors.severity = 'The severity is critical, warning or info.';
      if (Object.keys(errors).length) throw invalid(errors);
      const rows = alertEvents
        .all()
        .filter((e) => (!status || e.status === status) && (!severity || e.severity === severity))
        .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.seq - a.seq)
        .map(eventView);
      return paginate(rows, request);
    }),
  ),
  http.get(
    route('/monitoring/uptime-checks'),
    handle(() => {
      authorize('platform.view');
      const m = mode('prometheus');
      const live = m === 'unavailable' ? 'unavailable' : m === 'error' ? 'error' : 'ok';
      const checks = [...uptimeChecks.all()]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ ...c, status: live === 'ok' ? checkStatus(c) : null }));
      return ok({
        liveStatus: live,
        message: live === 'ok' ? null : live === 'error' ? failedMsg('prometheus') : unavailable('prometheus'),
        checks,
      } satisfies MonitoringUptimeChecks);
    }),
  ),
  http.post(
    route('/monitoring/uptime-checks'),
    handle(async ({ request }) => {
      MANAGE();
      const c = { ...validateCheck(await readBody(request), null), id: ulid('muc') };
      uptimeChecks.insert(c);
      recordAudit(`Added uptime check ${c.name} (${c.url})`, 'Security');
      return ok({ ...c, status: null }, 201);
    }),
  ),
  http.put(
    route('/monitoring/uptime-checks/:id'),
    handle(async ({ request, params }) => {
      MANAGE();
      const cur = uptimeChecks.find(String(params.id));
      if (!cur) throw notFound('Uptime check');
      const c = validateCheck(await readBody(request), cur.id);
      uptimeChecks.update(cur.id, c);
      recordAudit(`Updated uptime check ${c.name} (${c.url})`, 'Security');
      return ok({ ...cur, ...c, status: null });
    }),
  ),
  http.delete(
    route('/monitoring/uptime-checks/:id'),
    handle(({ params }) => {
      MANAGE();
      const cur = uptimeChecks.find(String(params.id));
      if (!cur) throw notFound('Uptime check');
      uptimeChecks.remove(cur.id);
      recordAudit(`Deleted uptime check ${cur.name} (${cur.url})`, 'Security');
      return noContent();
    }),
  ),
  http.get(
    route('/monitoring/maintenance'),
    handle(() => {
      authorize('platform.view');
      const now = Date.now();
      const all = maintenanceWindows.all().map((w) => maintenanceView(w, now));
      const live = all.filter((w) => w.state === 'upcoming' || w.state === 'active').sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      const past = all
        .filter((w) => w.state === 'ended' || w.state === 'cancelled')
        .sort((a, b) => b.endsAt.localeCompare(a.endsAt))
        .slice(0, 50);
      return ok([...live, ...past]);
    }),
  ),
  http.post(
    route('/monitoring/maintenance'),
    handle(async ({ request }) => {
      MANAGE();
      const body = await readBody<Partial<MonitoringMaintenanceInput>>(request);
      const errors: Record<string, string> = {};
      const now = Date.now();
      let start = Number.NaN;
      let end = Number.NaN;
      let recurrence: MonitoringRecurrence | null = null;
      if (body.recurrence) {
        const r = checkRecurrence(body.recurrence);
        Object.assign(errors, r.errors);
        if (Object.keys(r.errors).length === 0) {
          recurrence = r.recurrence;
          const run = currentRun(recurrence, now);
          start = run.start;
          end = run.end;
        }
      } else {
        start = Date.parse(body.startsAt ?? '');
        end = Date.parse(body.endsAt ?? '');
        if (Number.isNaN(start)) errors.startsAt = 'Enter when it starts (ISO 8601).';
        if (Number.isNaN(end)) errors.endsAt = 'Enter when it ends (ISO 8601).';
        if (!Number.isNaN(start) && !Number.isNaN(end)) {
          if (start < now - 300_000) errors.startsAt = 'A window can’t start in the past.';
          if (end <= start || end - start > 7 * 86_400_000) errors.endsAt = 'It ends after it starts, at most 7 days later.';
        }
      }
      const { scope, components, checkIds, comment } = checkScope(body, errors, (id) => Boolean(uptimeChecks.find(id)));
      if (Object.keys(errors).length) throw invalid(errors);
      const m = mode('alertmanager');
      if (m === 'unavailable') throw new HttpError(409, 'Alertmanager isn’t connected. Set it up in Platform → Connections → Monitoring.');
      if (m === 'error') throw new HttpError(503, failedMsg('alertmanager'));
      const startsAt = new Date(Math.max(start, now)).toISOString();
      const endsAt = new Date(end).toISOString();
      const user = currentUser();
      // A recurring window's silences are created for its runs in the next 24 hours (the scheduler adds later ones).
      const silenceIds: string[] = [];
      if (!recurrence || start < now + 86_400_000) {
        const silence: Silence = {
          id: crypto.randomUUID(),
          state: Date.parse(startsAt) > now ? 'pending' : 'active',
          matchers: [
            { name: 'alertname', value: '.+', isRegex: true, isEqual: true },
            { name: 'alertname', value: 'Watchdog', isRegex: false, isEqual: false },
          ],
          startsAt,
          endsAt,
          createdBy: `Coursiva console · ${user?.email ?? 'console'}`,
          comment: `${recurrence ? 'Maintenance (recurring)' : 'Maintenance'}: ${comment}`,
        };
        silences.insert(silence);
        silenceIds.push(silence.id);
      }
      const w: MaintenanceRow = {
        id: ulid('mmw'),
        startsAt,
        endsAt,
        scope,
        components,
        checkIds,
        comment,
        silenceIds,
        createdByName: user?.name ?? null,
        cancelledAt: null,
        state: 'upcoming',
        recurrence,
      };
      w.state = maintenanceState(w, now);
      maintenanceWindows.insert(w);
      recordAudit(
        recurrence
          ? `Scheduled recurring maintenance ${describeRecurrence(recurrence)} (${scope}): ${comment}`
          : `Scheduled maintenance ${startsAt.slice(0, 16).replace('T', ' ')} – ${endsAt.slice(0, 16).replace('T', ' ')} UTC (${scope}): ${comment}`,
        'Security',
      );
      return ok(maintenanceView(w, now), 201);
    }),
  ),
  http.post(
    route('/monitoring/maintenance/:id/cancel'),
    handle(({ params }) => {
      MANAGE();
      const w = maintenanceWindows.find(String(params.id));
      if (!w) throw notFound('Maintenance window');
      const state = maintenanceState(w);
      if (state === 'cancelled' || state === 'ended') throw new HttpError(409, 'This window is already over.');
      for (const sid of w.silenceIds) if (silences.find(sid)) silences.update(sid, { state: 'expired', endsAt: new Date().toISOString() });
      const cancelledAt = new Date().toISOString();
      maintenanceWindows.update(w.id, { cancelledAt, state: 'cancelled' });
      recordAudit(`Cancelled maintenance: ${w.comment}`, 'Security');
      return ok(maintenanceView({ ...w, cancelledAt, state: 'cancelled' }));
    }),
  ),
  http.post(
    route('/monitoring/alert-history/:id/ack'),
    handle(({ params }) => {
      MANAGE();
      const seq = Number(params.id);
      const ev = alertEvents.all().find((e) => e.seq === seq);
      if (!Number.isInteger(seq) || !ev) throw notFound('Alert');
      if (!ev.ackedAt) {
        const at = new Date().toISOString();
        const name = currentUser()?.name ?? null;
        const all = alertEvents.all();
        // The event and the still-firing events of its fingerprint (alert name + start): no more repeats, no escalation.
        const open = all.filter(
          (e) =>
            e.alertname === ev.alertname &&
            e.startsAt === ev.startsAt &&
            e.status === 'firing' &&
            !e.ackedAt &&
            !all.some((r) => r.status === 'resolved' && r.alertname === e.alertname && r.startsAt === e.startsAt),
        );
        for (const e of [ev, ...open.filter((x) => x.id !== ev.id)]) alertEvents.update(e.id, { ackedAt: at, ackedByName: name });
        recordAudit(`Acknowledged alert ${ev.alertname}${ev.severity ? ` (${ev.severity})` : ''}`, 'Security');
      }
      const saved = alertEvents.find(ev.id);
      if (!saved) throw notFound('Alert');
      return ok(eventView(saved));
    }),
  ),
  http.get(
    route('/monitoring/settings/health'),
    handle(() => {
      authorize('platform.view');
      const rt = runtimeView();
      const st = monitoringStack.get();
      const last = alertEvents
        .all()
        .map((e) => e.receivedAt)
        .sort()
        .at(-1);
      return ok({
        components: [
          ...sourceStatuses(),
          {
            key: 'grafana',
            name: 'Grafana',
            configured: st.grafana,
            up: null,
            latencyMs: null,
            version: null,
            message: st.grafana ? 'Linked from the console; not pinged.' : null,
          },
        ],
        webhookToken: { configured: true, validFormat: true },
        targetsToken: { configured: false, validFormat: false },
        sdTargets: rt.effective.uptimeChecks ? uptimeChecks.all().filter((c) => c.enabled).length : 0,
        lastAlertReceivedAt: last ?? null,
        channels: monitoringChannels.all().map((c) => ({
          id: c.id,
          name: c.name,
          kind: c.kind,
          enabled: c.enabled,
          lastStatus: c.lastStatus,
          lastDeliveredAt: c.lastDeliveredAt,
          lastError: c.lastError,
        })),
        switch: { enabled: rt.enabled, forced: rt.forced, version: rt.version, effective: rt.effective.enabled },
        instances: rt.instances.map((i) => ({
          ...i,
          lagging: i.version < rt.version,
          stale: Date.now() - Date.parse(i.seenAt) > 30_000,
        })),
      } satisfies MonitoringHealth);
    }),
  ),
];

/** The scope, components, checks and comment of a window (errors added to `errors`), as the backends' ValidateMaintenance. */
function checkScope(
  body: { scope?: string; components?: string[]; checkIds?: string[]; comment?: string },
  errors: Record<string, string>,
  checkExists: (id: string) => boolean,
  checksKey = 'checkIds',
) {
  const scope = (body.scope ?? '') as MaintenanceScope;
  const components = [...new Set(body.components ?? [])];
  const checkIds = [...new Set(body.checkIds ?? [])];
  if (!(MAINTENANCE_SCOPES as readonly string[]).includes(scope)) errors.scope = 'The scope is all, components or checks.';
  if (scope === 'components' && (components.length === 0 || components.some((c) => !/^[a-z][a-z0-9_-]{0,39}$/.test(c))))
    errors.components =
      components.length === 0 ? 'Choose at least one component.' : 'A component is a short lower-case label, e.g. api or mysql.';
  if (scope === 'checks' && (checkIds.length === 0 || checkIds.some((id) => !checkExists(id))))
    errors[checksKey] = checkIds.length === 0 ? 'Choose at least one uptime check.' : 'Choose uptime checks that exist.';
  const comment = (body.comment ?? '').trim();
  if (comment.length < 3 || comment.length > 500) errors.comment = 'Say what the maintenance is in 3–500 characters.';
  return {
    scope,
    components: scope === 'components' ? components : [],
    checkIds: scope === 'checks' ? checkIds : [],
    comment,
  };
}

// ---------- Runtime: the master switch and Advanced ----------

const RUNTIME_DEFAULTS: MonitoringRuntimeSettings = {
  enabled: true,
  tracing: true,
  exemplars: true,
  collectors: true,
  notifications: true,
  uptimeChecks: true,
  sampleRatio: 0.1,
  collectorSeconds: 30,
  logMaxRangeHours: 168,
  logMaxLines: 200,
  panelCacheSeconds: 20,
  channelMaxPerHour: 30,
  groupWaitSeconds: 0,
  escalationMinutes: 0,
  escalationChannelIds: [],
};

/** The stored settings, the server's MONITORING_ENABLED override (tests flip `forced`) and the last switch change. */
export const monitoringRuntime = singleton<{
  settings: MonitoringRuntimeSettings;
  forced: boolean;
  version: number;
  switchedAt: string | null;
  switchedBy: string | null;
}>('monitoringRuntime', () => ({ settings: RUNTIME_DEFAULTS, forced: false, version: 1, switchedAt: null, switchedBy: null }));

function runtimeView(): MonitoringRuntime {
  const r = monitoringRuntime.get();
  const s = r.settings;
  const on = s.enabled && !r.forced;
  return {
    ...s,
    forced: r.forced,
    effective: {
      enabled: on,
      tracing: on && s.tracing,
      exemplars: on && s.tracing && s.exemplars,
      collectors: on && s.collectors,
      notifications: on && s.notifications,
      uptimeChecks: on && s.uptimeChecks,
    },
    version: r.version,
    instances: [
      {
        id: 'api-dev-1',
        kind: 'api',
        version: r.version,
        enabled: on,
        forced: r.forced,
        tracing: on && s.tracing,
        seenAt: new Date().toISOString(),
      },
      {
        id: 'worker-dev-1',
        kind: 'worker',
        version: r.version,
        enabled: on,
        forced: r.forced,
        tracing: on && s.tracing,
        seenAt: new Date().toISOString(),
      },
    ],
    switchedAt: r.switchedAt,
    switchedBy: r.switchedBy,
  };
}

/** The integer settings' bounds, as the backends' intBounds. */
const INT_BOUNDS: [keyof MonitoringRuntimeSettings, number, number][] = [
  ['collectorSeconds', 10, 600],
  ['logMaxRangeHours', 1, 720],
  ['logMaxLines', 10, 1000],
  ['panelCacheSeconds', 5, 300],
  ['channelMaxPerHour', 1, 1000],
  ['groupWaitSeconds', 0, 600],
  ['escalationMinutes', 0, 1440],
];
const RUNTIME_BOOLS = ['enabled', 'tracing', 'exemplars', 'collectors', 'notifications', 'uptimeChecks'] as const;

/** Validates a partial update over `cur` (errors keyed as the client reads them); `channelIds` are the existing channels. */
function applyRuntime(cur: MonitoringRuntimeSettings, body: MonitoringRuntimeInput, channelIds: string[]) {
  const next: MonitoringRuntimeSettings = { ...cur, escalationChannelIds: [...cur.escalationChannelIds] };
  const errors: Record<string, string> = {};
  for (const k of RUNTIME_BOOLS) {
    const v = body[k];
    if (typeof v === 'boolean') next[k] = v;
  }
  if (body.sampleRatio !== undefined) {
    const r = body.sampleRatio;
    if (typeof r !== 'number' || Number.isNaN(r) || r < 0 || r > 1)
      errors.sampleRatio = 'The sample ratio is between 0 and 1 (0.05–0.1 recommended).';
    else next.sampleRatio = r;
  }
  for (const [key, min, max] of INT_BOUNDS) {
    const v = body[key];
    if (v === undefined) continue;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
      errors[key] = `Enter a whole number between ${String(min)} and ${String(max)}.`;
    else (next as unknown as Record<string, number>)[key] = v;
  }
  if (body.escalationChannelIds !== undefined) {
    const ids: string[] = [];
    for (const id of body.escalationChannelIds) {
      if (!channelIds.includes(id)) {
        errors.escalationChannelIds = 'Choose channels that exist.';
        break;
      }
      if (!ids.includes(id)) ids.push(id);
    }
    next.escalationChannelIds = ids;
  }
  if (next.escalationMinutes > 0 && next.escalationChannelIds.length === 0 && !errors.escalationChannelIds)
    errors.escalationChannelIds = 'Choose the channels to escalate to, or set the escalation delay to 0.';
  return { next, errors };
}

/** A value as Go's fmt.Sprint prints it (the audit text). */
const sprint = (v: unknown): string => (Array.isArray(v) ? `[${v.map(sprint).join(' ')}]` : String(v));
const RUNTIME_WIRE_KEYS = (Object.keys(RUNTIME_DEFAULTS) as (keyof MonitoringRuntimeSettings)[])
  .map((k) => [toSnake(k), k] as const)
  .sort(([a], [b]) => a.localeCompare(b));
/** The settings that changed (wire names, sorted), as the backends' runtimeChanges / fieldChanges. */
const runtimeDiff = (a: MonitoringRuntimeSettings, b: MonitoringRuntimeSettings): MonitoringFieldChange[] =>
  RUNTIME_WIRE_KEYS.filter(([, k]) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map(([wire, k]) => ({
    key: wire,
    from: a[k],
    to: b[k],
  }));

const runtimeHandlers = [
  http.get(
    route('/monitoring/settings/runtime'),
    handle(() => {
      authorize('platform.view');
      return ok(runtimeView());
    }),
  ),
  http.put(
    route('/monitoring/settings/runtime'),
    handle(async ({ request }) => {
      MANAGE();
      const body = await readBody<MonitoringRuntimeInput>(request);
      const r = monitoringRuntime.get();
      const { next, errors } = applyRuntime(
        r.settings,
        body,
        monitoringChannels.all().map((c) => c.id),
      );
      if (Object.keys(errors).length) throw invalid(errors);
      const changes = runtimeDiff(r.settings, next);
      const switched = next.enabled !== r.settings.enabled;
      const user = currentUser();
      monitoringRuntime.set({
        ...r,
        settings: next,
        version: r.version + 1,
        ...(switched ? { switchedAt: new Date().toISOString(), switchedBy: user?.name ?? null } : {}),
      });
      if (changes.length)
        recordAudit(
          `Updated monitoring settings: ${changes.map((c) => `${c.key} ${sprint(c.from)} → ${sprint(c.to)}`).join(', ')}`,
          'Security',
        );
      return ok(runtimeView());
    }),
  ),
  http.get(
    route('/monitoring/settings/export'),
    handle(() => {
      authorize('platform.manage');
      const file = buildExport();
      recordAudit(
        `Exported monitoring settings (${String(file.channels?.length ?? 0)} channels, ${String(file.rules?.length ?? 0)} rules, ${String(file.uptimeChecks?.length ?? 0)} uptime checks)`,
        'Security',
      );
      return HttpResponse.json(snakeizeKeys({ data: file }), {
        headers: { 'Content-Disposition': 'attachment; filename="coursiva-monitoring-settings.json"' },
      });
    }),
  ),
  http.post(
    route('/monitoring/settings/import'),
    handle(async ({ request }) => {
      MANAGE();
      const text = await request.text();
      if (text.length > MAX_IMPORT_BYTES) throw new HttpError(413, 'The file is over 1 MB.');
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        throw invalid({ version: NOT_AN_EXPORT });
      }
      const plan = planImport(camelizeImport(raw));
      if (!plan.ok) throw invalid(plan.errors);
      const dry = query(request).get('dry_run');
      if (dry === '1' || dry === 'true') return ok({ ...plan.result, dryRun: true } satisfies MonitoringImportResult);
      plan.apply();
      const r = plan.result;
      recordAudit(
        `Imported monitoring settings: channels +${String(r.channels.add.length)} ~${String(r.channels.update.length)}, rules +${String(r.rules.add.length)} ~${String(r.rules.update.length)}, uptime checks +${String(r.uptimeChecks.add.length)} ~${String(r.uptimeChecks.update.length)}, recurring maintenance +${String(r.maintenance.add.length)}, targets ${String(r.targets.length)} changed, runtime ${String(r.runtime.length)} changed`,
        'Security',
      );
      return ok(r);
    }),
  ),
];

// ---------- export and import (as the backends' settings_advanced.go / settings_import.go) ----------

const MAX_IMPORT_BYTES = 1 << 20;
const NOT_AN_EXPORT = 'This isn’t a Coursiva monitoring settings export (version 1).';
const IMPORT_LIMITS = [
  ['channels', 100],
  ['rules', 200],
  ['uptimeChecks', 500],
  ['maintenance', 100],
] as const;

/** The export, in the app's camelCase: `ok()` sends it snake_case (target keys and secret names are snake_case already). */
function buildExport(): MonitoringSettingsExport {
  const channels = monitoringChannels.all();
  const nameOf = (id: string) => channels.find((c) => c.id === id)?.name;
  const checks = uptimeChecks.all();
  const { escalationChannelIds, ...runtime } = monitoringRuntime.get().settings;
  const configOf = (c: ChannelRow) => {
    const v = channelView(c);
    const all: Record<string, unknown> = {
      roles: v.roles,
      addresses: v.addresses,
      url: v.url,
      chatId: v.chatId,
      messageThreadId: v.messageThreadId,
      provider: v.provider,
      phoneNumberId: v.phoneNumberId,
      accountSid: v.accountSid,
      from: v.from,
      contentSid: v.contentSid,
      template: v.template,
      language: v.language,
      recipients: v.recipients,
      parameters: v.parameters,
      maxPerHour: v.maxPerHour,
      severities: v.severities,
    };
    return Object.fromEntries(Object.entries(all).filter(([, x]) => x !== null && x !== '' && !(Array.isArray(x) && x.length === 0)));
  };
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    targets: { ...monitoringTargets.get() },
    runtime: { ...runtime, escalationChannels: escalationChannelIds.map(nameOf).filter(Boolean) },
    channels: channels.map((c) => ({
      name: c.name,
      kind: c.kind,
      enabled: c.enabled,
      config: configOf(c),
      secrets: Object.fromEntries(secretKeysOf(c.kind, c.provider).map((k) => [k, RE_ENTER])),
    })),
    rules: [...monitoringRules.all()]
      .sort((a, b) => a.position - b.position)
      .map((r) => ({
        name: r.name,
        severities: r.severities,
        channels: r.channelIds.map(nameOf).filter((n): n is string => Boolean(n)),
        matchers: r.matchers,
        sendResolved: r.sendResolved,
        repeatMinutes: r.repeatMinutes,
        quietStart: r.quietStart,
        quietEnd: r.quietEnd,
        timezone: r.timezone,
        enabled: r.enabled,
      })),
    uptimeChecks: checks.map((c) => ({
      name: c.name,
      url: c.url,
      module: c.module,
      interval: c.interval,
      component: c.component,
      enabled: c.enabled,
    })),
    maintenance: maintenanceWindows
      .all()
      .filter((w): w is MaintenanceRow & { recurrence: MonitoringRecurrence } => Boolean(w.recurrence) && !w.cancelledAt)
      .map((w) => ({
        scope: w.scope,
        components: w.components,
        checks: w.checkIds.map((id) => checks.find((c) => c.id === id)?.name).filter((n): n is string => Boolean(n)),
        comment: w.comment,
        recurrence: w.recurrence,
      })),
  };
}

/** The uploaded file in camelCase, keeping target keys and secret names as they are on the wire. */
function camelizeImport(raw: unknown): Record<string, unknown> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  // A downloaded file is the whole response: `{ data: … }`.
  const file = o.data && typeof o.data === 'object' && !('version' in o) ? (o.data as Record<string, unknown>) : o;
  const targets = file.targets;
  const channels = Array.isArray(file.channels) ? (file.channels as Record<string, unknown>[]) : undefined;
  const out = camelizeKeys<Record<string, unknown>>(file);
  if (targets && typeof targets === 'object') out.targets = targets;
  if (channels && Array.isArray(out.channels))
    out.channels = (out.channels as Record<string, unknown>[]).map((c, i) => ({ ...c, secrets: channels[i]?.secrets ?? {} }));
  return out;
}

const emptyDiff = (): MonitoringDiffSet => ({ add: [], update: [], unchanged: [] });
const putDiff = (d: MonitoringDiffSet, label: string, created: boolean, changed: boolean) =>
  (created ? d.add : changed ? d.update : d.unchanged).push(label);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

type ImportPlan =
  | { ok: false; errors: Record<string, string> }
  | { ok: true; result: Omit<MonitoringImportResult, 'dryRun'> & { dryRun: false }; apply: () => void };

/**
 * Validates an export against the current settings (the forms' rules) and works out what importing it adds and
 * changes. It never deletes. Channels match by name and kind, rules and uptime checks by name, recurring maintenance
 * by comment, scope and recurrence. A channel whose secrets are missing is imported disabled.
 */
function planImport(f: Record<string, unknown>): ImportPlan {
  const errors: Record<string, string> = {};
  if (f.version !== 1) return { ok: false, errors: { version: NOT_AN_EXPORT } };
  const list = <T>(k: string): T[] => (Array.isArray(f[k]) ? (f[k] as T[]) : []);
  for (const [k, n] of IMPORT_LIMITS) if (list(k).length > n) errors[k] = `At most ${String(n)}.`;
  if (Object.keys(errors).length) return { ok: false, errors };
  const result: Omit<MonitoringImportResult, 'dryRun'> & { dryRun: false } = {
    dryRun: false,
    targets: [],
    runtime: [],
    channels: emptyDiff(),
    rules: emptyDiff(),
    uptimeChecks: emptyDiff(),
    maintenance: emptyDiff(),
    warnings: [],
  };
  const writes: (() => void)[] = [];

  // ---- channels ----
  const existing = monitoringChannels.all();
  const nameIds = new Map<string, string[]>();
  const allIds = existing.map((c) => c.id);
  for (const c of existing) nameIds.set(c.name, [...(nameIds.get(c.name) ?? []), c.id]);
  const seen = new Set<string>();
  list<{ name?: string; kind?: string; enabled?: boolean; config?: unknown; secrets?: Record<string, unknown> }>('channels').forEach(
    (ec, i) => {
      const pre = `channels.${String(i)}.`;
      const name = (ec.name ?? '').trim();
      const key = `${name}\0${ec.kind ?? ''}`;
      if (seen.has(key)) {
        errors[`${pre}name`] = 'Two channels in the file have this name and kind.';
        return;
      }
      seen.add(key);
      if (ec.config != null && (typeof ec.config !== 'object' || Array.isArray(ec.config))) {
        errors[`${pre}config`] = 'The config isn’t a valid channel configuration.';
        return;
      }
      const cur = existing.find((c) => c.name === name && c.kind === ec.kind);
      const secrets = Object.fromEntries(Object.entries(ec.secrets ?? {}).map(([k, v]) => [toCamel(k), v]));
      const { row, errors: ce } = checkChannel(
        { ...(ec.config as ChannelBody | undefined), kind: ec.kind as ChannelKind, name, enabled: ec.enabled ?? true, secrets },
        cur,
        false,
      );
      if (!row || Object.keys(ce).length) {
        for (const [k, v] of Object.entries(ce)) errors[pre + k] = v;
        return;
      }
      const label = `${row.name} (${row.kind})`;
      if (row.enabled && missingSecrets(row)) {
        row.enabled = false;
        result.warnings.push(`Channel ${label} needs its secrets re-entered; it is imported disabled.`);
      }
      if (cur) {
        const { id: _id, lastStatus: _s, lastError: _e, lastDeliveredAt: _d, ...before } = { ...channelView(cur), secrets: cur.secrets };
        const after = { ...channelView({ ...cur, ...row }), secrets: row.secrets };
        const { id: _i2, lastStatus: _s2, lastError: _e2, lastDeliveredAt: _d2, ...afterFields } = after;
        putDiff(result.channels, label, false, !same(before, afterFields));
        writes.push(() => monitoringChannels.update(cur.id, row));
      } else {
        const id = ulid('mch');
        nameIds.set(row.name, [...(nameIds.get(row.name) ?? []), id]);
        allIds.push(id);
        putDiff(result.channels, label, true, false);
        writes.push(() => monitoringChannels.insert({ ...row, id, lastStatus: null, lastError: null, lastDeliveredAt: null }));
      }
    },
  );
  const resolve = (name: string): [string, string] => {
    const ids = nameIds.get(name) ?? [];
    if (ids.length === 0) return ['', `Channel ${name} isn’t in the file or the console.`];
    if (ids.length > 1) return ['', `Two channels are named ${name}; rename one.`];
    return [ids[0] ?? '', ''];
  };

  // ---- rules ----
  const rules = monitoringRules.all();
  const seenRules = new Set<string>();
  list<Record<string, unknown> & { name?: string; channels?: string[] }>('rules').forEach((er, i) => {
    const pre = `rules.${String(i)}.`;
    const name = (er.name ?? '').trim();
    if (seenRules.has(name)) {
      errors[`${pre}name`] = 'Two rules in the file have this name.';
      return;
    }
    seenRules.add(name);
    const channelIds: string[] = [];
    for (const n of er.channels ?? []) {
      const [id, msg] = resolve(n);
      if (msg) {
        errors[`${pre}channels`] = msg;
        return;
      }
      channelIds.push(id);
    }
    const { rule, errors: re } = checkRule(
      {
        ...(er as Partial<MonitoringNotificationRuleInput>),
        name,
        channelIds,
        quietStart: (er.quietStart as string | null | undefined) ?? '',
        quietEnd: (er.quietEnd as string | null | undefined) ?? '',
      },
      allIds,
    );
    if (Object.keys(re).length) {
      for (const [k, v] of Object.entries(re)) errors[pre + (k === 'channelIds' ? 'channels' : k)] = v;
      return;
    }
    const cur = rules.find((r) => r.name === name);
    if (cur) {
      const { id: _id, position: _p, ...before } = cur;
      putDiff(result.rules, name, false, !same(before, rule));
      writes.push(() => monitoringRules.update(cur.id, rule));
    } else {
      putDiff(result.rules, name, true, false);
      writes.push(() =>
        monitoringRules.insert({ ...rule, id: ulid('mrt'), position: Math.max(0, ...monitoringRules.all().map((x) => x.position)) + 1 }),
      );
    }
  });

  // ---- uptime checks ----
  const checks = uptimeChecks.all();
  const checkNames = new Map(checks.map((c) => [c.name, c.id]));
  const seenChecks = new Set<string>();
  list<Partial<MonitoringUptimeCheckInput>>('uptimeChecks').forEach((ec, i) => {
    const pre = `uptimeChecks.${String(i)}.`;
    const name = (ec.name ?? '').trim();
    if (seenChecks.has(name)) {
      errors[`${pre}name`] = 'Two uptime checks in the file have this name.';
      return;
    }
    seenChecks.add(name);
    const cur = checks.find((c) => c.name === name);
    const { check, errors: ce } = checkCheck({ ...ec, name }, cur?.id ?? null);
    if (Object.keys(ce).length) {
      for (const [k, v] of Object.entries(ce)) errors[pre + k] = v;
      return;
    }
    if (cur) {
      const { id: _id, ...before } = cur;
      putDiff(result.uptimeChecks, name, false, !same(before, check));
      writes.push(() => uptimeChecks.update(cur.id, check));
    } else {
      const id = ulid('muc');
      checkNames.set(name, id);
      putDiff(result.uptimeChecks, name, true, false);
      writes.push(() => uptimeChecks.insert({ ...check, id }));
    }
  });

  // ---- recurring maintenance ----
  const windows = maintenanceWindows.all();
  list<{ scope?: string; components?: string[]; checks?: string[]; comment?: string; recurrence?: Partial<MonitoringRecurrence> | null }>(
    'maintenance',
  ).forEach((em, i) => {
    const pre = `maintenance.${String(i)}.`;
    if (!em.recurrence) {
      errors[`${pre}recurrence`] = 'Only recurring maintenance windows are imported.';
      return;
    }
    const checkIds: string[] = [];
    for (const n of em.checks ?? []) {
      const id = checkNames.get(n);
      if (!id) {
        errors[`${pre}checks`] = `Uptime check ${n} isn’t in the file or the console.`;
        return;
      }
      checkIds.push(id);
    }
    const we: Record<string, string> = {};
    const r = checkRecurrence(em.recurrence);
    Object.assign(we, r.errors);
    const scope = checkScope({ ...em, checkIds }, we, () => true, 'checks');
    if (Object.keys(we).length) {
      for (const [k, v] of Object.entries(we)) errors[pre + k] = v;
      return;
    }
    const label = `${scope.comment} (${describeRecurrence(r.recurrence)})`;
    const exists = windows.some(
      (w) => !w.cancelledAt && w.recurrence && w.comment === scope.comment && w.scope === scope.scope && same(w.recurrence, r.recurrence),
    );
    putDiff(result.maintenance, label, !exists, false);
    if (!exists) {
      const now = Date.now();
      const run = currentRun(r.recurrence, now);
      writes.push(() =>
        maintenanceWindows.insert({
          id: ulid('mmw'),
          startsAt: new Date(run.start).toISOString(),
          endsAt: new Date(run.end).toISOString(),
          ...scope,
          silenceIds: [],
          createdByName: currentUser()?.name ?? null,
          cancelledAt: null,
          state: 'upcoming',
          recurrence: r.recurrence,
        }),
      );
    }
  });

  // ---- targets ----
  const curTargets = monitoringTargets.get();
  const nextTargets = { ...curTargets };
  const rawTargets = f.targets;
  if (rawTargets != null && typeof rawTargets === 'object') {
    for (const [key, value] of Object.entries(rawTargets as Record<string, unknown>)) {
      const d = (TARGET_DEFS as Partial<Record<string, (typeof TARGET_DEFS)[TargetKey]>>)[key];
      const at = `targets.${toCamel(key)}`;
      if (!d) errors[at] = 'Unknown setting.';
      else if (typeof value !== 'number' || Number.isNaN(value)) errors[at] = 'Enter a number.';
      else if (key === 'slo_latency_threshold' && !LATENCY_BUCKETS.includes(value))
        errors[at] = 'Choose one of 0.25, 0.5, 1, 2.5, 5 seconds (the latency histogram’s buckets).';
      else if (value < d[2] || value > d[3]) errors[at] = `Enter a value between ${fmtNum(d[2])} and ${fmtNum(d[3])}.`;
      else nextTargets[key as TargetKey] = value;
    }
  }
  result.targets = TARGET_KEYS.filter((k) => curTargets[k] !== nextTargets[k]).map((k) => ({
    key: k,
    from: curTargets[k],
    to: nextTargets[k],
  }));

  // ---- runtime ----
  const rawRuntime = f.runtime;
  const curRuntime = monitoringRuntime.get().settings;
  let nextRuntime = curRuntime;
  if (rawRuntime != null) {
    if (typeof rawRuntime !== 'object' || Array.isArray(rawRuntime)) errors.runtime = 'The runtime settings aren’t valid.';
    else {
      const { escalationChannels, ...rest } = rawRuntime as Record<string, unknown> & { escalationChannels?: string[] };
      const input = rest as MonitoringRuntimeInput;
      if (Array.isArray(escalationChannels)) {
        const ids: string[] = [];
        for (const n of escalationChannels) {
          const [id, msg] = resolve(n);
          if (msg) {
            errors['runtime.escalationChannels'] = msg;
            break;
          }
          ids.push(id);
        }
        input.escalationChannelIds = ids;
      }
      const { next, errors: re } = applyRuntime(curRuntime, input, allIds);
      for (const [k, v] of Object.entries(re))
        if (!errors['runtime.escalationChannels']) errors[`runtime.${k === 'escalationChannelIds' ? 'escalationChannels' : k}`] = v;
      nextRuntime = next;
    }
  }
  result.runtime = runtimeDiff(curRuntime, nextRuntime);

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    result,
    apply: () => {
      for (const w of writes) w();
      if (result.targets.length) monitoringTargets.set(nextTargets);
      if (result.runtime.length) {
        const r = monitoringRuntime.get();
        monitoringRuntime.set({ ...r, settings: nextRuntime, version: r.version + 1 });
      }
    },
  };
}

export const handlers = [
  ...runtimeHandlers,
  ...settingsHandlers,
  http.get(
    route('/monitoring/sources'),
    handle(() => {
      authorize('platform.view');
      const st = monitoringStack.get();
      return ok({
        via: SOURCE_KEYS.some((k) => st[k] !== 'unavailable') ? 'console' : null,
        environment: 'production',
        grafanaUrl: st.grafana ? 'https://grafana.example.com' : null,
        sources: sourceStatuses(),
      });
    }),
  ),
  http.get(
    route('/monitoring/panels'),
    handle(({ request }) => {
      authorize('platform.view');
      const qs = query(request);
      const range = rangeOf(qs.get('range'));
      const ids = [
        ...new Set(
          (qs.get('panels') ?? '')
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ];
      if (!ids.length) throw invalid({ panels: 'Ask for at least one panel.' });
      if (ids.length > 16) throw invalid({ panels: 'Ask for at most 16 panels at once.' });
      const unknown = ids.find((x) => !(x in MOCK_PANELS));
      if (unknown) throw invalid({ panels: `Unknown panel: ${unknown.slice(0, 60)}.` });
      if (ids.some((x) => MOCK_PANELS[x]!.params)) {
        if (!/^\/[A-Za-z0-9/_:.{}*~-]{0,200}$/.test(qs.get('route') ?? ''))
          throw invalid({ route: 'The route is a route template, e.g. /api/v1/tenant/courses/:id.' });
        if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes((qs.get('method') ?? '').toUpperCase()))
          throw invalid({ method: 'The method is an HTTP method, e.g. GET.' });
      }
      const seconds = RANGE_SECONDS[range];
      const asked = Number(qs.get('step') ?? 0);
      const lo = Math.max(15, Math.ceil(seconds / 11000));
      const step = Math.min(Math.max(asked > 0 ? asked : RANGE_STEP[range], lo), Math.max(lo, Math.floor(seconds / 10)));
      const end = Math.floor(Date.now() / 1000 / step) * step;
      return ok({
        range,
        start: end - Math.floor(seconds / step) * step,
        end,
        step,
        panels: ids.map((x) => buildPanel(x, range, step, end)),
      });
    }),
  ),
  http.get(
    route('/monitoring/slos'),
    handle(() => {
      authorize('platform.view');
      const m = mode('prometheus');
      if (m === 'unavailable' || m === 'error')
        return ok({ status: m, message: m === 'error' ? failedMsg('prometheus') : unavailable('prometheus'), slos: [] });
      if (m === 'empty')
        return ok({
          status: 'empty',
          message: null,
          slos: (['availability', 'latency', 'jobs'] as const).map((key) => ({
            key,
            objective: key === 'availability' ? 0.999 : 0.99,
            sli: null,
            budgetRemaining: null,
            burnFast: null,
            burnSlow: null,
            status: 'unknown',
          })),
        });
      return ok({
        status: 'ok',
        message: null,
        slos: [
          { key: 'availability', objective: 0.999, sli: 0.99962, budgetRemaining: 0.62, burnFast: 0.4, burnSlow: 0.9, status: 'good' },
          { key: 'latency', objective: 0.99, sli: 0.9921, budgetRemaining: 0.21, burnFast: 2.1, burnSlow: 3.4, status: 'warn' },
          { key: 'jobs', objective: 0.99, sli: 0.9978, budgetRemaining: 0.78, burnFast: 0, burnSlow: 0.3, status: 'good' },
        ],
      });
    }),
  ),
  http.get(
    route('/monitoring/routes'),
    handle(({ request }) => {
      authorize('platform.view');
      const range = rangeOf(query(request).get('range'));
      const m = mode('prometheus');
      if (m !== 'ok')
        return ok({
          status: m,
          message: m === 'error' ? failedMsg('prometheus') : m === 'unavailable' ? unavailable('prometheus') : null,
          range,
          truncated: false,
          routes: [],
        });
      const rows: [string, string, string, number, number, number, number, number][] = [
        ['learner', 'GET', '/api/v1/learner/courses', 12.4, 0, 0.3, 0, 0.08],
        ['learner', 'GET', '/api/v1/learner/courses/:id/lessons/:lesson', 8.1, 0.0004, 0.2, 0.05, 0.12],
        ['tenant', 'POST', '/api/v1/tenant/courses/:id/publish', 0.4, 0.021, 0.01, 0, 1.31],
        ['webhooks', 'POST', '/api/v1/webhooks/stripe', 0.9, 0.003, 0.02, 0, 0.21],
        ['platform', 'GET', '/api/v1/platform/tenants', 0.3, 0, 0, 0, 0.09],
        ['marketing', 'POST', '/api/v1/marketing/signup', 0.2, 0, 0.04, 0.03, 0.44],
      ];
      return ok({
        status: 'ok',
        message: null,
        range,
        truncated: false,
        routes: rows.map(([surface, method, r, rps, errorRatio, clientErrorRate, rateLimitedRate, p95]) => ({
          surface,
          method,
          route: r,
          rps,
          errorRatio,
          clientErrorRate,
          rateLimitedRate,
          p95,
        })),
      });
    }),
  ),
  http.get(
    route('/monitoring/alerts'),
    handle(() => {
      authorize('platform.view');
      const m = mode('alertmanager');
      const counts = { critical: 0, warning: 0, info: 0, pending: 0, suppressed: 0 };
      if (m === 'unavailable' || m === 'error')
        return ok({
          status: m,
          message: m === 'error' ? failedMsg('alertmanager') : unavailable('alertmanager'),
          alerts: [],
          counts,
          pendingStatus: 'ok',
        });
      const silenced = silences.all().filter((x) => x.state === 'active');
      const alerts =
        m === 'empty'
          ? []
          : ALERTS.map((a) => {
              const by = silenced.filter((x) =>
                x.matchers.every((mt) =>
                  a.labels.some(
                    (l) =>
                      l.name === mt.name &&
                      (mt.isRegex ? new RegExp(`^(?:${mt.value})$`).test(l.value) : l.value === mt.value) === mt.isEqual,
                  ),
                ),
              );
              return by.length && a.state === 'firing' ? { ...a, state: 'suppressed' as const, silencedBy: by.map((x) => x.id) } : a;
            });
      for (const a of alerts) {
        if (a.state === 'pending') counts.pending += 1;
        else if (a.state === 'suppressed') counts.suppressed += 1;
        else if (a.severity === 'critical') counts.critical += 1;
        else if (a.severity === 'warning') counts.warning += 1;
        else counts.info += 1;
      }
      return ok({ status: alerts.length ? 'ok' : 'empty', message: null, alerts, counts, pendingStatus: 'ok' });
    }),
  ),
  http.get(
    route('/monitoring/rules'),
    handle(() => {
      authorize('platform.view');
      const m = mode('prometheus');
      if (m !== 'ok')
        return ok({
          status: m,
          message: m === 'error' ? failedMsg('prometheus') : m === 'unavailable' ? unavailable('prometheus') : null,
          rules: [],
        });
      return ok({
        status: 'ok',
        message: null,
        rules: RULE_NAMES.map(([name, group, severity]) => {
          const alert = ALERTS.find((a) => a.name === name);
          return {
            name,
            group,
            severity,
            state: alert ? (alert.state === 'pending' ? 'pending' : 'firing') : 'inactive',
            health: 'ok',
            lastError: null,
            active: alert ? 1 : 0,
            forSeconds: severity === 'critical' ? 120 : 600,
            summary: alert?.summary ?? `${name} watches its signal`,
            runbookUrl: `https://github.com/example/coursiva/blob/main/backend-golang/docs/runbooks/${name}.md`,
            lastEvalSecondsAgo: 12,
          };
        }),
      });
    }),
  ),
  http.get(
    route('/monitoring/silences'),
    handle(() => {
      authorize('platform.view');
      const m = mode('alertmanager');
      if (m === 'unavailable' || m === 'error')
        return ok({ status: m, message: m === 'error' ? failedMsg('alertmanager') : unavailable('alertmanager'), silences: [] });
      const list = silences.all();
      const live = list.filter((x) => x.state !== 'expired').sort((a, b) => a.endsAt.localeCompare(b.endsAt));
      const ended = list
        .filter((x) => x.state === 'expired')
        .sort((a, b) => b.endsAt.localeCompare(a.endsAt))
        .slice(0, 20);
      const all = [...live, ...ended];
      return ok({ status: all.length ? 'ok' : 'empty', message: null, silences: all });
    }),
  ),
  http.post(
    route('/monitoring/silences'),
    handle(async ({ request }) => {
      authorize('platform.manage');
      requireRecentPassword();
      const body = await readBody<SilenceInput>(request);
      validateSilence(body);
      const m = mode('alertmanager');
      if (m === 'unavailable') throw new HttpError(409, 'Alertmanager isn’t connected. Set it up in Platform → Connections → Monitoring.');
      if (m === 'error') throw new HttpError(503, failedMsg('alertmanager'));
      const user = currentUser();
      const row: Silence = {
        id: crypto.randomUUID(),
        state: 'active',
        matchers: body.matchers.map((x) => ({ name: x.name, value: x.value, isRegex: x.isRegex ?? false, isEqual: x.isEqual ?? true })),
        startsAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + body.durationMinutes * 60_000).toISOString(),
        createdBy: `Coursiva console · ${user?.email ?? 'console'}`,
        comment: body.comment.trim(),
      };
      silences.insert(row);
      recordAudit(`Silenced alerts matching ${matchersText(body.matchers)} for ${durationText(body.durationMinutes)}`, 'Security');
      return ok(row, 201);
    }),
  ),
  http.delete(
    route('/monitoring/silences/:id'),
    handle(({ params }) => {
      authorize('platform.manage');
      requireRecentPassword();
      const sid = String(params.id);
      const row = /^[0-9a-fA-F-]{8,64}$/.test(sid) ? silences.find(sid) : undefined;
      if (!row) throw notFound('Silence');
      if (mode('alertmanager') === 'unavailable')
        throw new HttpError(409, 'Alertmanager isn’t connected. Set it up in Platform → Connections → Monitoring.');
      silences.update(sid, { state: 'expired', endsAt: new Date().toISOString() });
      recordAudit(`Expired alert silence ${sid}`, 'Security');
      return noContent();
    }),
  ),
  http.get(
    route('/monitoring/logs'),
    handle(({ request }) => {
      authorize('platform.view');
      const qs = query(request);
      const errors: Record<string, string> = {};
      const service = qs.get('service') ?? '';
      const level = (qs.get('level') ?? '').toLowerCase();
      const text = (qs.get('q') ?? '').trim();
      const requestId = (qs.get('request_id') ?? '').trim();
      const tenantId = (qs.get('tenant_id') ?? '').trim();
      const traceId = (qs.get('trace_id') ?? '').trim().toLowerCase();
      const before = qs.get('before') ?? '';
      const limit = Number(qs.get('limit') ?? 100);
      if (service && !['coursiva-api', 'coursiva-worker', 'nginx'].includes(service))
        errors.service = 'The service is coursiva-api, coursiva-worker or nginx.';
      if (level && !['error', 'warn', 'info', 'debug'].includes(level)) errors.level = 'The level is error, warn, info or debug.';
      if (Array.from(new Intl.Segmenter().segment(text)).length > 200 || /[\r\n\0]/.test(text))
        errors.q = 'Search for at most 200 characters on one line.';
      if (requestId && !ID.test(requestId)) errors.requestId = 'A request id is letters, digits and . _ : - (at most 64).';
      if (tenantId && !ID.test(tenantId)) errors.tenantId = 'A tenant id is letters, digits and . _ : - (at most 64).';
      if (traceId && !TRACE.test(traceId)) errors.traceId = 'A trace id is 32 (or 16) hexadecimal characters.';
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) errors.limit = 'The limit is between 1 and 200.';
      if (before && !/^[0-9]{1,20}$/.test(before)) errors.before = 'The cursor is the ts of the oldest line shown.';
      rangeOf(qs.get('range'));
      if (Object.keys(errors).length) throw invalid(errors);
      const m = mode('loki');
      if (m === 'unavailable' || m === 'error')
        return ok({ status: m, message: m === 'error' ? failedMsg('loki') : unavailable('loki'), lines: [], before: null });
      if (m === 'empty') return ok({ status: 'empty', message: null, lines: [], before: null });
      const needle = text.toLowerCase();
      const matches = logLines().filter(
        (l) =>
          (service ? l.service === service : l.service !== 'nginx') &&
          (!level || l.level === level) &&
          (!needle || `${l.message} ${l.fields.map((x) => x.value).join(' ')}`.toLowerCase().includes(needle)) &&
          (!requestId || l.requestId === requestId) &&
          (!tenantId || l.tenantId === tenantId) &&
          (!traceId || l.traceId === traceId) &&
          (!before || BigInt(l.ts) < BigInt(before)),
      );
      const lines = matches.slice(0, limit);
      return ok({
        status: lines.length ? 'ok' : 'empty',
        message: null,
        lines,
        before: lines.length === limit && matches.length > limit ? lines.at(-1)!.ts : null,
      });
    }),
  ),
  http.get(
    route('/monitoring/traces'),
    handle(({ request }) => {
      authorize('platform.view');
      const qs = query(request);
      const kind = qs.get('kind') ?? 'slow';
      if (kind !== 'slow' && kind !== 'errors') throw invalid({ kind: 'The kind is slow or errors.' });
      const minMs = Number(qs.get('min_ms') ?? 500);
      if (![100, 250, 500, 1000, 2000, 5000].includes(minMs))
        throw invalid({ minMs: 'The threshold is one of 100, 250, 500, 1000, 2000 or 5000 ms.' });
      rangeOf(qs.get('range'));
      const m = mode('tempo');
      if (m === 'unavailable' || m === 'error')
        return ok({ status: m, message: m === 'error' ? failedMsg('tempo') : unavailable('tempo'), kind, traces: [] });
      if (m === 'empty') return ok({ status: 'empty', message: null, kind, traces: [] });
      const all = [
        {
          traceId: MOCK_TRACE_ID,
          rootService: 'coursiva-api',
          rootName: 'POST /api/v1/tenant/courses/:id/publish',
          startedAt: ago({ m: 7 }),
          durationMs: 412.5,
          error: true,
        },
        {
          traceId: 'fedcba9876543210fedcba9876543210',
          rootService: 'coursiva-worker',
          rootName: 'job media.transcode',
          startedAt: ago({ m: 21 }),
          durationMs: 2310,
          error: false,
        },
        {
          traceId: '0123456789abcdef0123456789abcdef',
          rootService: 'coursiva-api',
          rootName: 'GET /api/v1/learner/courses',
          startedAt: ago({ m: 33 }),
          durationMs: 184,
          error: false,
        },
      ];
      const traces = all
        .filter((x) => (kind === 'errors' ? x.error : x.durationMs > minMs))
        .sort((a, b) => (kind === 'slow' ? b.durationMs - a.durationMs : b.startedAt.localeCompare(a.startedAt)))
        .map(({ error: _e, ...rest }) => rest);
      return ok({ status: traces.length ? 'ok' : 'empty', message: null, kind, traces });
    }),
  ),
  http.get(
    route('/monitoring/traces/:id'),
    handle(({ params }) => {
      authorize('platform.view');
      const tid = String(params.id).toLowerCase();
      if (!TRACE.test(tid)) throw invalid({ id: 'A trace id is 32 (or 16) hexadecimal characters.' });
      const m = mode('tempo');
      if (m === 'unavailable' || m === 'error')
        return ok({ status: m, message: m === 'error' ? failedMsg('tempo') : unavailable('tempo'), trace: null });
      if (m === 'empty' || tid === '00000000000000000000000000000000')
        return ok({
          status: 'empty',
          message: 'No trace with this id in Tempo (traces are kept 14 days, and only sampled requests are traced).',
          trace: null,
        });
      return ok({ status: 'ok', message: null, trace: mockTrace(tid) });
    }),
  ),
];
