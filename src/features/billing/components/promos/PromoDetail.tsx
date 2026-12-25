import { useState, type ReactNode } from 'react';
import { Badge, ConfirmButton, Drawer, ErrorState, LoadingRegion, Pagination, Skeleton, TRow } from '@/components/ui';
import { formatDate, formatDateTime, moneyExact, num, timeAgo } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { toast } from '@/store/ui';
import { usePromo, usePromoAudit, usePromoRedemptions, useSetPromoState, type PromoAction } from '../../api';
import { useT } from '../../i18n';
import type { PromoCode } from '../../types';
import { joinNames } from './promoText';
import { CopyCodeButton, DrawerSection, PromoStatusBadge } from './shared';

const HISTORY_COLS = 'minmax(0,1.3fr) minmax(0,1fr) minmax(0,0.9fr)';

/** A code's detail: its stats, terms, redemption history and recent audit entries, with the row actions. */
export function PromoDetail({
  id,
  canManage,
  canAudit,
  onClose,
  onEdit,
  onDuplicate,
}: {
  id: string;
  canManage: boolean;
  canAudit: boolean;
  onClose: () => void;
  onEdit: (id: string) => void;
  onDuplicate: (id: string) => void;
}) {
  const t = useT();
  const tc = useCommonT();
  const q = usePromo(id);
  return (
    <Drawer onClose={onClose} width={520} label={q.data ? t('promos.detail.label', { code: q.data.code }) : t('promos.detail.fallback')}>
      {q.isPending ? (
        <LoadingRegion>
          <Skeleton h={20} w="40%" />
          <Skeleton h={13} w="60%" style={{ marginTop: 8 }} />
          <div className="promo-stats" style={{ marginTop: 16 }}>
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} h={58} r={10} />
            ))}
          </div>
          <div className="stack" style={{ gap: 10, marginTop: 20 }}>
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} h={13} />
            ))}
          </div>
        </LoadingRegion>
      ) : q.error ? (
        <>
          <div className="hstack" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="close-x" onClick={onClose} aria-label={tc('actions.close')}>
              ×
            </button>
          </div>
          <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
        </>
      ) : (
        <Body p={q.data} canManage={canManage} canAudit={canAudit} onClose={onClose} onEdit={onEdit} onDuplicate={onDuplicate} />
      )}
    </Drawer>
  );
}

/** Row and detail actions for one code: what each status allows. */
export function PromoActions({
  p,
  onEdit,
  onDuplicate,
  compact,
}: {
  p: PromoCode;
  onEdit: (id: string) => void;
  onDuplicate: (id: string) => void;
  compact?: boolean;
}) {
  const t = useT();
  const setState = useSetPromoState();
  const busy = setState.isPending && setState.variables.id === p.id;
  const btn = compact ? 'btn btn--ghost btn--sm' : 'btn btn--sm';
  const run = (action: PromoAction) =>
    setState.mutate(
      { id: p.id, action },
      {
        onSuccess: () =>
          toast(t(`promos.toasts.${action === 'archive' ? 'archived' : action === 'pause' ? 'paused' : 'resumed'}`, { code: p.code })),
      },
    );
  const archived = p.status === 'archived';
  return (
    <div className="hstack wrap promo-actions" style={{ gap: compact ? 2 : 8 }}>
      {!archived && (
        <button type="button" className={btn} aria-label={t('promos.editFor', { code: p.code })} onClick={() => onEdit(p.id)}>
          {t('promos.edit')}
        </button>
      )}
      {!archived &&
        (p.status === 'paused' ? (
          <button
            type="button"
            className={btn}
            disabled={busy}
            aria-label={t('promos.resumeFor', { code: p.code })}
            onClick={() => run('resume')}
          >
            {t('promos.resume')}
          </button>
        ) : (
          <button
            type="button"
            className={btn}
            disabled={busy}
            aria-label={t('promos.pauseFor', { code: p.code })}
            onClick={() => run('pause')}
          >
            {t('promos.pause')}
          </button>
        ))}
      <button type="button" className={btn} aria-label={t('promos.duplicateFor', { code: p.code })} onClick={() => onDuplicate(p.id)}>
        {t('promos.duplicate')}
      </button>
      {!archived && (
        <ConfirmButton
          className={compact ? 'btn btn--ghost btn--sm promo-danger' : 'btn btn--danger btn--sm'}
          confirmLabel={t('promos.confirmArchive')}
          pending={busy && setState.variables.action === 'archive'}
          onConfirm={() => run('archive')}
        >
          {t('promos.archive')} <span className="sr-only">{p.code}</span>
        </ConfirmButton>
      )}
    </div>
  );
}

function Body({
  p,
  canManage,
  canAudit,
  onClose,
  onEdit,
  onDuplicate,
}: {
  p: PromoCode;
  canManage: boolean;
  canAudit: boolean;
  onClose: () => void;
  onEdit: (id: string) => void;
  onDuplicate: (id: string) => void;
}) {
  const t = useT();
  const tc = useCommonT();
  const none = t('promos.detail.none');
  const facts: [string, ReactNode][] = [
    [t('promos.detail.terms'), p.summary],
    [t('promos.detail.plans'), p.plans.length ? joinNames(p.plans.map((x) => tc(`enums.plan.${x}`))) : t('promos.detail.allPlans')],
    [t('promos.detail.cycle'), p.cycle ? t(`promos.cycles.${p.cycle}`) : t('promos.detail.anyCycle')],
    [t('promos.detail.newSchools'), p.newSchoolsOnly ? t('promos.detail.yes') : t('promos.detail.no')],
    [t('promos.detail.starts'), p.startsAt ? formatDateTime(p.startsAt) : none],
    [t('promos.detail.expires'), p.expiresAt ? formatDateTime(p.expiresAt) : t('promos.noExpiry')],
    [t('promos.detail.limit'), p.maxRedemptions != null ? num(p.maxRedemptions) : t('promos.detail.unlimited')],
    [t('promos.detail.created'), formatDate(p.createdAt)],
    [t('promos.detail.note'), p.note ?? none],
  ];
  return (
    <>
      <div className="hstack" style={{ gap: 10, alignItems: 'flex-start' }}>
        <div className="min0" style={{ flex: 1 }}>
          <div className="hstack" style={{ gap: 6 }}>
            <h2 className="display mono ellipsis" style={{ fontWeight: 700, fontSize: 18, margin: 0 }}>
              {p.code}
            </h2>
            <CopyCodeButton code={p.code} />
          </div>
          <div className="hstack wrap" style={{ gap: 8, marginTop: 6 }}>
            <PromoStatusBadge status={p.status} />
            <span className="t-sm muted">{p.summary}</span>
          </div>
        </div>
        <button type="button" className="close-x" onClick={onClose} aria-label={t('promos.detail.close')}>
          ×
        </button>
      </div>

      {canManage && (
        <div style={{ marginTop: 14 }}>
          <PromoActions p={p} onEdit={onEdit} onDuplicate={onDuplicate} />
        </div>
      )}

      <DrawerSection title={t('promos.detail.stats')}>
        <dl className="promo-stats">
          <div className="promo-stat">
            <dt>{t('promos.detail.redemptions')}</dt>
            <dd>
              {p.maxRedemptions != null
                ? t('promos.usedOf', { used: num(p.redemptions), limit: num(p.maxRedemptions) })
                : num(p.redemptions)}
            </dd>
          </div>
          <div className="promo-stat">
            <dt>{t('promos.detail.stillDiscounted')}</dt>
            <dd>{num(p.activeDiscounts)}</dd>
          </div>
          <div className="promo-stat">
            <dt>{t('promos.detail.given')}</dt>
            <dd>{moneyExact(p.discountGiven)}</dd>
          </div>
        </dl>
      </DrawerSection>

      <DrawerSection title={t('promos.detail.terms')}>
        <dl className="plain-list" style={{ margin: 0 }}>
          {facts.map(([label, value]) => (
            <div key={label} className="row t-sm" style={{ padding: '6px 0', justifyContent: 'space-between', gap: 12 }}>
              <dt className="muted">{label}</dt>
              <dd className="min0" style={{ margin: 0, fontWeight: 600, textAlign: 'right', overflowWrap: 'anywhere' }}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </DrawerSection>

      <History p={p} />
      {canAudit && <Activity code={p.code} />}
    </>
  );
}

function History({ p }: { p: PromoCode }) {
  const t = useT();
  const tc = useCommonT();
  const [page, setPage] = useState(1);
  const q = usePromoRedemptions(p.id, page);
  const rows = q.data?.data ?? [];
  return (
    <DrawerSection title={t('promos.detail.history')}>
      {q.error ? (
        <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <LoadingRegion>
          <div className="stack" style={{ gap: 10 }}>
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} h={30} />
            ))}
          </div>
        </LoadingRegion>
      ) : rows.length === 0 ? (
        <p className="t-sm muted" style={{ margin: 0 }}>
          {t('promos.detail.historyEmpty')}
        </p>
      ) : (
        <>
          <div role="table" aria-label={t('promos.detail.historyLabel', { code: p.code })} aria-busy={q.isFetching}>
            <TRow cols={HISTORY_COLS} head>
              <div role="columnheader">{t('promos.detail.school')}</div>
              <div role="columnheader">{t('promos.detail.planCycle')}</div>
              <div role="columnheader" style={{ textAlign: 'right' }}>
                {t('promos.detail.discountSoFar')}
              </div>
            </TRow>
            {rows.map((r) => (
              <TRow key={r.tenantId} cols={HISTORY_COLS}>
                <div role="cell" className="min0">
                  <div className="ellipsis" style={{ fontWeight: 600 }}>
                    {r.tenantName}
                  </div>
                  <div className="t-xs muted" title={formatDateTime(r.redeemedAt)}>
                    {timeAgo(r.redeemedAt)}
                  </div>
                </div>
                <div role="cell" className="min0 t-sm">
                  <div className="ellipsis">
                    {r.plan && r.cycle
                      ? t('promos.detail.planAt', { plan: tc(`enums.plan.${r.plan}`), cycle: t(`promos.cycles.${r.cycle}`) })
                      : t('promos.detail.none')}
                  </div>
                  <div className="t-xs muted">{t(`promos.sources.${r.source}`)}</div>
                </div>
                <div role="cell" style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 600 }}>{moneyExact(r.discountGiven)}</div>
                  <Badge tone={r.active ? 'good' : 'flat'} pill xs>
                    {r.active ? t('promos.detail.running') : t('promos.detail.ended')}
                  </Badge>
                </div>
              </TRow>
            ))}
          </div>
          {q.data.meta.lastPage > 1 && <Pagination meta={q.data.meta} noun={t('promos.detail.redemptionsNoun')} onPage={setPage} />}
        </>
      )}
    </DrawerSection>
  );
}

function Activity({ code }: { code: string }) {
  const t = useT();
  const q = usePromoAudit(code, true);
  const rows = q.data?.data ?? [];
  return (
    <DrawerSection title={t('promos.detail.audit')}>
      {q.error ? (
        <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <LoadingRegion>
          <Skeleton h={13} />
          <Skeleton h={13} style={{ marginTop: 8 }} />
        </LoadingRegion>
      ) : rows.length === 0 ? (
        <p className="t-sm muted" style={{ margin: 0 }}>
          {t('promos.detail.auditEmpty')}
        </p>
      ) : (
        <ul className="plain-list stack" style={{ margin: 0, gap: 8 }}>
          {rows.map((a) => (
            <li key={a.id} className="t-sm">
              <div>{a.action}</div>
              <div className="t-xs muted" title={formatDateTime(a.createdAt)}>
                {t('promos.detail.by', { actor: a.actorName, when: timeAgo(a.createdAt) })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </DrawerSection>
  );
}
