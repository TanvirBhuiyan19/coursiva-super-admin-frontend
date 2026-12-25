// The tenant drawer's Domains section (docs/api/tenants.md → Domains): every address of the school with its role,
// health and status, per-address staff actions (check now, reissue the certificate of a live custom address, remove a
// custom address with a reason the Owner is emailed), the latest domain events and each domain's full activity.
// State is never shown by colour alone: every badge carries its word.
import { useId, useState } from 'react';
import { Badge, Field, FormError, Spinner, Textarea } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { ApiError, errorMessage } from '@/lib/api/errors';
import type { Tone } from '@/lib/domain';
import { formatDate, num, timeAgo } from '@/lib/format';
import { toast } from '@/store/ui';
import {
  useCheckTenantAddress,
  useReissueTenantAddress,
  useRemoveTenantAddress,
  useTenantDomainActivity,
  useTenantDomains,
} from '../domainsApi';
import { useT } from '../i18n';
import type { TenantDetail, TenantDomainAddress, TenantDomainEvent, TenantDomainGroup, TenantDomainHealth } from '../types';
import { Section } from './TenantDrawerSections';

const HEALTH_TONE: Record<TenantDomainHealth, Tone> = { healthy: 'good', pending: 'info', warning: 'warn', failing: 'bad' };
const REASON_MIN = 3;
const REASON_MAX = 500;

type T = ReturnType<typeof useT>;

/** The diagnosis fix codes the console names in words (domain.fix.*). */
const FIX_KEYS = [
  'txt_missing',
  'cname_missing',
  'cname_wrong_target',
  'a_missing',
  'a_points_elsewhere',
  'aaaa_conflict',
  'apex_cname',
  'proxied_on_cloudflare',
  'caa_blocks',
  'parking_record',
  'resolver_unreachable',
] as const;

/** A fix code in words (an unknown code is shown as it is). */
function fixLabel(t: ReturnType<typeof useT>, code: string) {
  return (FIX_KEYS as readonly string[]).includes(code) ? t(`domain.fix.${code as (typeof FIX_KEYS)[number]}`) : code;
}

/** The fix codes the address's latest diagnosis left open (records not ok), without repeats. */
function fixCodes(a: TenantDomainAddress) {
  return [...new Set(a.records.filter((r) => r.state !== null && r.state !== 'ok' && r.fix).map((r) => r.fix as string))];
}

export function DomainSection({ t: tn }: { t: TenantDetail }) {
  const t = useT();
  const q = useTenantDomains(tn.id);
  const data = q.data;
  const usage = data
    ? data.usage.limit
      ? t('domain.usage', { used: num(data.usage.used), limit: num(data.usage.limit) })
      : t('domain.usageUnlimited', { used: num(data.usage.used) })
    : undefined;
  return (
    <Section title={t('domain.title')} right={usage ? <span className="t-xs muted">{usage}</span> : undefined}>
      {q.isPending ? (
        <p className="t-sm muted" role="status">
          <Spinner /> {t('domain.loading')}
        </p>
      ) : !data ? (
        <div>
          <FormError>{errorMessage(q.error) || t('domain.loadError')}</FormError>
          <button type="button" className="btn btn--sm" style={{ marginTop: 8 }} onClick={() => void q.refetch()}>
            {t('domain.retry')}
          </button>
        </div>
      ) : data.domains.length === 0 ? (
        <p className="t-sm muted">{t('domain.empty')}</p>
      ) : (
        <div className="stack" style={{ gap: 12 }}>
          {data.domains.map((g) => (
            <DomainGroupCard key={g.domain} tenantId={tn.id} tenantName={tn.name} group={g} t={t} />
          ))}
          <RecentEvents events={data.recentEvents} t={t} />
        </div>
      )}
    </Section>
  );
}

function DomainGroupCard({ tenantId, tenantName, group, t }: { tenantId: string; tenantName: string; group: TenantDomainGroup; t: T }) {
  const [showAll, setShowAll] = useState(false);
  const panelId = useId();
  return (
    <div className="card" style={{ padding: 12, borderRadius: 11 }}>
      <div className="hstack wrap" style={{ gap: 8, alignItems: 'baseline' }}>
        <span className="t-strong" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
          {group.unicode}
        </span>
        <Badge pill xs tone={HEALTH_TONE[group.health]}>
          {t(`domain.health.${group.health}`)}
        </Badge>
      </div>
      {group.registration?.expiresAt && (
        <p className="t-xs muted" style={{ marginTop: 4 }}>
          {t('domain.registrationExpires', { date: formatDate(group.registration.expiresAt) })}
        </p>
      )}
      <ul
        className="stack"
        style={{ gap: 8, marginTop: 10, padding: 0, listStyle: 'none' }}
        aria-label={t('domain.listLabel', { name: tenantName })}
      >
        {group.addresses.map((a) => (
          <AddressRow key={a.id} tenantId={tenantId} address={a} t={t} />
        ))}
      </ul>
      <button
        type="button"
        className="link"
        style={{ fontSize: 12, marginTop: 10 }}
        aria-expanded={showAll}
        aria-controls={panelId}
        onClick={() => setShowAll((v) => !v)}
      >
        {showAll ? t('domain.hideAll') : t('domain.viewAll')}
      </button>
      <div id={panelId} hidden={!showAll}>
        {showAll && (
          <ActivityList tenantId={tenantId} domain={group.domain} label={t('domain.allActivity', { domain: group.unicode })} t={t} />
        )}
      </div>
    </div>
  );
}

function AddressRow({ tenantId, address: a, t }: { tenantId: string; address: TenantDomainAddress; t: T }) {
  const can = useCan();
  const manage = can('tenants.manage');
  const check = useCheckTenantAddress(tenantId);
  const reissue = useReissueTenantAddress(tenantId);
  const [removing, setRemoving] = useState(false);
  const custom = a.kind === 'custom';
  const live = custom && a.status === 'verified';
  const fixes = fixCodes(a);
  const actionError = check.error ?? reissue.error;
  return (
    <li style={{ border: '1px solid var(--bd2)', borderRadius: 10, padding: '10px 12px' }} data-testid={`address-${a.id}`}>
      <div className="hstack wrap" style={{ gap: 6, alignItems: 'center' }}>
        <span className="mono t-sm" style={{ flex: '1 1 160px', minWidth: 0, overflowWrap: 'anywhere' }}>
          {a.hostUnicode}
        </span>
        <Badge pill xs tone={a.role === 'primary' ? 'accent' : 'flat'}>
          {t(`domain.role.${a.role}`)}
        </Badge>
        <Badge pill xs tone={HEALTH_TONE[a.health]}>
          {t(`domain.health.${a.health}`)}
        </Badge>
      </div>
      <p className="t-xs muted" style={{ marginTop: 4, lineHeight: 1.5 }}>
        {[
          t(`domain.kind.${a.kind}`),
          custom ? t(`domain.status.${a.status}`) : null,
          custom ? t(`domain.ssl.${a.sslStatus}`) : null,
          custom && a.sslExpiresAt ? t('domain.sslExpires', { date: formatDate(a.sslExpiresAt) }) : null,
          // The registration of a domain registered elsewhere (RDAP), per address.
          custom && a.rdapExpiresAt
            ? t('domain.rdapExpires', {
                date: formatDate(a.rdapExpiresAt),
                registrar: a.rdapRegistrar ? t('domain.rdapRegistrar', { registrar: a.rdapRegistrar }) : '',
              })
            : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {fixes.length > 0 && (
        <p className="t-xs" style={{ marginTop: 4, color: 'var(--rFg)' }} title={fixes.join(', ')}>
          {t('domain.fixes', { codes: fixes.map((c) => fixLabel(t, c)).join(', ') })}
        </p>
      )}
      {manage && (
        <div className="hstack wrap" style={{ gap: 6, marginTop: 8 }}>
          {custom && (
            <button
              type="button"
              className="btn btn--sm"
              aria-label={t('domain.checkLabel', { host: a.hostUnicode })}
              disabled={check.isPending}
              onClick={() =>
                check.mutate(a.id, {
                  onSuccess: (res) => toast(t('domain.checked', { host: res.hostUnicode, health: t(`domain.health.${res.health}`) })),
                })
              }
            >
              {check.isPending && <Spinner />} {t('domain.check')}
            </button>
          )}
          {live && (
            <button
              type="button"
              className="btn btn--sm"
              aria-label={t('domain.reissueLabel', { host: a.hostUnicode })}
              disabled={reissue.isPending}
              onClick={() => reissue.mutate(a.id, { onSuccess: () => toast(t('domain.reissued', { domain: a.hostUnicode })) })}
            >
              {reissue.isPending && <Spinner />} {t('domain.reissue')}
            </button>
          )}
          {custom && !removing && (
            <button
              type="button"
              className="btn btn--sm btn--danger"
              aria-label={t('domain.removeLabel', { host: a.hostUnicode })}
              onClick={() => setRemoving(true)}
            >
              {t('domain.remove')}
            </button>
          )}
        </div>
      )}
      {actionError && <FormError>{errorMessage(actionError)}</FormError>}
      {manage && removing && <RemoveForm tenantId={tenantId} address={a} t={t} onClose={() => setRemoving(false)} />}
    </li>
  );
}

function RemoveForm({ tenantId, address: a, t, onClose }: { tenantId: string; address: TenantDomainAddress; t: T; onClose: () => void }) {
  const remove = useRemoveTenantAddress(tenantId);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const trimmed = reason.trim();
  const invalid = trimmed.length < REASON_MIN || trimmed.length > REASON_MAX;
  const serverField = remove.error instanceof ApiError ? remove.error.field('reason') : undefined;
  const fieldError = (touched && invalid ? t('domain.reasonError') : undefined) ?? serverField;
  const formError = remove.error && !serverField ? errorMessage(remove.error) : null;
  const titleId = useId();
  return (
    <form
      aria-labelledby={titleId}
      style={{ marginTop: 10, borderTop: '1px solid var(--bd2)', paddingTop: 10 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (invalid) return;
        remove.mutate(
          { address: a.id, reason: trimmed },
          {
            onSuccess: () => {
              toast(t('domain.removed', { host: a.hostUnicode }));
              onClose();
            },
          },
        );
      }}
    >
      <h4 id={titleId} className="t-sm t-strong" style={{ overflowWrap: 'anywhere' }}>
        {t('domain.removeTitle', { host: a.hostUnicode })}
      </h4>
      <p className="t-xs muted" style={{ marginTop: 4, lineHeight: 1.5 }}>
        {t('domain.removeIntro')}
      </p>
      <Field label={t('domain.reason')} error={fieldError} hint={t('domain.reasonHint')} style={{ marginTop: 8 }}>
        {(props) => (
          <Textarea
            {...props}
            rows={3}
            maxLength={REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            onBlur={() => setTouched(true)}
          />
        )}
      </Field>
      <FormError>{formError}</FormError>
      <div className="hstack wrap" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
        <button type="button" className="btn btn--sm" onClick={onClose}>
          {t('domain.cancel')}
        </button>
        <button type="submit" className="btn btn--sm btn--danger" disabled={remove.isPending}>
          {remove.isPending && <Spinner />} {t('domain.confirmRemove')}
        </button>
      </div>
    </form>
  );
}

function eventLine(e: TenantDomainEvent, t: T) {
  const kind = t(`domain.eventKinds.${e.kind}` as 'domain.eventKinds.live');
  const label = kind.startsWith('domain.eventKinds.') ? e.kind : kind;
  const host = typeof e.data.host === 'string' ? e.data.host : typeof e.data.to === 'string' ? e.data.to : e.domain;
  const actor = !e.actor ? t('domain.actorSystem') : e.actor.type === 'platform_user' ? t('domain.actorStaff') : t('domain.actorMember');
  return { label, host, actor };
}

function EventList({ events, t, label }: { events: TenantDomainEvent[]; t: T; label: string }) {
  return (
    <ul className="stack" style={{ gap: 6, padding: 0, margin: 0, listStyle: 'none' }} aria-label={label}>
      {events.map((e) => {
        const { label: kind, host, actor } = eventLine(e, t);
        return (
          <li key={e.id} className="t-xs" style={{ display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
              <span className="t-strong">{kind}</span> <span className="mono">{host}</span>
              <span className="muted"> · {actor}</span>
            </span>
            <time className="muted" dateTime={e.createdAt} title={e.createdAt}>
              {timeAgo(e.createdAt)}
            </time>
          </li>
        );
      })}
    </ul>
  );
}

function RecentEvents({ events, t }: { events: TenantDomainEvent[]; t: T }) {
  return (
    <div>
      <h4 className="t-xs t-strong muted" style={{ marginBottom: 6 }}>
        {t('domain.events')}
      </h4>
      {events.length === 0 ? (
        <p className="t-xs muted">{t('domain.noEvents')}</p>
      ) : (
        <EventList events={events} t={t} label={t('domain.events')} />
      )}
    </div>
  );
}

function ActivityList({ tenantId, domain, label, t }: { tenantId: string; domain: string; label: string; t: T }) {
  const q = useTenantDomainActivity(tenantId, domain, true);
  const events = q.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <div style={{ marginTop: 8 }}>
      {q.isPending ? (
        <p className="t-xs muted" role="status">
          <Spinner /> {t('domain.loading')}
        </p>
      ) : q.error && events.length === 0 ? (
        <FormError>{errorMessage(q.error)}</FormError>
      ) : events.length === 0 ? (
        <p className="t-xs muted">{t('domain.noEvents')}</p>
      ) : (
        <EventList events={events} t={t} label={label} />
      )}
      {q.hasNextPage && (
        <button
          type="button"
          className="btn btn--sm"
          style={{ marginTop: 8 }}
          disabled={q.isFetchingNextPage}
          onClick={() => void q.fetchNextPage()}
        >
          {q.isFetchingNextPage && <Spinner />} {t('domain.loadMore')}
        </button>
      )}
    </div>
  );
}
