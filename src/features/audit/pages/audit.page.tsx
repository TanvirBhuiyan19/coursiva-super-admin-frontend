import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, ChipGroup, Empty, ErrorState, Pagination, Screen, SkTableRows, enterRowRef } from '@/components/ui';
import { api } from '@/lib/api/client';
import { AUDIT_CATEGORIES, type AuditCategory, type Tone } from '@/lib/domain';
import { formatDateTime, timeAgo } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { useDebounced } from '@/lib/useDebounced';
import { useUrlState } from '@/lib/useUrlState';
import { toast } from '@/store/ui';
import { useAuditLog } from '../api';
import { useT } from '../i18n';
import type { AuditParams } from '../types';

const CATEGORY_TONE: Record<AuditCategory, Tone> = {
  Auth: 'info',
  Billing: 'warn',
  Tenants: 'good',
  Flags: 'flat',
  Security: 'bad',
  Website: 'accent',
  Assistant: 'info',
};

export default function AuditPage() {
  const t = useT();
  const tc = useCommonT();
  const [f, setF] = useUrlState({ q: '', category: 'All', page: '1' });
  const [search, setSearch] = useState(f.q);
  const debounced = useDebounced(search, 300);
  useEffect(() => {
    if (debounced !== f.q) setF({ q: debounced });
  }, [debounced, f.q, setF]);

  const params: AuditParams = {
    page: Number(f.page) || 1,
    perPage: 25,
    ...(f.q ? { search: f.q } : {}),
    ...(f.category !== 'All' ? { category: f.category as AuditCategory } : {}),
  };
  const log = useAuditLog(params);
  const [exporting, setExporting] = useState(false);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { page: _p, perPage: _pp, ...filters } = params;
      await api.download('/audit/export', { ...filters }, 'audit-log.csv');
      toast(t('exported', { count: log.data?.meta.total ?? 0 }));
    } catch {
      toast(t('exportFailed'), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen max={1050} label={t('title')}>
      {/* One toolbar: the category filter on the start side; search and export on the end side. */}
      <div className="toolbar">
        <ChipGroup
          label={t('filterLabel')}
          caption={tc('filters.category')}
          options={[['All', t('all')] as const, ...AUDIT_CATEGORIES.map((c) => [c, tc(`enums.auditCategory.${c}`)] as const)]}
          value={f.category}
          onChange={(category) => setF({ category })}
        />
        <div className="toolbar-group">
          <input
            className="input"
            type="search"
            style={{ width: 260, maxWidth: '100%' }}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchLabel')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button type="button" className="btn" disabled={exporting} onClick={() => void exportCsv()}>
            {exporting ? t('exporting') : tc('actions.exportCsv')}
          </button>
        </div>
      </div>

      {log.error ? (
        <ErrorState error={log.error} onRetry={() => void log.refetch()} />
      ) : (
        <section className="card" aria-label={t('entries')} aria-busy={log.isFetching}>
          {log.isPending ? (
            <SkTableRows template="72px minmax(0,1fr) 110px" rows={10} rowStyle={{ gap: 12, padding: '11px 0' }} cells={[56, '75%', 80]} />
          ) : log.data.data.length === 0 ? (
            <Empty>{t('empty')}</Empty>
          ) : (
            <ol className="stack plain-list">
              {log.data.data.map((a) => (
                <li ref={enterRowRef} key={a.id} className="row wrap" style={{ gap: 12 }}>
                  <time
                    dateTime={a.createdAt}
                    title={formatDateTime(a.createdAt)}
                    className="t-xs faint nowrap"
                    style={{ width: 72, flexShrink: 0 }}
                  >
                    {timeAgo(a.createdAt)}
                  </time>
                  <span style={{ fontWeight: 600, width: 120, flexShrink: 0 }} className="ellipsis">
                    {a.actorName}
                  </span>
                  <span style={{ flex: 1, minWidth: 200 }}>
                    {a.action}
                    {a.tenantId && (
                      <>
                        {' '}
                        <Link className="link" style={{ fontSize: 11.5 }} to={`/tenants/${a.tenantId}`}>
                          {t('viewTenant')}
                        </Link>
                      </>
                    )}
                  </span>
                  {a.ip && <span className="mono t-xs faint">{a.ip}</span>}
                  <Badge tone={CATEGORY_TONE[a.category]}>{tc(`enums.auditCategory.${a.category}`)}</Badge>
                </li>
              ))}
            </ol>
          )}
          {log.data && <Pagination meta={log.data.meta} noun={t('noun')} onPage={(p) => setF({ page: String(p) })} />}
        </section>
      )}
    </Screen>
  );
}
