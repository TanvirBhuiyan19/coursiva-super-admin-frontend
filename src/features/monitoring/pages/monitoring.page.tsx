// Platform → Monitoring: Prometheus, Alertmanager, Loki and Tempo, read by the server (docs/api/monitoring.md). Every
// section's panels come from the server's catalogue; the range and auto-refresh apply to all of them and live in the URL.
import { Link } from 'react-router-dom';
import { Badge, ChipGroup, Dot, LoadingRegion, Screen, Skeleton, Toggle } from '@/components/ui';
import { SectionedPage, SectionPanel } from '@/components/ui/Sectioned';
import { SECTION_IDS } from '@/app/deepLinks';
import { useCan } from '@/features/auth/useCan';
import { useSection } from '@/lib/useSection';
import { useUrlState } from '@/lib/useUrlState';
import { useAlerts, useSources } from '../api';
import { Alerts } from '../components/Alerts';
import { Api } from '../components/Api';
import { DataStores, Infra, Uptime } from '../components/Infra';
import { Jobs } from '../components/Jobs';
import { Logs } from '../components/Logs';
import { Overview } from '../components/Overview';
import { Settings } from '../components/Settings';
import { MonitoringOffBadge, MonitoringOffCallout } from '../components/Switch';
import { CONNECTIONS_HREF } from '../lib';
import { Traces } from '../components/Traces';
import { useT } from '../i18n';
import { RANGES, type LogFilter, type RangeKey } from '../types';
import { DASHBOARDS, grafanaHref, MonitoringViewContext } from '../view';

const SECTIONS = SECTION_IDS.monitoring;
type Section = (typeof SECTIONS)[number];

const isRange = (v: string): v is RangeKey => (RANGES as readonly string[]).includes(v);
const SERVICES = ['', 'coursiva-api', 'coursiva-worker', 'nginx'] as const;
const LEVELS = ['', 'error', 'warn', 'info', 'debug'] as const;
const pick = <T extends string>(list: readonly T[], v: string): T => ((list as readonly string[]).includes(v) ? (v as T) : list[0]!);

function SourcesStrip({ auto }: { auto: boolean }) {
  const t = useT();
  const q = useSources(auto);
  // While the sources load, a strip of badge shapes holds the row the real strip (or its callout) takes.
  if (!q.data)
    return q.isPending ? (
      <LoadingRegion>
        <div className="hstack wrap" style={{ gap: 6 }}>
          {[96, 84, 92, 104, 88].map((w, i) => (
            <Skeleton key={i} h={22} w={w} r={5} />
          ))}
        </div>
      </LoadingRegion>
    ) : null;
  const d = q.data;
  if (!d.sources.some((s) => s.configured))
    return (
      <div className="callout callout--warn" role="status">
        <div>
          <strong>{t('sources.noneTitle')}</strong> {t('sources.noneBody')} <Link to={CONNECTIONS_HREF}>{t('sources.setUp')}</Link>
        </div>
      </div>
    );
  return (
    <ul className="plain-list hstack wrap" aria-label={t('sources.title')} style={{ gap: 6 }}>
      {d.sources.map((s) => (
        <li key={s.key}>
          {!s.configured ? (
            <Link to={CONNECTIONS_HREF}>
              <Badge tone="flat">{t('sources.notConnected', { name: s.name })}</Badge>
            </Link>
          ) : (
            <Badge
              tone={s.up ? 'good' : 'bad'}
              title={
                s.up ? t('sources.upTitle', { name: s.name, version: s.version ?? '', ms: s.latencyMs ?? 0 }) : (s.message ?? undefined)
              }
            >
              <Dot tone={s.up ? 'good' : 'bad'} size={6} /> {s.up ? t('sources.up', { name: s.name }) : t('sources.down', { name: s.name })}
            </Badge>
          )}
        </li>
      ))}
      {d.environment && (
        <li>
          <Badge tone="flat">{t('sources.environment', { env: d.environment })}</Badge>
        </li>
      )}
    </ul>
  );
}

export default function MonitoringPage() {
  const t = useT();
  const [f, setF] = useUrlState({
    range: '1h',
    refresh: '',
    route: '',
    method: '',
    service: '',
    level: '',
    q: '',
    requestId: '',
    tenantId: '',
    traceId: '',
    trace: '',
    hStatus: '',
    hSeverity: '',
    page: '1',
  });
  const [section, setSection, sectionHref] = useSection(SECTIONS, 'overview');
  const range: RangeKey = isRange(f.range) ? f.range : '1h';
  const auto = f.refresh === 'on';
  const sources = useSources(auto);
  const alerts = useAlerts(auto);
  const grafanaUrl = sources.data?.grafanaUrl ?? null;
  const firing = alerts.data ? alerts.data.counts.critical + alerts.data.counts.warning + alerts.data.counts.info : 0;
  const logFilter: LogFilter = {
    service: pick(SERVICES, f.service),
    level: pick(LEVELS, f.level),
    q: f.q,
    requestId: f.requestId,
    tenantId: f.tenantId,
    traceId: f.traceId,
    range,
  };
  const href = (s: Section, extra: Record<string, string> = {}) => {
    const p = new URLSearchParams({ ...(s === 'overview' ? {} : { section: s }), ...extra });
    if (range !== '1h') p.set('range', range);
    return `/platform/monitoring?${p.toString()}`;
  };
  const traceHref = (id: string) => href('traces', { trace: id });
  const logsHref = (id: string) => href('logs', { traceId: id });
  const dashboard = DASHBOARDS[section];
  const canManage = useCan()('platform.manage');

  return (
    <Screen max={1400} label={t('screenLabel')}>
      <MonitoringViewContext.Provider value={{ range, auto, grafanaUrl }}>
        <div className="toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="toolbar-group">
            <ChipGroup
              label={t('toolbar.range')}
              caption={t('toolbar.rangeCaption')}
              value={range}
              onChange={(v) => setF({ range: v })}
              options={RANGES.map((r) => [r, t(`toolbar.ranges.${r}`)] as const)}
            />
          </div>
          <div className="hstack" style={{ gap: 12, marginLeft: 'auto', flexWrap: 'wrap' }}>
            <MonitoringOffBadge />
            <span className="hstack" style={{ gap: 6 }} title={t('toolbar.pausedHidden')}>
              <Toggle on={auto} onChange={(on) => setF({ refresh: on ? 'on' : '' })} label={t('toolbar.autoRefresh')} />
              <span className="t-sm" aria-hidden="true">
                {t('toolbar.autoRefreshShort')}
              </span>
            </span>
            {grafanaUrl && (
              <a
                href={grafanaHref(grafanaUrl, dashboard.uid, range)}
                target="_blank"
                rel="noreferrer noopener"
                aria-label={t('toolbar.openGrafanaLabel', { dashboard: dashboard.name })}
              >
                {t('toolbar.openGrafana')}
              </a>
            )}
          </div>
        </div>
        <SourcesStrip auto={auto} />
        {section !== 'settings' && <MonitoringOffCallout settingsHref={canManage ? `${href('settings')}#mon-settings-switch` : null} />}
        <SectionedPage
          sections={SECTIONS.map((id) => ({
            id,
            label: t(`sections.${id}`),
            ...(id === 'alerts' && firing > 0
              ? { badge: firing, badgeLabel: t('sections.alertsBadge', { count: firing }), badgeTone: 'bad' as const }
              : {}),
          }))}
          active={section}
          onChange={setSection}
          label={t('sections.nav')}
          href={sectionHref}
        >
          <SectionPanel active={section === 'overview'}>
            <MonitoringViewContext.Provider value={{ range, auto: auto && section === 'overview', grafanaUrl }}>
              <Overview alertsHref={href('alerts')} />
            </MonitoringViewContext.Provider>
          </SectionPanel>
          <SectionPanel active={section === 'alerts'}>
            <MonitoringViewContext.Provider value={{ range, auto: auto && section === 'alerts', grafanaUrl }}>
              <Alerts />
            </MonitoringViewContext.Provider>
          </SectionPanel>
          <SectionPanel active={section === 'api'}>
            <MonitoringViewContext.Provider value={{ range, auto: auto && section === 'api', grafanaUrl }}>
              <Api route={f.route} method={f.method} onRoute={(r) => setF({ route: r?.route ?? '', method: r?.method ?? '' })} />
            </MonitoringViewContext.Provider>
          </SectionPanel>
          <SectionPanel active={section === 'jobs'}>
            <MonitoringViewContext.Provider value={{ range, auto: auto && section === 'jobs', grafanaUrl }}>
              <Jobs />
            </MonitoringViewContext.Provider>
          </SectionPanel>
          <SectionPanel active={section === 'datastores'}>
            <MonitoringViewContext.Provider value={{ range, auto: auto && section === 'datastores', grafanaUrl }}>
              <DataStores />
            </MonitoringViewContext.Provider>
          </SectionPanel>
          <SectionPanel active={section === 'infra'}>
            <MonitoringViewContext.Provider value={{ range, auto: auto && section === 'infra', grafanaUrl }}>
              <Infra />
            </MonitoringViewContext.Provider>
          </SectionPanel>
          <SectionPanel active={section === 'uptime'}>
            <MonitoringViewContext.Provider value={{ range, auto: auto && section === 'uptime', grafanaUrl }}>
              <Uptime />
            </MonitoringViewContext.Provider>
          </SectionPanel>
          <SectionPanel active={section === 'logs'}>
            <MonitoringViewContext.Provider value={{ range, auto: auto && section === 'logs', grafanaUrl }}>
              <Logs key={JSON.stringify(logFilter)} filter={logFilter} onFilter={(patch) => setF(patch)} traceHref={traceHref} />
            </MonitoringViewContext.Provider>
          </SectionPanel>
          <SectionPanel active={section === 'traces'}>
            <MonitoringViewContext.Provider value={{ range, auto: auto && section === 'traces', grafanaUrl }}>
              <Traces traceId={f.trace} onTrace={(id) => setF({ trace: id })} logsHref={logsHref} />
            </MonitoringViewContext.Provider>
          </SectionPanel>
          <SectionPanel active={section === 'settings'}>
            <MonitoringViewContext.Provider value={{ range, auto: auto && section === 'settings', grafanaUrl }}>
              <Settings
                history={{ status: f.hStatus, severity: f.hSeverity, page: Math.max(1, Number(f.page) || 1) }}
                onHistory={(p) =>
                  setF({
                    ...(p.status !== undefined ? { hStatus: p.status } : {}),
                    ...(p.severity !== undefined ? { hSeverity: p.severity } : {}),
                    ...(p.page !== undefined ? { page: String(p.page) } : {}),
                  })
                }
              />
            </MonitoringViewContext.Provider>
          </SectionPanel>
        </SectionedPage>
      </MonitoringViewContext.Provider>
    </Screen>
  );
}
