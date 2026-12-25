import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { pathOf } from '@/app/screens';
import {
  Badge,
  Bar,
  Card,
  ConfirmButton,
  Dot,
  Empty,
  ErrorState,
  Field,
  Pagination,
  Select,
  Toggle,
  ToggleRow,
  enterRowRef,
  SkTableRows,
} from '@/components/ui';
import { useSession } from '@/features/auth/api';
import { useCan } from '@/features/auth/useCan';
import { CommitNumberInput } from '@/components/ui';
import { bytes, formatDateTime, money, num, timeAgo } from '@/lib/format';
import { toast } from '@/store/ui';
import { useDebounced } from '@/lib/useDebounced';
import { useUrlState } from '@/lib/useUrlState';
import { useLiveRoomUsage, useMeasureStorage, useRotateDrmKeys, useUpdateDrm, useUpdateLiveRooms, useUpdateStorage } from '../api';
import { useT as useCommonT } from '@/lib/i18n/common';
import { useT } from '../i18n';
import {
  RENDITION_LADDERS,
  WATERMARK_STYLES,
  type DrmSettings,
  type LiveRoomSettings,
  type LiveRoomUsage,
  type Stat,
  type StorageCategory,
  type StorageSettings,
} from '../types';
import { MediaConnectionCard } from './ConnectionCard';

const SUB_HEAD = {
  fontSize: 10.5,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  color: 'var(--tx4)',
} as const;
const CTRL = { padding: '8px 10px', fontSize: 12.5, width: '100%' } as const;
const AUTO_GRID = (min: number) =>
  ({ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${min}px), 1fr))`, gap: 12, marginTop: 14 }) as const;
const DIVIDER = { marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--bd2)' } as const;

const opts = <V extends string>(values: readonly V[], label: (v: V) => string) => values.map((v) => [v, label(v)] as const);

function Stats({ items }: { items: Stat[] }) {
  return (
    <dl style={{ ...AUTO_GRID(170), gap: 10, marginBottom: 0 }}>
      {items.map((s) => (
        <div key={s.label} style={{ background: 'var(--bd2)', borderRadius: 10, padding: '11px 13px' }}>
          <dt className="muted" style={{ fontSize: 11 }}>
            {s.label}
          </dt>
          <dd className="display" style={{ fontSize: 17, fontWeight: 800, marginTop: 2, marginLeft: 0 }}>
            {s.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

// ---------- Live rooms ----------
function usageNote(t: ReturnType<typeof useT>, u: LiveRoomUsage) {
  if (u.status === 'byo') return t('liveRooms.byo');
  if (u.status === 'over') return t('liveRooms.over');
  return t('liveRooms.within');
}

export function LiveRoomsCard({ s }: { s: LiveRoomSettings }) {
  const t = useT();
  const tc = useCommonT();
  const can = useCan();
  const manage = can('platform.manage');
  const update = useUpdateLiveRooms();
  return (
    <Card id="media-live-rooms" title={t('liveRooms.title')}>
      <p className="muted t-sm" style={{ lineHeight: 1.55 }}>
        {t('liveRooms.intro')} {t('liveRooms.availabilityNote')}{' '}
        <Link to={`${pathOf('availability')}#avail-video`} className="link">
          {t('liveRooms.availabilityLink')}
        </Link>
      </p>
      <div className="stack" style={{ marginTop: 8 }}>
        {s.policies.map((p) => (
          <ToggleRow
            key={p.key}
            label={p.label}
            sub={p.description}
            on={p.enabled}
            disabled={!manage}
            onChange={(enabled) =>
              update.mutate(
                { policies: [{ key: p.key, enabled }] },
                { onSuccess: () => toast(t(enabled ? 'liveRooms.policyOn' : 'liveRooms.policyOff', { label: p.label })) },
              )
            }
          />
        ))}
      </div>

      <h3 style={{ ...SUB_HEAD, marginTop: 16, marginBottom: 4 }}>{t('liveRooms.allowanceHeading')}</h3>
      <ul className="plain-list">
        {s.allowances.map((a) => (
          <li key={a.plan} className="row wrap" style={{ padding: '10px 0', fontSize: 12.5 }}>
            <span style={{ fontWeight: 700, width: 80 }}>{tc(`enums.plan.${a.plan}`)}</span>
            {manage ? (
              <CommitNumberInput
                key={a.minutes}
                value={a.minutes}
                min={0}
                max={1_000_000}
                label={t('liveRooms.allowanceLabel', { plan: tc(`enums.plan.${a.plan}`) })}
                rangeMessage={t('liveRooms.allowanceRange')}
                style={{ width: 96, padding: '5px 8px', textAlign: 'right' }}
                onCommit={(minutes) =>
                  update.mutate(
                    { allowances: [{ plan: a.plan, minutes }] },
                    {
                      onSuccess: () =>
                        toast(
                          minutes
                            ? t('liveRooms.allowanceSaved', { plan: tc(`enums.plan.${a.plan}`), minutes })
                            : t('liveRooms.allowanceOff', { plan: tc(`enums.plan.${a.plan}`) }),
                        ),
                    },
                  )
                }
              />
            ) : (
              <span style={{ fontWeight: 600, width: 96, textAlign: 'right' }}>{num(a.minutes)}</span>
            )}
            <Badge tone={a.minutes > 0 ? 'good' : 'flat'}>{t('liveRooms.perMonth')}</Badge>
            <span className="muted" style={{ flex: 1, minWidth: 160 }}>
              {a.minutes > 0 ? t('liveRooms.included') : t('liveRooms.byoOnly')}
            </span>
          </li>
        ))}
      </ul>
      <p className="faint t-xs" style={{ marginTop: 8, lineHeight: 1.5 }}>
        {t('liveRooms.overage', { rate: s.overageRate, minutes: s.topUp.minutes, price: money(s.topUp.price) })}
      </p>

      <h3 style={{ ...SUB_HEAD, marginTop: 16, marginBottom: 4 }}>{t('liveRooms.usageHeading')}</h3>
      <LiveRoomUsageList />
      <p className="faint t-xs" style={{ marginTop: 10, lineHeight: 1.5 }}>
        {t('liveRooms.footnote')}
      </p>
    </Card>
  );
}

/** This month's minutes per school, A–Z, 10 a page — search and page in the URL (`usageQ`, `usagePage`). */
function LiveRoomUsageList() {
  const t = useT();
  const tc = useCommonT();
  const [f, setF] = useUrlState({ usageQ: '', usagePage: '1' });
  const [search, setSearch] = useState(f.usageQ);
  const debounced = useDebounced(search, 300);
  useEffect(() => {
    if (debounced !== f.usageQ) setF({ usageQ: debounced, usagePage: '1' });
  }, [debounced, f.usageQ, setF]);
  const q = useLiveRoomUsage(Number(f.usagePage) || 1, f.usageQ);
  return (
    <>
      <input
        className="input"
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        aria-label={t('liveRooms.usageSearch')}
        placeholder={t('liveRooms.usageSearch')}
        style={{ fontSize: 12.5, padding: '7px 10px', marginTop: 6, maxWidth: 280 }}
      />
      {q.isPending ? (
        <SkTableRows template="minmax(0,1fr) 120px 80px" rows={4} rowStyle={{ gap: 12 }} cells={['two', { w: '100%', h: 8, r: 4 }, 60]} />
      ) : q.isError ? (
        <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <Empty>{f.usageQ ? t('liveRooms.usageNoMatch') : t('liveRooms.usageEmpty')}</Empty>
      ) : (
        <>
          <ul className="plain-list" aria-busy={q.isPlaceholderData} style={{ opacity: q.isPlaceholderData ? 0.6 : 1 }}>
            {q.data.data.map((u) => {
              const pctUsed = u.allowanceMinutes ? Math.min(100, Math.round((u.usedMinutes / u.allowanceMinutes) * 100)) : 0;
              return (
                <li ref={enterRowRef} key={u.tenantId} className="row wrap" style={{ padding: '10px 0', fontSize: 12.5 }}>
                  <span className="min0" style={{ fontWeight: 600, flex: 1, minWidth: 180 }}>
                    <Link className="row-link" style={{ display: 'inline' }} to={`/tenants/${u.tenantId}`}>
                      {u.name}
                    </Link>{' '}
                    <span className="faint" style={{ fontWeight: 500 }}>
                      · {tc(`enums.plan.${u.plan}`)}
                    </span>
                  </span>
                  <div style={{ width: 110 }}>
                    <Bar
                      value={pctUsed}
                      tone={u.status === 'over' ? 'bad' : undefined}
                      label={t('liveRooms.usageLabel', { name: u.name, pct: pctUsed })}
                    />
                  </div>
                  <span style={{ width: 120, textAlign: 'right', fontWeight: 700 }}>
                    {u.status === 'byo' ? '—' : t('liveRooms.usageOf', { used: u.usedMinutes, allowance: u.allowanceMinutes })}
                  </span>
                  <span className={u.status === 'over' ? 'fg-bad' : 'muted'} style={{ width: 150, textAlign: 'right' }}>
                    {usageNote(t, u)}
                  </span>
                </li>
              );
            })}
          </ul>
          {q.data.meta.lastPage > 1 && (
            <Pagination meta={q.data.meta} onPage={(n) => setF({ usagePage: String(n) })} noun={t('liveRooms.usageNoun')} />
          )}
        </>
      )}
    </>
  );
}

// ---------- DRM ----------
const POSTURE_TONE = { protected: 'good', partial: 'warn', setup_required: 'bad' } as const;

export function DrmCard({ s }: { s: DrmSettings }) {
  const t = useT();
  const can = useCan();
  const manage = can('platform.manage');
  const owner = useSession().data?.role === 'Owner';
  const update = useUpdateDrm();
  const rotate = useRotateDrmKeys();
  const active = s.providers.filter((p) => p.connected).map((p) => p.name);
  // The API answers previousKeyRetiresAt only while the old key is still retiring.
  const retiring = s.previousKeyRetiresAt !== null;
  return (
    <Card
      title={t('drm.title')}
      right={
        <Badge pill tone={POSTURE_TONE[s.posture]}>
          {t(`drm.posture.${s.posture}`)}
        </Badge>
      }
    >
      <p className="muted t-sm">{t('drm.intro')}</p>
      {s.postureReasons.length > 0 && (
        <ul className="callout callout--warn t-xs" style={{ margin: '8px 0', paddingInlineStart: 28 }}>
          {s.postureReasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      <Stats items={s.stats} />
      <div className="stack" style={{ marginTop: 4 }}>
        {s.protections.map((p) => (
          <div key={p.key} className="row" style={{ gap: 14, padding: '13px 0' }}>
            <div className="min0" style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>{p.label}</div>
              <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                {p.description}
              </div>
            </div>
            {p.locked ? (
              <span className="faint nowrap" style={{ fontSize: 11, fontWeight: 700 }}>
                {t('drm.alwaysOn')}
              </span>
            ) : (
              <Toggle
                on={p.enabled}
                label={p.label}
                disabled={!manage}
                onChange={(enabled) =>
                  update.mutate(
                    { protections: [{ key: p.key, enabled }] },
                    { onSuccess: () => toast(t(enabled ? 'drm.protectionOn' : 'drm.protectionOff', { label: p.label })) },
                  )
                }
              />
            )}
          </div>
        ))}
      </div>
      <div style={{ ...AUTO_GRID(220), gap: 14 }}>
        <Field label={t('drm.securityLevel')}>
          {(fp) => (
            <div id={fp.id} style={{ fontSize: 12.5 }}>
              <div style={{ fontWeight: 600 }}>{s.drmConfigured ? t('drm.drmConfigured') : t('drm.drmNotConfigured')}</div>
              <div className="faint t-xs">{t('drm.securityLevelNote')}</div>
            </div>
          )}
        </Field>
        <Field label={t('drm.watermarkStyle')}>
          {(fp) => (
            <Select
              {...fp}
              style={CTRL}
              value={s.watermarkStyle}
              options={opts(WATERMARK_STYLES, (v) => t(`drm.watermarkStyles.${v}`))}
              disabled={!manage}
              onChange={(watermarkStyle) =>
                update.mutate(
                  { watermarkStyle },
                  { onSuccess: () => toast(t('drm.watermarkStyleSet', { style: t(`drm.watermarkStyles.${watermarkStyle}`) })) },
                )
              }
            />
          )}
        </Field>
        <Field label={t('drm.deviceLeases')}>
          {(fp) =>
            manage ? (
              <CommitNumberInput
                id={fp.id}
                key={s.deviceLeases}
                value={s.deviceLeases}
                min={1}
                max={20}
                label={t('drm.deviceLeases')}
                rangeMessage={t('drm.deviceLeasesRange')}
                style={{ ...CTRL, width: 90 }}
                onCommit={(deviceLeases) =>
                  update.mutate({ deviceLeases }, { onSuccess: () => toast(t('drm.deviceLeasesSet', { devices: deviceLeases })) })
                }
              />
            ) : (
              <div id={fp.id} style={{ fontWeight: 600 }}>
                {s.deviceLeases}
              </div>
            )
          }
        </Field>
      </div>

      <div style={DIVIDER}>
        <div className="hstack" style={{ gap: 10 }}>
          <h3 style={{ fontWeight: 700, fontSize: 13.5, flex: 1 }}>{t('drm.providers')}</h3>
          {active.length === 0 && (
            <Badge pill tone="bad">
              {t('drm.setupRequired')}
            </Badge>
          )}
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 3 }}>
          {active.length ? t('drm.active', { names: active.join(' + ') }) : t('drm.noProvider')}
          {t('drm.keysNote')}
        </p>
        <div style={AUTO_GRID(240)}>
          {s.providers.map((p) => (
            <MediaConnectionCard
              key={p.key}
              kind="drm"
              connection={p}
              connectedToast={t('drm.providerConnected', { name: p.name })}
              disconnectedToast={t('drm.providerDisconnected', { name: p.name })}
            />
          ))}
        </div>
      </div>

      <div className="hstack wrap" style={{ ...DIVIDER, gap: 12, marginTop: 16 }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h3 style={{ fontWeight: 600, fontSize: 13 }}>{t('drm.signingKeys')}</h3>
          <div className="faint t-xs" style={{ marginTop: 1 }}>
            {s.keysRotatedAt ? t('drm.lastRotated', { ago: timeAgo(s.keysRotatedAt) }) : t('drm.neverRotated')}
          </div>
          {retiring && s.previousKeyRetiresAt && (
            <div className="t-xs" style={{ marginTop: 2 }}>
              {t('drm.retiresAt', { time: formatDateTime(s.previousKeyRetiresAt) })}
            </div>
          )}
          {s.previousKeyOverdue && (
            <div className="callout callout--warn t-xs" role="status" style={{ marginTop: 6 }}>
              {t('drm.overdue')}
            </div>
          )}
          {active.length === 0 && (
            // The buttons are disabled without a provider: say why instead of a silent grey button.
            <div className="faint t-xs" style={{ marginTop: 2 }}>
              {t('drm.rotateNeedsProvider')}
            </div>
          )}
        </div>
        {manage && !retiring && (
          <ConfirmButton
            className="btn"
            confirmLabel={t('drm.confirmRotate')}
            pending={rotate.isPending}
            disabled={active.length === 0}
            onConfirm={() => rotate.mutate(false, { onSuccess: () => toast(t('drm.rotated')) })}
          >
            {t('drm.rotate')}
          </ConfirmButton>
        )}
        {manage && owner && (
          <ConfirmButton
            className="btn btn--danger"
            confirmLabel={t('drm.confirmRevoke')}
            pending={rotate.isPending}
            disabled={active.length === 0}
            onConfirm={() =>
              rotate.mutate(true, { onSuccess: (d) => toast(d.previousKeyOverdue ? t('drm.revokeFailed') : t('drm.revoked')) })
            }
          >
            {t('drm.revokeNow')}
          </ConfirmButton>
        )}
      </div>
    </Card>
  );
}

// ---------- Storage ----------
/** Category colours: the categorical viz tokens, in the API's fixed category order. */
const CATEGORY_VIZ = ['--viz1', '--viz2', '--viz3', '--viz4', '--viz5', '--viz6'] as const;
const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);
const shareLabel = (part: number, whole: number) => {
  const p = share(part, whole);
  return p > 0 && p < 1 ? '<1%' : `${num(Math.round(p))}%`;
};

/** Exact usage: total, freshness, Recalculate now, the category breakdown (stacked bar + legend + sr-only table),
 * the platform's own files and bandwidth ("Not measured" when nothing records it). */
function StorageUsage({ s, manage }: { s: StorageSettings; manage: boolean }) {
  const t = useT();
  const measure = useMeasureStorage();
  const whole = s.breakdown.reduce((n, c) => n + c.bytes, 0);
  const shown: (StorageCategory & { color: string })[] = s.breakdown.map((c, i) => ({
    ...c,
    color: `var(${CATEGORY_VIZ[i % CATEGORY_VIZ.length]!})`,
  }));
  return (
    <section aria-labelledby="storage-usage" style={{ ...DIVIDER, paddingTop: 12, display: 'grid', gap: 12 }}>
      <div className="hstack" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 id="storage-usage" style={{ fontWeight: 600, fontSize: 13 }}>
            {t('storage.usage')}
          </h3>
          <div className="display" style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>
            {t('storage.usageTotal', { size: bytes(s.storedBytes) })}
          </div>
          <div className="faint t-xs" style={{ marginTop: 2 }} aria-live="polite">
            {s.measuredAt
              ? `${t('storage.schoolsMeasured', { count: s.tenantsMeasured })} · ${t('storage.updated', { ago: timeAgo(s.measuredAt.newest) })}`
              : t('storage.notMeasuredYet')}
          </div>
        </div>
        {manage && (
          <div style={{ maxWidth: 320, textAlign: 'end' }}>
            <button
              type="button"
              className="btn btn--sm"
              disabled={measure.isPending}
              aria-busy={measure.isPending}
              onClick={() =>
                measure.mutate(undefined, {
                  onSuccess: (r) => toast(r.queued > 0 ? t('storage.recalculated', { count: r.queued }) : t('storage.recalculateNone')),
                })
              }
            >
              {measure.isPending ? t('storage.measuring') : t('storage.recalculate')}
            </button>
            <div className="faint t-xs" style={{ marginTop: 4 }}>
              {t('storage.recalculateHint')}
            </div>
          </div>
        )}
      </div>

      <div>
        <div className="field-label" style={{ margin: 0 }}>
          {t('storage.breakdown')}
        </div>
        {whole === 0 ? (
          <p className="muted t-sm" style={{ marginTop: 6 }}>
            {t('storage.breakdownEmpty')}
          </p>
        ) : (
          <>
            {/* The bar is a picture of the table below (sr-only); the legend repeats every value as text. */}
            <div aria-hidden="true" className="bar bar--lg" style={{ display: 'flex', gap: 2, background: 'var(--track)', marginTop: 8 }}>
              {shown
                .filter((c) => c.bytes > 0)
                .map((c) => (
                  <span
                    key={c.key}
                    title={t('storage.categoryRow', { label: c.label, size: bytes(c.bytes), share: shareLabel(c.bytes, whole) })}
                    style={{ width: `${share(c.bytes, whole)}%`, minWidth: 3, background: c.color, borderRadius: 0 }}
                  />
                ))}
            </div>
            <ul aria-hidden="true" className="plain-list" style={{ ...AUTO_GRID(190), gap: '6px 14px', marginTop: 10 }}>
              {shown.map((c) => (
                <li key={c.key} className="hstack t-xs" style={{ gap: 6, minWidth: 0 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: c.color, flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0 }}>{c.label}</span>
                  <b>{bytes(c.bytes)}</b>
                  <span className="faint" style={{ minWidth: 34, textAlign: 'end' }}>
                    {shareLabel(c.bytes, whole)}
                  </span>
                </li>
              ))}
            </ul>
            <table className="sr-only">
              <caption>{t('storage.breakdown')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('storage.categoryCol')}</th>
                  <th scope="col">{t('storage.sizeCol')}</th>
                  <th scope="col">{t('storage.shareCol')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.key}>
                    <th scope="row">{c.label}</th>
                    <td>{bytes(c.bytes)}</td>
                    <td>{shareLabel(c.bytes, whole)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>

      <dl style={{ ...AUTO_GRID(240), gap: 10, margin: 0 }}>
        <div>
          <dt className="muted t-xs">{t('storage.platformFiles')}</dt>
          <dd className="t-sm" style={{ marginLeft: 0, marginTop: 2 }}>
            <b>{t('storage.platformFilesValue', { size: bytes(s.platform.bytes) })}</b>
            <span className="faint t-xs" style={{ display: 'block' }}>
              {s.platform.breakdown.map((c) => `${c.label} ${bytes(c.bytes)}`).join(' · ')}
            </span>
          </dd>
        </div>
        <div>
          <dt className="muted t-xs">{t('storage.bandwidth', { period: s.bandwidth.period })}</dt>
          <dd className="t-sm" style={{ marginLeft: 0, marginTop: 2 }}>
            {s.bandwidth.measured && s.bandwidth.totalGb !== null ? (
              <b>{t('storage.bandwidthValue', { size: bytes(s.bandwidth.totalGb * 1e9), count: s.bandwidth.schoolsMeasured })}</b>
            ) : (
              <>
                <b>{t('storage.notMeasured')}</b>
                {s.bandwidth.reason && (
                  <span className="faint t-xs" style={{ display: 'block' }}>
                    {s.bandwidth.reason}
                  </span>
                )}
              </>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function StorageCard({ s }: { s: StorageSettings }) {
  const t = useT();
  const can = useCan();
  const manage = can('platform.manage');
  const update = useUpdateStorage();
  const healthy = s.pipeline.every((p) => p.healthy);
  return (
    <Card
      title={t('storage.title')}
      right={
        <Badge pill tone={healthy ? 'good' : 'warn'}>
          {healthy ? t('storage.healthy') : t('storage.degraded')}
        </Badge>
      }
    >
      <p className="muted t-sm">{t('storage.intro')}</p>
      <Stats items={s.stats} />
      <StorageUsage s={s} manage={manage} />
      <div style={{ ...AUTO_GRID(300), alignItems: 'start' }}>
        {s.backends.map((b) => (
          <MediaConnectionCard
            key={b.key}
            kind="storage"
            connection={b}
            connectedToast={t('storage.backendConnected', { name: b.name })}
            disconnectedToast={t('storage.backendDisconnected', { name: b.name })}
          />
        ))}
      </div>

      <ol
        className="plain-list"
        aria-label={t('storage.pipeline')}
        style={{ ...AUTO_GRID(180), gap: 0, border: '1px solid var(--bd2)', borderRadius: 10, overflow: 'hidden' }}
      >
        {s.pipeline.map((p) => (
          <li key={p.step} style={{ padding: '11px 14px', borderRight: '1px solid var(--bd2)', marginRight: -1 }}>
            <div className="hstack" style={{ gap: 6 }}>
              <Dot tone={p.healthy ? 'good' : 'warn'} label={p.healthy ? t('storage.stepHealthy') : t('storage.stepDegraded')} />
              <b style={{ fontSize: 12 }}>{p.step}</b>
            </div>
            <div className="muted" style={{ fontSize: 12, marginTop: 4, lineHeight: 1.45 }}>
              {p.description}
            </div>
          </li>
        ))}
      </ol>

      <div style={{ ...AUTO_GRID(240), gap: 14 }}>
        <Field label={t('storage.archiveAfter')}>
          {(fp) => (
            <div className="hstack" style={{ alignItems: 'flex-start' }}>
              {manage ? (
                <CommitNumberInput
                  id={fp.id}
                  key={s.archiveAfterDays}
                  value={s.archiveAfterDays}
                  min={1}
                  max={3650}
                  label={t('storage.archiveAfterLabel')}
                  rangeMessage={t('storage.archiveRange')}
                  style={{ ...CTRL, width: 76 }}
                  onCommit={(archiveAfterDays) =>
                    update.mutate({ archiveAfterDays }, { onSuccess: () => toast(t('storage.archiveSet', { days: archiveAfterDays })) })
                  }
                />
              ) : (
                <b id={fp.id}>{s.archiveAfterDays}</b>
              )}
              <span className="muted" style={{ fontSize: 12, paddingTop: 8 }}>
                {t('storage.archiveUnit')}
              </span>
            </div>
          )}
        </Field>
        <Field label={t('storage.renditionLadder')}>
          {(fp) => (
            <Select
              {...fp}
              style={CTRL}
              value={s.renditionLadder}
              options={opts(RENDITION_LADDERS, (v) => t(`storage.renditionLadders.${v}`))}
              disabled={!manage}
              onChange={(renditionLadder) =>
                update.mutate(
                  { renditionLadder },
                  {
                    onSuccess: () => toast(t('storage.renditionSet', { ladder: t(`storage.renditionLadders.${renditionLadder}`) })),
                  },
                )
              }
            />
          )}
        </Field>
        <div>
          <div className="field-label" aria-hidden="true" style={{ margin: 0 }}>
            {t('storage.directUploads')}
          </div>
          <div className="hstack" style={{ gap: 10, marginTop: 6 }}>
            <Toggle
              on={s.directUploads}
              label={t('storage.directUploads')}
              disabled={!manage}
              onChange={(directUploads) =>
                update.mutate(
                  { directUploads },
                  {
                    onSuccess: () => toast(directUploads ? t('storage.directOn') : t('storage.directOff')),
                  },
                )
              }
            />
            <span className="muted" style={{ fontSize: 12 }}>
              {t('storage.directSub')}
            </span>
          </div>
        </div>
      </div>

      <div className="table-scroll" style={{ ...DIVIDER, marginTop: 14, paddingTop: 12 }}>
        <div role="table" aria-label={t('storage.footprint')} style={{ minWidth: 420 }}>
          <div role="row" style={{ ...SUB_HEAD, display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10, padding: '6px 0' }}>
            <div role="columnheader">{t('storage.footprint')}</div>
            <div role="columnheader">{t('storage.storageCol')}</div>
            <div role="columnheader">{t('storage.bandwidthCol')}</div>
          </div>
          {s.footprint.map((r) => (
            <div
              ref={enterRowRef}
              key={r.name}
              role="row"
              style={{
                display: 'grid',
                gridTemplateColumns: '2fr 1fr 1fr',
                gap: 10,
                padding: '8px 0',
                borderBottom: '1px solid var(--bd2)',
                fontSize: 12.5,
              }}
            >
              <div role="cell" style={{ fontWeight: 600 }}>
                {r.tenantId ? (
                  <Link className="row-link" to={`/tenants/${r.tenantId}`}>
                    {r.name}
                  </Link>
                ) : r.tenants !== undefined ? (
                  t('storage.othersName', { count: r.tenants })
                ) : (
                  r.name
                )}
              </div>
              <div role="cell">
                {bytes(r.storageBytes)}
                {r.measuredAt && (
                  <span className="faint t-xs" style={{ display: 'block' }}>
                    {t('storage.measuredAgo', { ago: timeAgo(r.measuredAt) })}
                  </span>
                )}
              </div>
              <div role="cell" className="muted">
                {r.bandwidthGb === null ? t('storage.notMeasured') : bytes(r.bandwidthGb * 1e9)}
              </div>
            </div>
          ))}
        </div>
        <p className="faint" style={{ fontSize: 11, marginTop: 8 }}>
          {t('storage.footnote')}
        </p>
      </div>
    </Card>
  );
}
