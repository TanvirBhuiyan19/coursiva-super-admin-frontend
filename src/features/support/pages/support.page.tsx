import { useEffect, useState } from 'react';
import { ChipGroup, ErrorState, KpiRow, LoadingRegion, Screen, SkKpis, SkText, Skeleton } from '@/components/ui';
import { num, shortDuration, timeAgo } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { useDebounced } from '@/lib/useDebounced';
import { useUrlState } from '@/lib/useUrlState';
import { useSupportSummary, useTicket, useTickets } from '../api';
import { Conversation } from '../components/Conversation';
import { TenantPanel } from '../components/TenantPanel';
import { TicketList } from '../components/TicketList';
import { useT } from '../i18n';
import { TICKET_VIEWS, type TicketListParams, type TicketView } from '../types';

const DEFAULTS = { view: 'open', q: '', ticket: '', page: '1', tenant: '' };

function DetailSkeleton() {
  return (
    <>
      <div className="card" style={{ flex: '2.2 1 440px', minWidth: 0, minHeight: 560 }}>
        <LoadingRegion>
          <Skeleton h={18} w="55%" />
          <Skeleton h={12} w="35%" style={{ marginTop: 8 }} />
          <div className="stack" style={{ gap: 18, marginTop: 24 }}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="stack" style={{ gap: 8, alignItems: i % 2 ? 'flex-end' : 'flex-start' }}>
                <Skeleton h={12} w={90} />
                <Skeleton h={64} w="70%" r={10} />
              </div>
            ))}
          </div>
        </LoadingRegion>
      </div>
      <div className="card" style={{ flex: '1 1 260px', minWidth: 0 }}>
        <LoadingRegion>
          <Skeleton h={16} w="45%" style={{ marginBottom: 14 }} />
          <SkText lines={5} />
        </LoadingRegion>
      </div>
    </>
  );
}

export default function SupportPage() {
  const t = useT();
  const tc = useCommonT();
  const [f, setF] = useUrlState(DEFAULTS);
  const [search, setSearch] = useState(f.q);
  const debounced = useDebounced(search, 300);
  useEffect(() => {
    if (debounced !== f.q) setF({ q: debounced });
  }, [debounced, f.q, setF]);

  const view = (TICKET_VIEWS as readonly string[]).includes(f.view) ? (f.view as TicketView) : 'open';
  const params: TicketListParams = {
    page: Number(f.page) || 1,
    perPage: 25,
    view,
    ...(f.q ? { search: f.q } : {}),
    ...(f.tenant ? { tenant: f.tenant } : {}),
  };
  const list = useTickets(params);
  const summary = useSupportSummary();
  // Deep links (`?ticket=`) win; otherwise the first ticket in the current view is shown.
  const selectedId = f.ticket || list.data?.data[0]?.id;
  const detail = useTicket(selectedId);

  const s = summary.data;
  const kpis = s
    ? [
        { label: t('kpis.open'), value: num(s.open), sub: t('kpis.unanswered', { count: s.unanswered }) },
        {
          label: t('kpis.breaching'),
          value: num(s.breaching),
          sub: s.oldestBreachAt ? t('kpis.oldestBreach', { time: timeAgo(s.oldestBreachAt) }) : t('kpis.allWithinTarget'),
        },
        {
          label: t('kpis.firstResponse'),
          value: s.medianFirstReplyMinutes != null ? shortDuration(s.medianFirstReplyMinutes) : '—',
          sub: t('kpis.firstResponseSub'),
        },
        {
          label: t('kpis.csat'),
          value: s.csat ? t('kpis.csatScore', { score: s.csat.score }) : '—',
          sub: s.csat ? t('kpis.csatResponses', { count: s.csat.responses }) : t('kpis.noResponses'),
        },
      ]
    : null;

  return (
    <Screen max={1400} gap={14} label={t('title')}>
      {summary.error ? (
        <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
      ) : kpis ? (
        <KpiRow items={kpis} />
      ) : (
        <LoadingRegion>
          <SkKpis count={4} />
        </LoadingRegion>
      )}

      {/* One toolbar: the queue view (and a school filter) on the start side; search on the end side. */}
      <div className="toolbar">
        <div className="toolbar-group">
          <ChipGroup<TicketView>
            label={t('views.label')}
            caption={tc('filters.view')}
            options={TICKET_VIEWS.map((v) => {
              const label = t(`views.${v}`);
              return [v, s ? t('views.withCount', { view: label, count: s.views.find((x) => x.view === v)?.count ?? 0 }) : label] as const;
            })}
            value={view}
            onChange={(v) => setF({ view: v, ticket: '' })}
          />
          {f.tenant && (
            <span className="hstack wrap" style={{ gap: 8 }}>
              <span className="t-sm muted">
                {list.data?.data[0] ? t('list.tenantFilter', { tenant: list.data.data[0].tenant.name }) : t('list.tenantFilterSchool')}
              </span>
              <button type="button" className="btn btn--sm" onClick={() => setF({ tenant: '', ticket: '' })}>
                {t('list.allSchools')}
              </button>
            </span>
          )}
        </div>
        <input
          className="input"
          type="search"
          style={{ width: 260, maxWidth: '100%', fontSize: 12.5, padding: '8px 11px' }}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('search.placeholder')}
          aria-label={t('search.label')}
        />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start' }}>
        <TicketList
          query={list}
          selectedId={selectedId}
          onSelect={(ticket) => setF({ ticket, page: f.page })}
          onPage={(page) => setF({ page: String(page), ticket: '' })}
          onClear={() => {
            setSearch('');
            setF({ view: 'open', q: '', ticket: '', tenant: '' });
          }}
        />
        {detail.error ? (
          <div style={{ flex: '3.2 1 440px', minWidth: 0 }}>
            <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
          </div>
        ) : detail.data ? (
          <>
            <Conversation key={detail.data.id} ticket={detail.data} />
            <TenantPanel ticket={detail.data} />
          </>
        ) : selectedId || list.isPending ? (
          <DetailSkeleton />
        ) : (
          <div className="card empty" style={{ flex: '3.2 1 440px', minWidth: 0 }}>
            {t('selectTicket')}
          </div>
        )}
      </div>
    </Screen>
  );
}
