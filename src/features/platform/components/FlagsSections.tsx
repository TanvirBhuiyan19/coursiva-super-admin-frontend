import { useState } from 'react';
import { z } from 'zod';
import {
  Card,
  ConfirmDialog,
  Dot,
  Empty,
  ErrorState,
  Field,
  FormError,
  Input,
  Select,
  Spinner,
  Toggle,
  UnsavedChangesGuard,
  enterRowRef,
  SkTableRows,
} from '@/components/ui';
import { useChangeFlash } from '@/components/ui/freshRows';
import { LiveStatus } from '@/components/ui/LiveStatus';
import { useCan } from '@/features/auth/useCan';
import { cx } from '@/lib/cx';
import { liveState } from '@/lib/queryClient';
import { errorMessage } from '@/lib/api/errors';
import { timeAgo } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { applyServerErrors, useZodForm } from '@/lib/useForm';
import { toast } from '@/store/ui';
import { useFeatureFlags, usePostIncident, useResolveIncident, useSystemStatus, useUpdateFlag } from '../api';
import { useAnnouncements, useSendAnnouncement } from '@/features/announcements/api';
import { ANNOUNCEMENT_AUDIENCES } from '@/features/announcements/types';
import { t, useT } from '../i18n';
import { FLAG_ROLLOUTS, type FeatureFlag, type SystemStatus } from '../types';

/** Decorative warning glyph (not text). */
const WARN_ICON = '⚠';
const serviceTone = (status: SystemStatus['services'][number]['status']) => (status === 'Degraded' ? 'warn' : 'good');
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

// ---------- Feature flags ----------
export function FlagsCard() {
  const t = useT();
  const can = useCan();
  const flags = useFeatureFlags();
  const update = useUpdateFlag();
  const canManage = can('flags.manage');
  // A flag switches a feature for every school in its rollout at once: turning one off, or widening a live one to all
  // tenants, is confirmed by typing the flag's name first.
  const [confirming, setConfirming] = useState<{ flag: FeatureFlag; widen: boolean } | null>(null);

  const applyToggle = (f: FeatureFlag) =>
    update.mutate(
      { key: f.key, enabled: !f.enabled },
      {
        onSuccess: (n) => {
          setConfirming(null);
          toast(
            t(n.enabled ? 'flags.toastEnabled' : 'flags.toastDisabled', { name: n.name, rollout: t(`enums.rolloutPhrase.${n.rollout}`) }),
          );
        },
      },
    );
  const applyRollout = (f: FeatureFlag, rollout: FeatureFlag['rollout']) =>
    update.mutate(
      { key: f.key, rollout },
      {
        onSuccess: (n) => {
          setConfirming(null);
          toast(t('flags.toastRollout', { name: n.name, rollout: t(`enums.rolloutPhrase.${n.rollout}`) }));
        },
      },
    );
  const toggle = (f: FeatureFlag) => (f.enabled ? setConfirming({ flag: f, widen: false }) : applyToggle(f));
  const setRollout = (f: FeatureFlag, rollout: FeatureFlag['rollout']) =>
    f.enabled && rollout === 'All tenants' && f.rollout !== rollout ? setConfirming({ flag: f, widen: true }) : applyRollout(f, rollout);

  return (
    <Card title={t('flags.title')} right={!canManage && <span className="card-sub">{t('flags.viewOnly')}</span>}>
      {flags.isPending ? (
        <SkTableRows
          template="minmax(200px,1fr) auto 40px"
          rows={5}
          rowStyle={{ gap: 14, padding: '13px 0' }}
          cells={['two', { w: 120, h: 30, r: 7 }, { w: 36, h: 20, r: 10 }]}
        />
      ) : flags.error ? (
        <ErrorState compact error={flags.error} onRetry={() => void flags.refetch()} />
      ) : flags.data.length === 0 ? (
        <Empty>{t('flags.empty')}</Empty>
      ) : (
        <ul className="plain-list">
          {flags.data.map((f) => (
            <li ref={enterRowRef} key={f.key} className="row wrap" style={{ gap: 14, padding: '13px 0' }}>
              <div className="min0" style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{f.name}</div>
                <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                  {f.description}
                  {f.tenantOverrides > 0 && <span className="faint"> · {t('flags.tenantOverrides', { count: f.tenantOverrides })}</span>}
                </div>
              </div>
              <Select
                value={f.rollout}
                onChange={(v) => setRollout(f, v)}
                options={FLAG_ROLLOUTS.map((r) => [r, t(`enums.rollout.${r}`)] as const)}
                label={t('flags.rolloutLabel', { name: f.name })}
                disabled={!canManage}
                style={{ width: 'auto', padding: '6px 9px', fontSize: 12, fontWeight: 600, borderRadius: 7 }}
              />
              <Toggle on={f.enabled} onChange={() => toggle(f)} label={f.name} disabled={!canManage} />
            </li>
          ))}
        </ul>
      )}
      {confirming && (
        <ConfirmDialog
          title={t(confirming.widen ? 'flags.confirmWiden.title' : 'flags.confirmOff.title', { name: confirming.flag.name })}
          phrase={confirming.flag.name}
          confirmLabel={t(confirming.widen ? 'flags.confirmWiden.action' : 'flags.confirmOff.action')}
          tone={confirming.widen ? 'primary' : 'danger'}
          pending={update.isPending}
          onConfirm={() => (confirming.widen ? applyRollout(confirming.flag, 'All tenants') : applyToggle(confirming.flag))}
          onCancel={() => setConfirming(null)}
        >
          {confirming.widen
            ? t('flags.confirmWiden.body', { name: confirming.flag.name })
            : t('flags.confirmOff.body', { name: confirming.flag.name, rollout: t(`enums.rolloutPhrase.${confirming.flag.rollout}`) })}
          {!confirming.widen && confirming.flag.tenantOverrides > 0 && (
            <> {t('flags.confirmOff.overrides', { count: confirming.flag.tenantOverrides })}</>
          )}
        </ConfirmDialog>
      )}
    </Card>
  );
}

// ---------- System status ----------
const incidentSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, { error: () => t('incident.titleMin') })
    .max(120, { error: () => t('incident.titleMax') }),
  serviceIds: z.array(z.string()).min(1, { error: () => t('incident.servicesMin') }),
});

function IncidentForm({ status, onDone }: { status: SystemStatus; onDone: () => void }) {
  const t = useT();
  const tc = useCommonT();
  const post = usePostIncident();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useZodForm(incidentSchema, { defaultValues: { title: t('incident.titleDefault'), serviceIds: ['video'] } });
  const submit = form.handleSubmit((values) => {
    setFormError(null);
    post.mutate(values, {
      onSuccess: () => {
        toast(t('incident.posted'));
        onDone();
      },
      onError: (err) => {
        if (!applyServerErrors(form, err)) setFormError(errorMessage(err));
      },
    });
  });
  const svcError = form.formState.errors.serviceIds?.message;
  return (
    <form
      className="card card--inset"
      style={{ marginBottom: 12, marginTop: 4 }}
      onSubmit={(e) => void submit(e)}
      noValidate
      aria-label={t('incident.formLabel')}
    >
      <Field label={t('incident.titleLabel')} error={form.formState.errors.title?.message}>
        {(p) => <Input {...p} {...form.register('title')} placeholder={t('incident.titlePlaceholder')} />}
      </Field>
      <fieldset style={{ border: 0, padding: 0, margin: '12px 0 0' }} aria-describedby={svcError ? 'incident-svc-err' : undefined}>
        <legend className="field-label">{t('incident.affectedServices')}</legend>
        <div className="hstack wrap" style={{ gap: 14 }}>
          {status.services.map((s) => (
            <label key={s.id} className="hstack t-sm" style={{ gap: 6 }}>
              <input type="checkbox" className="checkbox" value={s.id} {...form.register('serviceIds')} />
              {s.name}
            </label>
          ))}
        </div>
        {svcError && (
          <div id="incident-svc-err" className="field-error" role="alert">
            {svcError}
          </div>
        )}
      </fieldset>
      <FormError>{formError}</FormError>
      <div className="hstack" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn--sm" onClick={onDone}>
          {tc('actions.cancel')}
        </button>
        <button type="submit" className="btn btn--sm btn--danger" disabled={post.isPending}>
          {post.isPending && <Spinner />} {t('incident.submit')}
        </button>
      </div>
    </form>
  );
}

/** One service. When a refresh moves its status, the row tints once so the change is noticed. */
function ServiceRow({ service: sv }: { service: SystemStatus['services'][number] }) {
  const t = useT();
  const tone = serviceTone(sv.status);
  const flash = useChangeFlash(sv.status);
  return (
    <li ref={enterRowRef} className={cx('row wrap', flash && 'fx-flash', flash)}>
      <Dot tone={tone} size={9} />
      <span style={{ fontWeight: 600, flex: 1, minWidth: 170 }}>{sv.name}</span>
      <span className="muted t-sm">{t('status.uptime', { pct: sv.uptime90d.toFixed(2) })}</span>
      <span
        className={tone === 'good' ? 'fg-good' : 'fg-warn'}
        style={{ fontSize: 11.5, fontWeight: 700, minWidth: 76, textAlign: 'right' }}
      >
        {t(`enums.serviceStatus.${sv.status}`)}
      </span>
    </li>
  );
}

/** The domain readiness checks under the services: apex IPs set, and how full the zone's redirect-rule allowance is. */
function ReadinessRows({ readiness: r }: { readiness: SystemStatus['readiness'] }) {
  const t = useT();
  const unknown = r.edgeRulesUsed === null;
  return (
    <ul className="plain-list" aria-label={t('status.readiness.title')} style={{ marginTop: 8 }}>
      <li className="row wrap">
        <Dot tone={r.apexIpsConfigured ? 'good' : 'warn'} size={9} />
        <span style={{ fontWeight: 600, flex: 1, minWidth: 170 }}>{t('status.readiness.apexIps')}</span>
        {!r.apexIpsConfigured && <span className="muted t-sm">{t('status.readiness.apexHint')}</span>}
        <span
          className={r.apexIpsConfigured ? 'fg-good' : 'fg-warn'}
          style={{ fontSize: 11.5, fontWeight: 700, minWidth: 76, textAlign: 'right' }}
        >
          {t(r.apexIpsConfigured ? 'status.readiness.yes' : 'status.readiness.no')}
        </span>
      </li>
      <li className="row wrap">
        <Dot tone={r.edgeRulesNearLimit ? 'warn' : 'good'} size={9} />
        <span style={{ fontWeight: 600, flex: 1, minWidth: 170 }}>{t('status.readiness.edgeRules')}</span>
        {r.edgeRulesNearLimit && <span className="muted t-sm">{t('status.readiness.edgeRulesNear')}</span>}
        <span
          className={r.edgeRulesNearLimit ? 'fg-warn' : 'fg-good'}
          style={{ fontSize: 11.5, fontWeight: 700, minWidth: 76, textAlign: 'right' }}
        >
          {unknown
            ? t('status.readiness.edgeRulesUnknown', { limit: r.edgeRulesLimit })
            : t('status.readiness.edgeRulesValue', { used: r.edgeRulesUsed ?? 0, limit: r.edgeRulesLimit })}
        </span>
      </li>
    </ul>
  );
}

/** System status refreshes itself every minute while its section is on screen (`live`); the status line says how fresh it is. */
export function SystemStatusCard({ visible = true }: { visible?: boolean }) {
  const t = useT();
  const can = useCan();
  const status = useSystemStatus({ visible });
  const resolve = useResolveIncident();
  const [composing, setComposing] = useState(false);
  const s = status.data;
  const canManage = can('flags.manage');

  const action =
    s && canManage ? (
      s.incident ? (
        <button
          type="button"
          className="btn btn--sm"
          disabled={resolve.isPending}
          onClick={() => resolve.mutate(undefined, { onSuccess: () => toast(t('status.resolved')) })}
        >
          {resolve.isPending && <Spinner />} {t('status.resolve')}
        </button>
      ) : (
        !composing && (
          <button type="button" className="btn btn--sm" onClick={() => setComposing(true)}>
            {t('status.post')}
          </button>
        )
      )
    ) : null;

  return (
    <Card
      id="system-status"
      title={t('status.title')}
      right={
        <div className="hstack wrap" style={{ gap: 12 }}>
          {s && <LiveStatus state={liveState(status)} updatedAt={status.dataUpdatedAt} />}
          {s && (
            <a className="link" href={s.statusPageUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>
              {t('status.publicPage')} <span aria-hidden="true">↗</span>
              <span className="sr-only">{t('status.opensInNewTab')}</span>
            </a>
          )}
          {action}
        </div>
      }
    >
      {status.isPending ? (
        <SkTableRows
          template="auto minmax(170px,1fr) auto 76px"
          rows={4}
          rowStyle={{ gap: 12 }}
          cells={[{ w: 9, h: 9, r: 5 }, '60%', 90, 64]}
        />
      ) : status.error ? (
        <ErrorState compact error={status.error} onRetry={() => void status.refetch()} />
      ) : (
        <>
          {status.data.incident && (
            <div className="callout callout--bad" role="status" style={{ marginBottom: 12, marginTop: 4, fontWeight: 600 }}>
              <span aria-hidden="true">{WARN_ICON}</span>
              <span style={{ flex: 1 }}>
                {t('status.banner', { time: timeAgo(status.data.incident.postedAt), title: lower(status.data.incident.title) })}
              </span>
            </div>
          )}
          {composing && !status.data.incident && <IncidentForm status={status.data} onDone={() => setComposing(false)} />}
          <ul className="plain-list">
            {status.data.services.map((sv) => (
              <ServiceRow key={sv.id} service={sv} />
            ))}
          </ul>
          <ReadinessRows readiness={status.data.readiness} />
        </>
      )}
    </Card>
  );
}

// ---------- Broadcast ----------
const broadcastSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, { error: () => t('broadcast.messageMin') })
    .max(200, { error: () => t('broadcast.messageMax') }),
  audience: z.enum(ANNOUNCEMENT_AUDIENCES),
});

const sbField = { border: '1px solid var(--sbB2)', background: 'var(--sbH)', color: 'var(--sbTx)', padding: '9px 12px' } as const;

export function BroadcastPanel() {
  const t = useT();
  // Banners are announcements on the Banner channel — one history, owned by the Announcements feature.
  const send = useSendAnnouncement();
  const recent = useAnnouncements({ perPage: 3 });
  const [formError, setFormError] = useState<string | null>(null);
  const form = useZodForm(broadcastSchema, { defaultValues: { message: '', audience: 'All tenants' } });
  const audience = form.watch('audience');
  const msgError = form.formState.errors.message?.message;

  const submit = form.handleSubmit((values) => {
    setFormError(null);
    send.mutate(
      { ...values, channel: 'Banner' },
      {
        onSuccess: (b) => {
          toast(t('broadcast.sent', { audience: t(`enums.audiencePhrase.${values.audience}`), count: b.recipients }));
          form.reset({ message: '', audience: values.audience });
        },
        onError: (err) => {
          if (!applyServerErrors(form, err)) setFormError(errorMessage(err));
        },
      },
    );
  });

  return (
    <section
      aria-labelledby="broadcast-title"
      style={{ background: 'var(--sb)', border: '1px solid var(--sbEdge)', borderRadius: 12, padding: 20, color: 'var(--sbTx)' }}
    >
      <h2 id="broadcast-title" className="card-title" style={{ color: 'var(--onAc)' }}>
        {t('broadcast.title')}
      </h2>
      <p style={{ fontSize: 12.5, color: 'var(--sbTx2)', margin: '3px 0 0' }}>{t('broadcast.intro')}</p>
      <form onSubmit={(e) => void submit(e)} noValidate className="hstack wrap" style={{ marginTop: 12, alignItems: 'flex-start' }}>
        <UnsavedChangesGuard when={form.formState.isDirty} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <input
            className="input"
            {...form.register('message')}
            aria-label={t('broadcast.messageLabel')}
            aria-invalid={msgError ? true : undefined}
            aria-describedby={msgError ? 'broadcast-err' : undefined}
            placeholder={t('broadcast.messagePlaceholder')}
            style={{ ...sbField, width: '100%' }}
          />
          {msgError && (
            <div id="broadcast-err" className="callout callout--bad" role="alert" style={{ marginTop: 6, padding: '6px 10px' }}>
              {msgError}
            </div>
          )}
        </div>
        <Select
          value={audience}
          onChange={(v) => form.setValue('audience', v, { shouldDirty: true })}
          options={ANNOUNCEMENT_AUDIENCES.map((a) => [a, t(`enums.audience.${a}`)] as const)}
          label={t('broadcast.audienceLabel')}
          style={{ ...sbField, width: 'auto', padding: '9px 10px' }}
        />
        <button type="submit" className="btn btn--primary" style={{ padding: '9px 16px', fontSize: 13 }} disabled={send.isPending}>
          {send.isPending && <Spinner />} {t('broadcast.send')}
        </button>
      </form>
      {formError && (
        <div role="alert" className="callout callout--bad" style={{ marginTop: 8, padding: '6px 10px' }}>
          {formError}
        </div>
      )}
      {recent.data && recent.data.data.length > 0 && (
        <div style={{ marginTop: 16, borderTop: '1px solid var(--sbB)', paddingTop: 10 }}>
          <h3 className="eyebrow" style={{ color: 'var(--sbTx2)', margin: '0 0 4px' }}>
            {t('broadcast.recentlySent')}
          </h3>
          <ul className="plain-list">
            {recent.data.data.map((b) => (
              <li key={b.id} style={{ fontSize: 12.5, padding: '6px 0', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ flex: 1, minWidth: 200, color: 'var(--sbTx)' }}>{t('broadcast.quoted', { message: b.message })}</span>
                <span style={{ color: 'var(--sbTx2)', fontSize: 11.5 }}>
                  {t(`enums.channel.${b.channel}`)} · {t(`enums.audience.${b.audience}`)} · {b.sentBy} ·{' '}
                  <time dateTime={b.sentAt}>{timeAgo(b.sentAt)}</time>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
