import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Bar,
  Card,
  ChipGroup,
  Empty,
  ErrorState,
  KpiRow,
  Pagination,
  QueryState,
  Screen,
  Select,
  Skeleton,
  SkKpis,
  SkTableRows,
  SkText,
  LoadingRegion,
} from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { formatDateTime, sevTone, timeAgo } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { useDebounced } from '@/lib/useDebounced';
import { useUrlState } from '@/lib/useUrlState';
import { useModerationSummary, useReports, useStrikes } from '../api';
import { monthList, strikeTone } from '../components/format';
import { ReportDrawer } from '../components/ReportDrawer';
import { DECISION_TONE, dueLabel } from '../components/reportFormat';
import { useT } from '../i18n';
import { REPORT_CATEGORIES, SEVERITIES, type ModerationReport, type ReportCategory, type ReportStatus, type Severity } from '../types';

/**
 * One report in the queue: what, where, how urgent and who is on it. Deciding happens in the review drawer (`onReview`),
 * next to the item, the reporters and the reason the school will read.
 */
function ReportCard({ r, onReview }: { r: ModerationReport; onReview: (id: string) => void }) {
  const t = useT();
  const can = useCan();
  const [status, tone] = r.decision
    ? [t(`moderation.decision.${r.decision}`), DECISION_TONE[r.decision]]
    : [t('moderation.priority', { severity: t(`enums.severity.${r.severity}`) }), sevTone(r.severity)];
  const due = dueLabel(r);

  return (
    <li className="card" style={{ padding: '16px 18px' }} aria-label={t('moderation.cardLabel', { kind: r.kind, tenant: r.tenantName })}>
      <div className="hstack wrap" style={{ alignItems: 'baseline', gap: 10 }}>
        <h2 style={{ fontWeight: 700, fontSize: 13.5, margin: 0 }}>{r.kind}</h2>
        <Badge tone={tone} style={{ fontSize: 11 }}>
          {status}
        </Badge>
        {r.decision && r.severity === 'High' && (
          <Badge tone="bad" xs>
            {t('enums.severity.High')}
          </Badge>
        )}
        {due && (
          <Badge tone={due.tone} xs>
            {due.text}
          </Badge>
        )}
        <div className="spacer" />
        <time className="t-xs faint" dateTime={r.receivedAt} title={formatDateTime(r.receivedAt)}>
          {timeAgo(r.receivedAt)}
        </time>
      </div>
      <div className="t-sm muted" style={{ marginTop: 5, overflowWrap: 'anywhere' }}>
        <b style={{ color: 'var(--tx)' }}>{r.tenantName}</b> · {r.contentPath ?? r.location}
      </div>
      <p style={{ fontSize: 13, lineHeight: 1.55, margin: '8px 0 0', overflowWrap: 'anywhere' }}>{r.detail}</p>
      {(r.category || r.enforcement || !r.countsAsStrike) && (
        <div className="hstack wrap" style={{ gap: 6, marginTop: 8 }}>
          {r.category && (
            <Badge tone="flat" xs>
              {t(`moderation.category.${r.category}`)}
            </Badge>
          )}
          {r.category && (
            <Badge tone="flat" xs>
              {r.contentType ? t(`moderation.content.${r.contentType}`) : t('moderation.content.none')}
            </Badge>
          )}
          {r.enforcement && (
            <Badge tone={r.enforcement === 'hidden' ? 'warn' : 'flat'} xs>
              {t(`moderation.enforcement.${r.enforcement}`)}
            </Badge>
          )}
          {!r.countsAsStrike && (
            <Badge tone="flat" xs>
              {t('moderation.noStrike')}
            </Badge>
          )}
        </div>
      )}
      <div className="t-xs faint" style={{ marginTop: 6, overflowWrap: 'anywhere' }}>
        <span className="mono">{t('moderation.reference', { id: r.id })}</span>
        {` · ${t('moderation.source', { source: r.source })}`}
        {r.category &&
          ` · ${r.reporter ? t('moderation.reporter', { who: r.reporter.name ? `${r.reporter.name} <${r.reporter.email}>` : r.reporter.email }) : t('moderation.anonymous')}`}
        {(r.reporterCount ?? 0) > 1 && ` · ${t('moderation.reporterCount', { count: r.reporterCount ?? 0 })}`}
        {` · ${r.assignee ? t('moderation.assignedTo', { name: r.assignee.name }) : t('moderation.unassigned')}`}
        {r.decidedAt &&
          r.decidedBy &&
          t(r.decision === 'limited' ? 'moderation.limitedBy' : 'moderation.decidedBy', { name: r.decidedBy, when: timeAgo(r.decidedAt) })}
      </div>
      <div className="hstack wrap" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="btn btn--sm btn--primary"
          onClick={() => onReview(r.id)}
          aria-label={t('moderation.reviewLabel', { kind: r.kind, tenant: r.tenantName })}
        >
          {t('moderation.review')}
        </button>
        {can('tenants.view') && (
          <Link className="btn btn--sm" to={`/tenants/${r.tenantId}`}>
            {t('moderation.openTenant')}
          </Link>
        )}
      </div>
    </li>
  );
}

function StrikeRecord({ limit }: { limit: number }) {
  const t = useT();
  const [f, setF] = useUrlState({ strikesPage: '' });
  const q = useStrikes(Number(f.strikesPage) || 1);
  return (
    <Card title={t('moderation.strikes.title')} style={{ padding: '18px 20px' }}>
      <p className="t-sm muted" style={{ margin: '0 0 4px' }}>
        {t('moderation.strikes.intro', { limit })}
      </p>
      <QueryState
        query={q}
        skeleton={<SkTableRows template="minmax(0,1fr)" rows={3} rowStyle={{ padding: '11px 0' }} cells={['two']} />}
        compact
      >
        {(page) =>
          page.data.length ? (
            <>
              <ul className="plain-list" aria-busy={q.isPlaceholderData} style={{ opacity: q.isPlaceholderData ? 0.6 : 1 }}>
                {page.data.map((s) => {
                  const tone = strikeTone(s.strikes, limit);
                  const kinds = [...new Set(s.history.map((h) => h.kind))];
                  return (
                    <li key={s.tenantId} style={{ padding: '11px 0', borderBottom: '1px solid var(--bd2)' }}>
                      <div className="hstack t-sm">
                        <span className="ellipsis t-strong" style={{ flex: 1 }}>
                          {s.tenantName}
                        </span>
                        <Badge tone={tone} style={{ fontSize: 11, padding: '3px 8px' }}>
                          {t('moderation.strikes.count', { strikes: s.strikes, limit })}
                        </Badge>
                      </div>
                      <Bar
                        size="thin"
                        tone={tone}
                        value={Math.round((Math.min(s.strikes, limit) / limit) * 100)}
                        style={{ marginTop: 6 }}
                        label={t('moderation.strikes.barLabel', { tenant: s.tenantName, strikes: s.strikes, limit })}
                      />
                      <div className="faint" style={{ fontSize: 11, marginTop: 5 }}>
                        {kinds
                          .map((k) =>
                            t('moderation.strikes.history', {
                              kind: k,
                              months: monthList(s.history.filter((h) => h.kind === k).map((h) => h.decidedAt)),
                            }),
                          )
                          .join(' · ')}
                      </div>
                      {s.publishingSuspended && (
                        <div className="t-xs fg-bad" style={{ marginTop: 4, fontWeight: 700 }}>
                          {t('moderation.strikes.suspended')}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {page.meta.lastPage > 1 && (
                <Pagination meta={page.meta} onPage={(p) => setF({ strikesPage: String(p) })} noun={t('moderation.strikes.noun')} />
              )}
            </>
          ) : (
            <Empty>{t('moderation.strikes.empty')}</Empty>
          )
        }
      </QueryState>
    </Card>
  );
}

export default function ModerationPage() {
  const t = useT();
  const tc = useCommonT();
  const [f, setF] = useUrlState({ severity: 'All', status: 'open', page: '1', q: '', category: '', assigned: '', report: '' });
  const status: ReportStatus = f.status === 'decided' ? 'decided' : 'open';
  const severity = (SEVERITIES as readonly string[]).includes(f.severity) ? (f.severity as Severity) : undefined;
  const category = (REPORT_CATEGORIES as readonly string[]).includes(f.category) ? (f.category as ReportCategory) : undefined;
  const assigned = f.assigned === 'me' || f.assigned === 'none' ? f.assigned : undefined;
  const [search, setSearch] = useState(f.q);
  const debounced = useDebounced(search.trim(), 300);
  useEffect(() => {
    if (debounced !== f.q) setF({ q: debounced, page: '1' });
  }, [debounced, f.q, setF]);
  const summary = useModerationSummary();
  const page = Math.max(1, Number(f.page) || 1);
  const list = useReports({
    status,
    page,
    ...(severity ? { severity } : {}),
    ...(f.q ? { q: f.q } : {}),
    ...(category ? { category } : {}),
    ...(assigned ? { assigned } : {}),
  });
  const filtered = !!(f.q || category || assigned);
  const s = summary.data;
  const counts = list.data?.meta.severityCounts ?? [];
  const total = counts.reduce((n, c) => n + c.count, 0);
  const countOf = (sev: Severity) => counts.find((c) => c.severity === sev)?.count ?? 0;

  return (
    <Screen max={1250} label={t('moderation.title')}>
      {summary.error ? (
        <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
      ) : s ? (
        <KpiRow
          items={[
            {
              label: t('moderation.kpi.openReports'),
              value: String(s.openReports),
              sub: t('moderation.kpi.highPriority', { count: s.openHigh }),
            },
            { label: t('moderation.kpi.dmca'), value: String(s.dmcaNotices90d), sub: t('moderation.kpi.legalNotices') },
            {
              label: t('moderation.kpi.medianTime'),
              value: s.medianHoursToAction == null ? '—' : t('moderation.kpi.hours', { hours: s.medianHoursToAction }),
              sub: t('moderation.kpi.target'),
            },
            {
              label: t('moderation.kpi.onStrikes'),
              value: String(s.tenantsOnStrikes),
              sub: t('moderation.kpi.strikeLimit', { limit: s.strikeLimit }),
            },
          ]}
        />
      ) : (
        <LoadingRegion>
          <SkKpis count={4} />
        </LoadingRegion>
      )}

      <div className="toolbar">
        <div className="toolbar-group">
          <ChipGroup
            label={t('moderation.filters.status')}
            caption={tc('filters.status')}
            options={[
              ['open', t('moderation.filters.open')],
              ['decided', t('moderation.filters.decided')],
            ]}
            value={status}
            onChange={(v) => setF({ status: v, page: '1' })}
          />
          <ChipGroup
            label={t('moderation.filters.severity')}
            caption={tc('filters.severity')}
            options={[
              ['All', t('moderation.filters.all', { count: total })],
              ...SEVERITIES.map(
                (sev) => [sev, t('moderation.filters.option', { severity: t(`enums.severity.${sev}`), count: countOf(sev) })] as const,
              ),
            ]}
            value={severity ?? 'All'}
            onChange={(v) => setF({ severity: v, page: '1' })}
          />
          <ChipGroup
            label={t('moderation.assignedFilter')}
            caption={t('moderation.assignedFilter')}
            options={[
              ['', t('moderation.assignedAll')],
              ['me', t('moderation.assignedMe')],
              ['none', t('moderation.assignedNone')],
            ]}
            value={assigned ?? ''}
            onChange={(v) => setF({ assigned: v, page: '1' })}
          />
        </div>
        <div className="hstack wrap" style={{ gap: 8, width: '100%' }}>
          <input
            className="input"
            type="search"
            style={{ flex: '1 1 260px', maxWidth: 420, minWidth: 0 }}
            placeholder={t('moderation.searchPlaceholder')}
            aria-label={t('moderation.search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select
            label={t('moderation.categoryFilter')}
            style={{ width: 200, flex: '0 0 auto' }}
            value={category ?? ''}
            onChange={(v) => setF({ category: v, page: '1' })}
            options={[
              ['', t('moderation.allCategories')],
              ...REPORT_CATEGORIES.map((c) => [c, t(`moderation.category.${c}`)] as [string, string]),
            ]}
          />
        </div>
      </div>

      <div
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 16, alignItems: 'start' }}
      >
        <section id="moderation-reports" className="min0" aria-label={t('moderation.queue')} aria-busy={list.isFetching}>
          {list.error ? (
            <ErrorState error={list.error} onRetry={() => void list.refetch()} />
          ) : list.isPending ? (
            <LoadingRegion>
              <div className="stack" style={{ gap: 12 }}>
                {Array.from({ length: 3 }, (_, i) => (
                  <div key={i} className="card">
                    <Skeleton h={16} w="45%" />
                    <div style={{ marginTop: 12 }}>
                      <SkText lines={2} />
                    </div>
                  </div>
                ))}
              </div>
            </LoadingRegion>
          ) : list.data.data.length === 0 ? (
            <div className="card">
              {filtered ? (
                <Empty
                  action={
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => {
                        setSearch('');
                        setF({ q: '', category: '', assigned: '', page: '1' });
                      }}
                    >
                      {t('moderation.clearFilters')}
                    </button>
                  }
                >
                  {t('moderation.emptyFiltered')}
                </Empty>
              ) : (
                <Empty>{status === 'open' ? t('moderation.emptyOpen') : t('moderation.emptyDecided')}</Empty>
              )}
            </div>
          ) : (
            <>
              <ul className="stack plain-list" style={{ gap: 12 }}>
                {list.data.data.map((r) => (
                  <ReportCard key={r.id} r={r} onReview={(id) => setF({ report: id })} />
                ))}
              </ul>
              {list.data.meta.lastPage > 1 && (
                <div className="card card--tight" style={{ marginTop: 12 }}>
                  <Pagination meta={list.data.meta} noun={t('moderation.noun')} onPage={(p) => setF({ page: String(p) })} />
                </div>
              )}
            </>
          )}
        </section>

        <div className="stack" style={{ gap: 16 }}>
          <StrikeRecord limit={s?.strikeLimit ?? 3} />
          <div className="card note" style={{ padding: '16px 18px', fontSize: 12.5, lineHeight: 1.6 }}>
            {t('moderation.note')}
          </div>
        </div>
      </div>
      {f.report && <ReportDrawer id={f.report} onOpen={(id) => setF({ report: id })} onClose={() => setF({ report: '' })} />}
    </Screen>
  );
}
