// Section helpers shared by the monitoring components (kept apart from component files for fast refresh).
import { usePanels } from './api';
import type { Matcher, MonitoringAlert, MonitoringPanel, MonitoringPanels, MonitoringSeries, RangeKey } from './types';
import { useMonitoringView } from './view';

/** Where the monitoring connection is set up. */
export const CONNECTIONS_HREF = '/platform/connections?section=monitoring#conn-monitoring';

/** Loads a section's panels in one request (range and auto-refresh from the page). */
export function useSectionPanels(
  ids: readonly string[],
  extra: { route?: string; method?: string; enabled?: boolean; range?: RangeKey } = {},
) {
  const view = useMonitoringView();
  return usePanels(ids, extra.range ?? view.range, { auto: view.auto, ...extra });
}

export type PanelsQuery = ReturnType<typeof useSectionPanels>;

export const panelOf = (q: { data?: MonitoringPanels }, id: string): MonitoringPanel | undefined => q.data?.panels.find((p) => p.id === id);

/** The single value of an instant panel's first series with `ref` (and optionally a label match). */
export function valueOf(p: MonitoringPanel | undefined, ref?: string, label?: [string, string]): number | null {
  const s = p?.series.find(
    (x) => (ref == null || x.ref === ref) && (!label || x.labels.some((l) => l.name === label[0] && l.value === label[1])),
  );
  return s?.values[0] ?? null;
}

/** The value of a label on a series. */
export const labelOf = (labels: { name: string; value: string }[], name: string) => labels.find((l) => l.name === name)?.value ?? '';

/** Matchers that silence one alert: its name plus its identifying labels (never severity or alertstate). */
export function matchersFor(a: MonitoringAlert): Matcher[] {
  const keep = ['alertname', 'env', 'instance', 'job', 'queue', 'probe', 'check'];
  return a.labels
    .filter((l) => keep.includes(l.name) && l.value !== '')
    .map((l) => ({ name: l.name, value: l.value, isRegex: false, isEqual: true }));
}

const VIZ = ['--viz1', '--viz2', '--viz3', '--viz4', '--viz5', '--viz6', '--viz7', '--viz8'] as const;
const MAX_COLOURED = 7;
const ADDITIVE = new Set(['reqps', 'ops', 'qps', 'short', 'Bps', 'bytes']);

export interface ChartSeries {
  name: string;
  values: (number | null)[];
  /** Token of the series colour (`--viz3`), or `--tx4` for "Other". */
  color: string;
}

/** Keeps the 7 largest series and folds the rest into "Other" (sum for additive units, else max). */
export function foldSeries(series: MonitoringSeries[], unit: string, otherLabel: string): ChartSeries[] {
  const total = (s: MonitoringSeries) => s.values.reduce<number>((a, v) => a + (v ?? 0), 0);
  if (series.length <= VIZ.length) return series.map((s, i) => ({ name: s.name, values: s.values, color: VIZ[i]! }));
  const ranked = [...series].sort((a, b) => total(b) - total(a));
  const keep = new Set(ranked.slice(0, MAX_COLOURED));
  const kept = series.filter((s) => keep.has(s));
  const rest = series.filter((s) => !keep.has(s));
  const len = series[0]?.values.length ?? 0;
  const other = Array.from({ length: len }, (_, i) => {
    const vals = rest.map((s) => s.values[i]).filter((v): v is number => v != null);
    if (!vals.length) return null;
    return ADDITIVE.has(unit) ? vals.reduce((a, v) => a + v, 0) : Math.max(...vals);
  });
  return [...kept.map((s, i) => ({ name: s.name, values: s.values, color: VIZ[i]! })), { name: otherLabel, values: other, color: '--tx4' }];
}

/** The IANA time zones the browser knows (UTC when it can't list them). */
export function timeZones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC'];
  }
}

/** The viewer's time zone. */
export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** Time zone options with `current` first when the browser doesn't list it. */
export function zoneOptions(current: string) {
  const tzs = timeZones();
  return (tzs.includes(current) ? tzs : [current, ...tzs]).map((z) => [z, z] as const);
}
