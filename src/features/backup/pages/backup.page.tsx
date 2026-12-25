import {
  Card,
  CountUp,
  Empty,
  ErrorState,
  Pagination,
  QueryState,
  LoadingRegion,
  Screen,
  SkForm,
  SkKpis,
  SkTableRows,
  enterRowRef,
} from '@/components/ui';
import { SectionedPage, SectionPanel } from '@/components/ui/Sectioned';
import { formatDate, formatDateTime, timeAgo } from '@/lib/format';
import { useSection } from '@/lib/useSection';
import { useUrlState } from '@/lib/useUrlState';
import { useBackupActivity, useBackupSettings, useBackupSummary, useRestores } from '../api';
import { BackupPolicy } from '../components/BackupPolicy';
import { RestoreBanner } from '../components/RestoreBanner';
import { RestorePoints } from '../components/RestorePoints';
import { TenantExports } from '../components/TenantExports';
import { t as tStatic, useT } from '../i18n';
import type { BackupSummary } from '../types';
import { SECTION_IDS } from '@/app/deepLinks';

const SECTIONS = SECTION_IDS.backup;

const duration = (min: number) =>
  min >= 60 ? tStatic('duration.hours', { count: Math.round(min / 60) }) : tStatic('duration.minutes', { count: min });

function Kpis({ s }: { s: BackupSummary | undefined }) {
  const t = useT();
  const items: [string, string, string, boolean][] | null = s
    ? [
        [
          t('kpi.lastBackup'),
          s.lastBackupAt ? timeAgo(s.lastBackupAt) : '—',
          s.lastBackupVerified ? t('kpi.verified') : t('kpi.verificationPending'),
          true,
        ],
        [
          t('kpi.protectedData'),
          t('kpi.protectedValue', { count: s.protectedGb }),
          t('kpi.protectedSub', { tenants: s.tenants, history: s.historyTb }),
          true,
        ],
        [
          t('kpi.rpoRto'),
          // RTO is measured from the last live restore or passed drill: null until there is one.
          t('kpi.rpoRtoValue', { rpo: duration(s.rpoMinutes), rto: s.rtoMinutes === null ? t('kpi.notMeasured') : duration(s.rtoMinutes) }),
          s.walWindowDays > 0 ? t('kpi.pitrWindow', { days: s.walWindowDays }) : t('kpi.snapshotsOnly'),
          true,
        ],
        [
          t('kpi.drills'),
          t('kpi.drillsValue', { passed: s.drillsPassed, total: s.drillsTotal }),
          s.lastDrillAt ? t('kpi.lastDrill', { date: formatDate(s.lastDrillAt) }) : t('kpi.noDrills'),
          s.drillsPassed === s.drillsTotal,
        ],
      ]
    : null;
  if (!items)
    return (
      <LoadingRegion>
        <SkKpis count={4} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))' }} />
      </LoadingRegion>
    );
  return (
    <div className="grid-kpi" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))' }}>
      {items.map(([label, value, sub, good]) => (
        <div key={label} className="card card--tight">
          <div className="kpi-label">{label}</div>
          <div className="kpi-value kpi-value--sm">
            <CountUp value={value} />
          </div>
          <div className={good ? 'fg-good' : 'fg-warn'} style={{ fontSize: 11, fontWeight: 700, marginTop: 2 }}>
            {sub}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The backup log, newest first, one page at a time (`?activityPage=`). */
function Activity() {
  const t = useT();
  const [state, setState] = useUrlState({ activityPage: '1' });
  const q = useBackupActivity(Math.max(1, Number(state.activityPage) || 1));
  return (
    <Card title={t('activity.title')}>
      <QueryState
        query={q}
        compact
        skeleton={<SkTableRows template="minmax(0,1fr)" rows={4} rowStyle={{ padding: '9px 0' }} cells={['two']} />}
      >
        {(page) =>
          page.data.length === 0 ? (
            <Empty>{t('activity.empty')}</Empty>
          ) : (
            <>
              <ol className="plain-list" aria-busy={q.isPlaceholderData} style={{ opacity: q.isPlaceholderData ? 0.6 : 1 }}>
                {page.data.map((a) => (
                  <li ref={enterRowRef} key={a.id} className="row" style={{ display: 'block', padding: '9px 0', fontSize: 12.5 }}>
                    <time className="faint" style={{ fontSize: 11 }} dateTime={a.createdAt} title={formatDateTime(a.createdAt)}>
                      {timeAgo(a.createdAt)}
                    </time>
                    <div style={{ marginTop: 2 }}>{a.text}</div>
                  </li>
                ))}
              </ol>
              <Pagination meta={page.meta} onPage={(p) => setState({ activityPage: String(p) })} noun={t('activity.noun')} />
            </>
          )
        }
      </QueryState>
    </Card>
  );
}

export default function BackupPage() {
  const t = useT();
  const summary = useBackupSummary();
  const settings = useBackupSettings();
  // The newest restores: one staged, approved or running is always among them (only one may be at a time).
  const restores = useRestores();
  const active = restores.data?.data.find((r) => ['staged', 'approved', 'running'].includes(r.status));
  const [section, setSection, sectionHref] = useSection(SECTIONS, 'points');

  return (
    <Screen max={1120} label={t('title')}>
      {summary.error ? <ErrorState error={summary.error} onRetry={() => void summary.refetch()} /> : <Kpis s={summary.data} />}

      {/* `#backup-restore`: the "staged a restore: a second staff member must approve it" notice lands here. */}
      {active && (
        <div id="backup-restore">
          <RestoreBanner restore={active} />
        </div>
      )}
      {restores.error && <ErrorState error={restores.error} onRetry={() => void restores.refetch()} />}

      <SectionedPage
        sections={SECTIONS.map((id) => ({ id, label: t(`sections.${id}`) }))}
        active={section}
        onChange={setSection}
        label={t('sections.nav')}
        href={sectionHref}
      >
        <SectionPanel active={section === 'points'}>
          <RestorePoints walDays={summary.data?.walWindowDays ?? 7} active={active} />
        </SectionPanel>
        <SectionPanel active={section === 'policy'}>
          {settings.error ? (
            <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
          ) : settings.data && summary.data ? (
            <BackupPolicy settings={settings.data} summary={summary.data} />
          ) : (
            <LoadingRegion>
              <SkForm groups={1} fields={4} />
            </LoadingRegion>
          )}
        </SectionPanel>
        <SectionPanel active={section === 'exports'}>
          <TenantExports />
        </SectionPanel>
        <SectionPanel active={section === 'activity'}>
          <Activity />
        </SectionPanel>
      </SectionedPage>
    </Screen>
  );
}
