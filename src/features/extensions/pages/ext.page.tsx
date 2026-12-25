import { useState } from 'react';
import {
  Badge,
  Bar,
  Card,
  Empty,
  ErrorState,
  KpiRow,
  LoadingRegion,
  QueryState,
  Screen,
  Select,
  SkForm,
  SkKpis,
  Skeleton,
  ToggleRow,
  enterRowRef,
  SkTableRows,
} from '@/components/ui';
import { SectionedPage, SectionPanel } from '@/components/ui/Sectioned';
import { useCan } from '@/features/auth/useCan';
import { useT as useCommonT } from '@/lib/i18n/common';
import { api } from '@/lib/api/client';
import { money } from '@/lib/format';
import { useSection } from '@/lib/useSection';
import { toast } from '@/store/ui';
import { useExtensionSettings, useExtensionSummary, useExtensions, useUpdateExtensionSettings } from '../api';
import { CommitNumberInput } from '@/components/ui';
import { COLS, MIN, ExtensionCatalogueTable } from '../components/ExtensionCatalogue';
import { t, useT } from '../i18n';
import { EXTENSION_TRIAL_DAYS, type ExtensionSettings, type ExtensionTrialDays } from '../types';
import { SECTION_IDS } from '@/app/deepLinks';

const SECTIONS = SECTION_IDS.ext;

const trialText = (d: number) => (d ? t('bundle.trialDays', { days: d }) : t('bundle.noTrial'));
const trialOptions = () => EXTENSION_TRIAL_DAYS.map((d) => [String(d), trialText(d)] as const);

function Kpis() {
  const t = useT();
  const q = useExtensionSummary();
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data)
    return (
      <LoadingRegion>
        <SkKpis count={4} />
      </LoadingRegion>
    );
  const s = q.data;
  return (
    <KpiRow
      items={[
        { label: t('kpis.mrr'), value: money(s.mrr), sub: t('kpis.mrrSub', { paying: s.payingInstalls, free: s.freeInstalls }) },
        {
          label: t('kpis.attachRate'),
          value: t('kpis.percent', { pct: s.attachPct }),
          sub: t('kpis.attachRateSub', { withAny: s.tenantsWithAny, tenants: s.tenants }),
        },
        {
          label: t('kpis.avgPerTenant'),
          value: t('kpis.perMonth', { amount: money(s.avgPerTenant) }),
          sub: t('kpis.avgPerTenantSub', { count: s.extensions, total: s.catalogueExtensions }),
        },
        { label: t('kpis.trialToPaid'), value: t('kpis.percent', { pct: s.trialConversionPct }), sub: t('kpis.trialToPaidSub') },
      ]}
    />
  );
}

function BundleCard({ s }: { s: ExtensionSettings }) {
  const t = useT();
  const can = useCan();
  const update = useUpdateExtensionSettings();
  const manage = can('billing.manage');
  return (
    <Card title={t('bundle.title')} style={{ padding: '18px 20px' }}>
      <div className="muted t-sm">{t('bundle.intro')}</div>
      <div className="hstack wrap" style={{ gap: 12, marginTop: 14 }}>
        {manage ? (
          <CommitNumberInput
            key={s.bundlePrice}
            prefix={t('catalogue.currencyPrefix')}
            suffix={t('bundle.perMonthSuffix')}
            value={s.bundlePrice}
            min={1}
            max={9999}
            label={t('bundle.priceLabel')}
            rangeMessage={t('bundle.priceRange')}
            style={{ width: 78, fontSize: 15, fontWeight: 700 }}
            onCommit={(bundlePrice) =>
              update.mutate(
                { bundlePrice },
                {
                  onSuccess: (n) => toast(t('bundle.priceToast', { price: money(n.bundlePrice) })),
                },
              )
            }
          />
        ) : (
          <span className="display" style={{ fontSize: 17, fontWeight: 800 }}>
            {t('bundle.perMonth', { amount: money(s.bundlePrice) })}
          </span>
        )}
      </div>
      <BundleByPlan s={s} />
      <div className="hstack wrap" style={{ gap: 10, marginTop: 14 }}>
        <label className="t-sm" style={{ fontWeight: 600 }} htmlFor="ext-trial">
          {t('bundle.trialLabel')}
        </label>
        <Select
          id="ext-trial"
          style={{ width: 'auto', padding: '7px 10px', fontSize: 12.5 }}
          value={String(s.trialDays)}
          options={trialOptions()}
          disabled={!manage || update.isPending}
          onChange={(v) => {
            const trialDays = Number(v) as ExtensionTrialDays;
            update.mutate(
              { trialDays },
              {
                onSuccess: () => toast(trialDays ? t('bundle.trialToast', { days: trialDays }) : t('bundle.trialOffToast')),
              },
            );
          }}
        />
      </div>
      <p className="note" style={{ marginTop: 12 }}>
        {t('bundle.note')}
      </p>
    </Card>
  );
}

/** The bundle's value on each plan (server-computed) and a warning for every plan where it saves nothing. */
function BundleByPlan({ s }: { s: ExtensionSettings }) {
  const t = useT();
  const tc = useCommonT();
  const losing = s.byPlan.filter((v) => v.saving <= 0);
  return (
    <>
      <div className="table-scroll" style={{ marginTop: 14 }}>
        <table style={{ width: '100%', fontSize: 12.5 }}>
          <caption className="muted t-sm" style={{ textAlign: 'left', paddingBottom: 6 }}>
            {t('bundle.byPlan.caption')}
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ textAlign: 'left' }}>
                {t('bundle.byPlan.plan')}
              </th>
              <th scope="col" style={{ textAlign: 'right' }}>
                {t('bundle.byPlan.separately')}
              </th>
              <th scope="col" style={{ textAlign: 'right' }}>
                {t('bundle.byPlan.saving')}
              </th>
            </tr>
          </thead>
          <tbody>
            {s.byPlan.map((v) => (
              <tr ref={enterRowRef} key={v.plan}>
                <th scope="row" style={{ textAlign: 'left', fontWeight: 600 }}>
                  {tc(`enums.plan.${v.plan}`)}
                  <div className="faint" style={{ fontSize: 11, fontWeight: 400 }}>
                    {t('bundle.byPlan.counted', { count: v.extensions.length })}
                  </div>
                </th>
                <td style={{ textAlign: 'right' }}>{t('bundle.perMonth', { amount: money(v.separatePrice) })}</td>
                <td style={{ textAlign: 'right' }}>
                  {v.saving > 0 ? (
                    <Badge pill tone="good">
                      {t('bundle.byPlan.saves', { amount: money(v.saving), pct: v.savingPct })}
                    </Badge>
                  ) : (
                    <Badge pill tone="bad">
                      {v.saving < 0 ? t('bundle.byPlan.costsMore', { amount: money(-v.saving) }) : t('bundle.byPlan.noSaving')}
                    </Badge>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {losing.map((v) => (
        <p key={v.plan} className="callout callout--warn" role="note" style={{ marginTop: 10 }}>
          {v.saving < 0
            ? t('bundle.byPlan.warnMore', { plan: tc(`enums.plan.${v.plan}`), amount: money(-v.saving) })
            : t('bundle.byPlan.warnSame', { plan: tc(`enums.plan.${v.plan}`) })}
        </p>
      ))}
    </>
  );
}

function RulesCard({ s }: { s: ExtensionSettings }) {
  const t = useT();
  const can = useCan();
  const update = useUpdateExtensionSettings();
  return (
    <Card title={t('rules.title')} style={{ padding: '18px 20px' }}>
      <div className="stack">
        {s.rules.map((r) => (
          <ToggleRow
            key={r.key}
            label={r.label}
            sub={r.description}
            on={r.enabled}
            disabled={!can('billing.manage')}
            onChange={(enabled) =>
              update.mutate(
                { rules: [{ key: r.key, enabled }] },
                { onSuccess: () => toast(t(enabled ? 'rules.onToast' : 'rules.offToast', { label: r.label })) },
              )
            }
          />
        ))}
      </div>
      <p className="note" style={{ marginTop: 12 }}>
        {t('rules.note')}
      </p>
    </Card>
  );
}

export default function ExtensionsPage() {
  const t = useT();
  const list = useExtensions();
  const settings = useExtensionSettings();
  const [exporting, setExporting] = useState(false);
  const [section, setSection, sectionHref] = useSection(SECTIONS, 'catalogue');
  const rows = list.data ?? [];
  const top = [...rows].sort((a, b) => b.installs - a.installs).slice(0, 5);
  const categories = new Set(rows.map((r) => r.category)).size;

  const exportCsv = async () => {
    setExporting(true);
    try {
      await api.download('/extensions/export', undefined, 'extension-revenue.csv');
      toast(t('page.exported'));
    } catch {
      toast(t('page.exportFailed'), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen max={1250} label={t('page.screenLabel')}>
      <Kpis />

      <SectionedPage
        sections={SECTIONS.map((id) => ({ id, label: t(`sections.${id}`) }))}
        active={section}
        onChange={setSection}
        label={t('sections.nav')}
        href={sectionHref}
      >
        <SectionPanel active={section === 'catalogue'}>
          {list.error ? (
            <ErrorState error={list.error} onRetry={() => void list.refetch()} />
          ) : (
            <section
              id="ext-catalogue"
              className="card table-scroll"
              style={{ padding: '6px 18px 4px' }}
              aria-labelledby="ext-cat-title"
              aria-busy={list.isFetching}
            >
              <div className="hstack wrap" style={{ alignItems: 'baseline', gap: 10, padding: '14px 0 10px' }}>
                <h2 id="ext-cat-title" className="card-title" style={{ flex: 'none' }}>
                  {t('page.catalogueTitle')}
                </h2>
                {list.data && <span className="faint t-xs">{t('page.categories', { count: categories })}</span>}
                <div className="spacer" />
                <button type="button" className="btn btn--sm" disabled={exporting} onClick={() => void exportCsv()}>
                  {exporting ? t('page.exporting') : t('page.exportRevenue')}
                </button>
              </div>
              {list.isPending ? (
                <SkTableRows
                  template={COLS}
                  min={MIN}
                  head
                  cells={['two', 56, { w: '80%', h: 30 }, 48, 40, 56, { w: 48, h: 22 }]}
                  rowStyle={{ gap: 10, padding: '12px 0' }}
                />
              ) : rows.length === 0 ? (
                <Empty>{t('page.empty')}</Empty>
              ) : (
                <ExtensionCatalogueTable rows={rows} />
              )}
            </section>
          )}

          <Card title={t('page.mostInstalled')} style={{ padding: '18px 20px' }}>
            {list.isPending ? (
              <LoadingRegion>
                {Array.from({ length: 5 }, (_, i) => (
                  <div key={i} style={{ padding: '10px 0', borderBottom: '1px solid var(--bd2)' }}>
                    <div className="hstack" style={{ justifyContent: 'space-between', gap: 10 }}>
                      <Skeleton h={14} w={`${55 - ((i * 9) % 20)}%`} />
                      <Skeleton h={14} w={48} />
                    </div>
                    <Skeleton h={6} r={3} style={{ marginTop: 6 }} />
                    <Skeleton h={11} w="50%" style={{ marginTop: 4 }} />
                  </div>
                ))}
              </LoadingRegion>
            ) : top.length === 0 ? (
              <Empty>{t('page.noInstalls')}</Empty>
            ) : (
              <ol className="plain-list">
                {top.map((r) => (
                  <li key={r.key} style={{ padding: '10px 0', borderBottom: '1px solid var(--bd2)', fontSize: 12.5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <span className="ellipsis min0" style={{ fontWeight: 600 }}>
                        {r.name}
                      </span>
                      <b className="nowrap">{money(r.mrr)}</b>
                    </div>
                    <Bar size="thin" value={r.attachPct} style={{ marginTop: 6, flex: 'none' }} />
                    <div className="faint" style={{ fontSize: 11, marginTop: 4 }}>
                      {t('page.installedTenants', { count: r.installs })} · {t('page.attach', { pct: r.attachPct })}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </SectionPanel>

        <SectionPanel active={section === 'bundle'}>
          <QueryState
            query={settings}
            skeleton={
              <LoadingRegion>
                <SkForm groups={1} fields={3} />
              </LoadingRegion>
            }
          >
            {(s) => <BundleCard s={s} />}
          </QueryState>
        </SectionPanel>

        <SectionPanel active={section === 'rules'}>
          <QueryState
            query={settings}
            skeleton={
              <LoadingRegion>
                <SkForm groups={1} fields={3} />
              </LoadingRegion>
            }
          >
            {(s) => <RulesCard s={s} />}
          </QueryState>
        </SectionPanel>
      </SectionedPage>
    </Screen>
  );
}
