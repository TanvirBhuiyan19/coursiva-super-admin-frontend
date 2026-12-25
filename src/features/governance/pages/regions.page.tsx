import { useEffect, useState } from 'react';
import {
  Badge,
  Bar,
  ChipGroup,
  CountUp,
  Dot,
  Empty,
  ErrorState,
  KpiRow,
  Pagination,
  Screen,
  Select,
  Skeleton,
  SkKpis,
  SkTableRows,
  LoadingRegion,
  TRow,
} from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import type { Region } from '@/lib/domain';
import { num, toneDot } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { useDebounced } from '@/lib/useDebounced';
import { useUrlState } from '@/lib/useUrlState';
import { toast } from '@/store/ui';
import { useMoveTenantRegion, useRegions, useRegionTenants } from '../api';
import { REGION_TONE } from '../components/format';
import { useT } from '../i18n';
import type { RegionInfo, TenantResidency } from '../types';

const COLS = 'minmax(0,2fr) minmax(0,0.8fr) minmax(0,0.9fr) minmax(0,1.6fr)';

function ResidencyRow({ tenant: tn, regions }: { tenant: TenantResidency; regions: RegionInfo[] }) {
  const t = useT();
  const tc = useCommonT();
  const can = useCan();
  const move = useMoveTenantRegion(tn.tenantId);
  // The select shows the requested target; the dot shows where the data actually is.
  const value = move.pendingRegion ?? tn.requestedRegion ?? tn.region;
  const label = (region: Region) => regions.find((r) => r.region === region)?.label ?? region;
  return (
    <TRow cols={COLS} min={640} style={{ padding: '10px 0', fontSize: 12.5 }}>
      <div role="cell" className="hstack min0">
        <Dot color={toneDot(REGION_TONE[tn.region])} size={8} />
        <span className="ellipsis t-strong">{tn.name}</span>
      </div>
      <div role="cell" className="muted">
        {tc(`enums.plan.${tn.plan}`)}
      </div>
      <div role="cell">{num(tn.students)}</div>
      <div role="cell" className="hstack wrap" style={{ gap: 8 }}>
        <Select<Region>
          value={value}
          options={regions.map((r) => [r.region, r.label] as const)}
          label={t('regions.regionFor', { tenant: tn.name })}
          disabled={!can('tenants.manage') || move.isPending}
          style={{ width: 'auto', padding: '6px 8px', fontSize: 12 }}
          onChange={(region) => {
            if (region === tn.region) return;
            move.move(region, () =>
              toast(t('regions.migrateToast', { tenant: tn.name, region: label(region), current: label(tn.region) })),
            );
          }}
        />
        {tn.migrating && !move.isPending && (
          <Badge tone="warn" xs title={t('regions.pendingTitle', { current: label(tn.region) })}>
            {t('regions.migrating')}
          </Badge>
        )}
      </div>
    </TRow>
  );
}

type RegionFilter = Region | 'all';

/** Every live school's data region, 25 a page (search by name, filter by region); page and filters in the URL. */
function ResidencyTable({ regions }: { regions: RegionInfo[] }) {
  const t = useT();
  const tc = useCommonT();
  const [f, setF] = useUrlState({ regionQ: '', region: 'all', regionPage: '' });
  const [search, setSearch] = useState(f.regionQ);
  const debounced = useDebounced(search, 300);
  useEffect(() => {
    if (debounced !== f.regionQ) setF({ regionQ: debounced, regionPage: '' });
  }, [debounced, f.regionQ, setF]);
  const region = f.region === 'all' ? undefined : (f.region as Region);
  const q = useRegionTenants({ page: Number(f.regionPage) || 1, search: f.regionQ || undefined, region });
  return (
    <div className="card table-scroll" style={{ padding: '6px 18px 4px' }}>
      {/* One toolbar: the region filter on the start side, search on the end side. */}
      <div className="toolbar" style={{ padding: '10px 0' }}>
        <ChipGroup<RegionFilter>
          value={f.region as RegionFilter}
          options={[['all', t('regions.allRegions')] as const, ...regions.map((r) => [r.region, r.label] as const)]}
          label={t('regions.filterLabel')}
          caption={tc('filters.region')}
          onChange={(v) => setF({ region: v, regionPage: '' })}
        />
        <input
          className="input"
          type="search"
          style={{ width: 240, maxWidth: '100%' }}
          placeholder={t('regions.searchPlaceholder')}
          aria-label={t('regions.searchLabel')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />
      ) : (
        <>
          {q.isPending && (
            <SkTableRows
              template={COLS}
              min={640}
              head
              rows={8}
              rowStyle={{ padding: '10px 0' }}
              cells={['60%', 60, 50, { w: 140, h: 30, r: 7 }]}
            />
          )}
          <div role="table" aria-label={t('regions.table')} aria-busy={q.isFetching} hidden={q.isPending}>
            <TRow cols={COLS} min={640} head style={{ fontSize: 10.5, fontWeight: 700 }}>
              <div role="columnheader">{t('regions.tenant')}</div>
              <div role="columnheader">{t('regions.plan')}</div>
              <div role="columnheader">{t('regions.learnersCol')}</div>
              <div role="columnheader">{t('regions.dataRegion')}</div>
            </TRow>
            {q.isPending ? null : q.data.data.length === 0 ? (
              <Empty>{f.regionQ || region ? t('regions.noMatch') : t('regions.empty')}</Empty>
            ) : (
              <div style={{ opacity: q.isPlaceholderData ? 0.6 : 1 }}>
                {q.data.data.map((tn) => (
                  <ResidencyRow key={tn.tenantId} tenant={tn} regions={regions} />
                ))}
              </div>
            )}
          </div>
        </>
      )}
      {q.data && q.data.meta.lastPage > 1 && (
        <Pagination meta={q.data.meta} onPage={(p) => setF({ regionPage: String(p) })} noun={t('regions.noun')} />
      )}
    </div>
  );
}

const REGION_GRID = { gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 12 };

export default function RegionsPage() {
  const t = useT();
  const q = useRegions();
  const d = q.data;

  if (q.error)
    return (
      <Screen max={1250} label={t('regions.title')}>
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      </Screen>
    );

  const total = d?.tenantsTotal ?? 0;
  const eu = d?.regions.find((r) => r.region === 'EU')?.tenants ?? 0;

  return (
    <Screen max={1250} label={t('regions.title')}>
      {d ? (
        <KpiRow
          items={[
            {
              label: t('regions.kpi.live'),
              value: String(d.regions.length),
              sub: d.regions.map((r) => r.label.split(' · ')[1]).join(' · '),
            },
            { label: t('regions.kpi.eu'), value: String(eu), sub: t('regions.kpi.euSub') },
            { label: t('regions.kpi.pending'), value: String(d.pendingMigrations), sub: t('regions.kpi.pendingSub') },
            { label: t('regions.kpi.subProcessors'), value: String(d.subProcessors), sub: t('regions.kpi.listedInDpa') },
          ]}
        />
      ) : (
        <LoadingRegion>
          <SkKpis count={4} />
        </LoadingRegion>
      )}

      {d ? (
        <ul className="grid-kpi plain-list" style={REGION_GRID}>
          {d.regions.map((r) => (
            <li key={r.region} className="card" style={{ padding: '16px 18px' }}>
              <div className="hstack">
                <Dot color={toneDot(REGION_TONE[r.region])} size={10} />
                <h2 style={{ fontWeight: 700, fontSize: 13.5, flex: 1, margin: 0 }}>{r.label}</h2>
              </div>
              <div className="display" style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>
                <CountUp value={t('regions.tenants', { count: r.tenants })} />
              </div>
              <Bar
                tone={REGION_TONE[r.region]}
                value={Math.round((r.tenants / Math.max(1, total)) * 100)}
                style={{ marginTop: 8 }}
                label={t('regions.barLabel', { region: r.label, tenants: t('regions.tenants', { count: r.tenants }), total })}
              />
              <div className="t-xs faint" style={{ marginTop: 8 }}>
                {t('regions.learners', { framework: r.framework, count: r.learners })}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <LoadingRegion>
          <div className="grid-kpi" style={REGION_GRID}>
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="card" style={{ padding: '16px 18px' }}>
                <Skeleton h={18} w="50%" />
                <Skeleton h={23} w="35%" style={{ marginTop: 6 }} />
                <Skeleton h={6} r={3} style={{ marginTop: 8 }} />
                <Skeleton h={13} w="70%" style={{ marginTop: 8 }} />
              </div>
            ))}
          </div>
        </LoadingRegion>
      )}

      {d && <ResidencyTable regions={d.regions} />}

      <div className="card note" style={{ padding: '16px 18px', fontSize: 12.5, lineHeight: 1.6 }}>
        {t('regions.note')}
      </div>
    </Screen>
  );
}
