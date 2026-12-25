// The page-wide view state every section reads: the time range and auto-refresh (both kept in the URL by the page),
// and the Grafana base URL for "Open in Grafana" links.
import { createContext, useContext } from 'react';
import type { RangeKey } from './types';

export interface MonitoringView {
  range: RangeKey;
  auto: boolean;
  grafanaUrl: string | null;
}

export const MonitoringViewContext = createContext<MonitoringView>({ range: '1h', auto: false, grafanaUrl: null });

export const useMonitoringView = () => useContext(MonitoringViewContext);

/** Grafana dashboards per section (uids from deploy/monitoring/grafana/dashboards). */
export const DASHBOARDS = {
  overview: { uid: 'coursiva-overview', name: 'Coursiva · Overview' },
  alerts: { uid: 'coursiva-overview', name: 'Coursiva · Overview' },
  api: { uid: 'coursiva-api', name: 'Coursiva · API' },
  jobs: { uid: 'coursiva-jobs', name: 'Coursiva · Jobs & queue' },
  datastores: { uid: 'coursiva-datastores', name: 'Coursiva · Data stores & providers' },
  infra: { uid: 'coursiva-host', name: 'Host & Nginx' },
  uptime: { uid: 'coursiva-uptime', name: 'Uptime & certificates' },
  logs: { uid: 'coursiva-logs', name: 'Coursiva · Logs' },
  traces: { uid: 'coursiva-overview', name: 'Coursiva · Overview' },
  settings: { uid: 'coursiva-overview', name: 'Coursiva · Overview' },
} as const;

/** Grafana's time range for a console range: `now-1h` … `now`. */
export const grafanaHref = (base: string, uid: string, range: RangeKey) => `${base}/d/${uid}?from=now-${range}&to=now`;
