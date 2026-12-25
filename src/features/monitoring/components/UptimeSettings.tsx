// Settings → uptime checks (served to Prometheus as http_sd targets) and maintenance windows (Alertmanager silences).
import { useState } from 'react';
import {
  Badge,
  Card,
  Chip,
  ConfirmButton,
  Dot,
  Empty,
  ErrorState,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
  Textarea,
  Toggle,
} from '@/components/ui';
import { ApiError } from '@/lib/api/errors';
import type { Tone } from '@/lib/domain';
import { toast } from '@/store/ui';
import {
  useCancelMaintenance,
  useCreateMaintenance,
  useDeleteUptimeCheck,
  useMaintenance,
  useSaveUptimeCheck,
  useUptimeChecks,
} from '../api';
import { formatClock, formatValue } from '../format';
import { SkDataTable, SkItems } from './Sk';
import { useT } from '../i18n';
import { U } from '../keys';
import { localZone, zoneOptions } from '../lib';
import {
  CHECK_INTERVALS,
  CHECK_MODULES,
  MAINTENANCE_SCOPES,
  type CheckInterval,
  type CheckModule,
  type MaintenanceScope,
  type MonitoringMaintenance,
  type MonitoringUptimeCheck,
} from '../types';
import { useMonitoringView } from '../view';
import { DataTable } from './Table';

const errorsOf = (e: unknown) => (e instanceof ApiError ? e.fieldErrors : {});
const generalOf = (e: unknown) => (e instanceof ApiError && !e.isValidation ? e.message : undefined);

// ---------- uptime checks ----------

function CheckModal({ check, onClose }: { check: MonitoringUptimeCheck | null; onClose: () => void }) {
  const t = useT();
  const save = useSaveUptimeCheck();
  const [name, setName] = useState(check?.name ?? '');
  const [url, setUrl] = useState(check?.url ?? 'https://');
  const [module, setModule] = useState<CheckModule>(check?.module ?? 'http_2xx');
  const [interval, setInterval] = useState<CheckInterval>(check?.interval ?? '1m');
  const [component, setComponent] = useState(check?.component ?? 'probe');
  const [enabled, setEnabled] = useState(check?.enabled ?? true);
  const snapshot = JSON.stringify([name, url, module, interval, component, enabled]);
  const [initialSnapshot] = useState(snapshot);
  const err = errorsOf(save.error);
  const general = generalOf(save.error);
  const title = check ? t('settings.checks.titleEdit', { name: check.name }) : t('settings.checks.titleNew');
  const submit = () =>
    save.mutate(
      { id: check?.id ?? null, input: { name: name.trim(), url: url.trim(), module, interval, component: component.trim(), enabled } },
      {
        onSuccess: (c) => {
          toast(check ? t('settings.checks.updated', { name: c.name }) : t('settings.checks.created', { name: c.name }));
          onClose();
        },
      },
    );
  return (
    <Modal onClose={onClose} label={title} width={560} dirty={snapshot !== initialSnapshot}>
      <form
        className="stack"
        style={{ gap: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h2 className="card-title">{title}</h2>
        <Field label={t('settings.checks.name')} hint={t('settings.checks.nameHint')} error={err.name?.[0]}>
          {(p) => <Input {...p} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label={t('settings.checks.module')} error={err.module?.[0]}>
          {(p) => (
            <Select
              id={p.id}
              className="select"
              value={module}
              onChange={setModule}
              options={CHECK_MODULES.map((m) => [m, t(`settings.checks.modules.${m}`)] as const)}
            />
          )}
        </Field>
        <Field label={t('settings.checks.url')} hint={t('settings.checks.urlHint')} error={err.url?.[0]}>
          {(p) => <Input {...p} value={url} maxLength={500} onChange={(e) => setUrl(e.target.value)} />}
        </Field>
        <div className="grid-2" style={{ gap: 12 }}>
          <Field label={t('settings.checks.interval')} error={err.interval?.[0]}>
            {(p) => (
              <Select
                id={p.id}
                className="select"
                value={interval}
                onChange={setInterval}
                options={CHECK_INTERVALS.map((i) => [i, t(`settings.checks.intervals.${i}`)] as const)}
              />
            )}
          </Field>
          <Field label={t('settings.checks.component')} hint={t('settings.checks.componentHint')} error={err.component?.[0]}>
            {(p) => <Input {...p} value={component} maxLength={40} onChange={(e) => setComponent(e.target.value)} />}
          </Field>
        </div>
        <div className="hstack" style={{ gap: 8 }}>
          <Toggle on={enabled} onChange={setEnabled} label={t('settings.enabled')} />
          <span aria-hidden="true">{t('settings.enabled')}</span>
        </div>
        {general && (
          <div className="callout callout--bad" role="alert">
            {general}
          </div>
        )}
        <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            {t('settings.cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={save.isPending}>
            {save.isPending && <Spinner />} {t('settings.checks.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function LiveStatus({ c }: { c: MonitoringUptimeCheck }) {
  const t = useT();
  const s = c.status;
  const [tone, label]: [Tone, string] = !c.enabled
    ? ['flat', t('settings.checks.live.off')]
    : !s?.discovered
      ? ['flat', t('settings.checks.live.notDiscovered')]
      : s.up === null
        ? ['info', t('settings.checks.live.pending')]
        : s.up
          ? ['good', t('settings.checks.live.up')]
          : ['bad', t('settings.checks.live.down')];
  const facts = [
    s?.httpStatus != null && s.httpStatus > 0 ? t('settings.checks.httpStatus', { status: String(s.httpStatus) }) : null,
    s?.durationSeconds != null ? formatValue(s.durationSeconds, U.s) : null,
    s?.tlsDays != null ? t('settings.checks.tlsDays', { count: Math.floor(s.tlsDays) }) : null,
  ].filter(Boolean);
  return (
    <span className="stack" style={{ gap: 2 }}>
      <span className="hstack" style={{ gap: 6 }}>
        <Dot tone={tone} size={7} />
        {label}
      </span>
      {facts.length > 0 && <span className="muted t-xs">{facts.join(' · ')}</span>}
    </span>
  );
}

function CheckActions({ c, onEdit }: { c: MonitoringUptimeCheck; onEdit: () => void }) {
  const t = useT();
  const del = useDeleteUptimeCheck();
  return (
    <span className="hstack" style={{ gap: 6, justifyContent: 'flex-end' }}>
      <button type="button" className="btn btn--sm" aria-label={t('settings.checks.editLabel', { name: c.name })} onClick={onEdit}>
        {t('settings.edit')}
      </button>
      <ConfirmButton
        className="btn btn--sm btn--danger"
        confirmLabel={t('settings.confirmDelete')}
        pending={del.isPending}
        onConfirm={() => del.mutate(c.id, { onSuccess: () => toast(t('settings.checks.deleted', { name: c.name })) })}
      >
        {t('settings.delete')}
        <span className="sr-only">{` ${c.name}`}</span>
      </ConfirmButton>
    </span>
  );
}

export function UptimeChecks({ canManage }: { canManage: boolean }) {
  const t = useT();
  const view = useMonitoringView();
  const q = useUptimeChecks(view.auto);
  const [editing, setEditing] = useState<MonitoringUptimeCheck | 'new' | null>(null);
  const d = q.data;
  return (
    <Card
      id="mon-settings-checks"
      title={t('settings.checks.title')}
      sub={t('settings.checks.sub')}
      right={
        canManage && (
          <button type="button" className="btn btn--sm btn--primary" onClick={() => setEditing('new')}>
            {t('settings.checks.add')}
          </button>
        )
      }
    >
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !d ? (
        <SkDataTable
          widths={['minmax(0, 1.1fr)', 'minmax(0, 2fr)', 'minmax(0, 1.1fr)', '80px', 'minmax(0, 1.4fr)', ...(canManage ? ['150px'] : [])]}
          min={720}
          rows={3}
          cells={['two', '85%', '70%', 40, '70%', ...(canManage ? [{ w: 130, h: 33, r: 8 }] : [])]}
        />
      ) : d.checks.length === 0 ? (
        <Empty>{t('settings.checks.none')}</Empty>
      ) : (
        <>
          {d.liveStatus !== 'ok' && d.message && (
            <div className="callout callout--warn" role="status" style={{ marginBottom: 8 }}>
              {d.message}
            </div>
          )}
          <DataTable
            label={t('settings.checks.list')}
            min={720}
            columns={[
              { label: t('settings.checks.name'), width: 'minmax(0, 1.1fr)' },
              { label: t('settings.checks.url'), width: 'minmax(0, 2fr)' },
              { label: t('settings.checks.module'), width: 'minmax(0, 1.1fr)' },
              { label: t('settings.checks.interval'), width: '80px' },
              { label: t('settings.checks.status'), width: 'minmax(0, 1.4fr)' },
              ...(canManage ? [{ label: '', width: '150px' }] : []),
            ]}
            rows={d.checks.map((c) => ({
              key: c.id,
              cells: [
                <span key="n" className="stack" style={{ gap: 2 }}>
                  <span style={{ fontWeight: 600 }}>{c.name}</span>
                  <code className="t-xs muted">{c.component}</code>
                </span>,
                <span key="u" style={{ overflowWrap: 'anywhere' }}>
                  {c.url}
                </span>,
                t(`settings.checks.modules.${c.module}`),
                c.interval,
                <LiveStatus key="s" c={c} />,
                ...(canManage ? [<CheckActions key="a" c={c} onEdit={() => setEditing(c)} />] : []),
              ],
            }))}
          />
        </>
      )}
      {editing && <CheckModal check={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

// ---------- maintenance windows ----------

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
type DayKey = `${(typeof WEEKDAYS)[number]}`;
/** An ISO weekday (1 = Monday … 7 = Sunday) as its message key. */
const dayKey = (d: number) => String(d) as DayKey;

/** A datetime-local value (the viewer's zone) for a Date. */
const localInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const soonMs = () => Math.ceil(Date.now() / 300_000) * 300_000 + 300_000;
const toIso = (local: string) => {
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? local : d.toISOString();
};

function MaintenanceModal({ checks, onClose }: { checks: MonitoringUptimeCheck[]; onClose: () => void }) {
  const t = useT();
  const create = useCreateMaintenance();
  // The next round 5 minutes (+5), for an hour: computed once, when the form opens.
  const [startsAt, setStartsAt] = useState(() => localInput(new Date(soonMs())));
  const [endsAt, setEndsAt] = useState(() => localInput(new Date(soonMs() + 3_600_000)));
  const [scope, setScope] = useState<MaintenanceScope>('all');
  const [components, setComponents] = useState('');
  const [checkIds, setCheckIds] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [weekly, setWeekly] = useState(false);
  const [days, setDays] = useState<number[]>([]);
  const [startTime, setStartTime] = useState('02:00');
  const [duration, setDuration] = useState('60');
  const [timezone, setTimezone] = useState(localZone);
  const err = errorsOf(create.error);
  const general = generalOf(create.error);
  const tz = localZone();
  const submit = () =>
    create.mutate(
      {
        ...(weekly
          ? {
              recurrence: {
                days: [...days].sort((a, b) => a - b),
                start: startTime,
                durationMinutes: duration.trim() === '' ? 0 : Number(duration),
                timezone,
              },
            }
          : { startsAt: toIso(startsAt), endsAt: toIso(endsAt) }),
        scope,
        components:
          scope === 'components'
            ? components
                .split(',')
                .map((c) => c.trim())
                .filter(Boolean)
            : [],
        checkIds: scope === 'checks' ? checkIds : [],
        comment: comment.trim(),
      },
      {
        onSuccess: (w) => {
          toast(
            w.recurrence
              ? t('settings.maintenance.createdRecurring')
              : t('settings.maintenance.created', { start: formatClock(w.startsAt, false), end: formatClock(w.endsAt, false) }),
          );
          onClose();
        },
      },
    );
  return (
    <Modal
      onClose={onClose}
      label={t('settings.maintenance.schedule')}
      width={560}
      dirty={comment.trim() !== '' || components.trim() !== '' || scope !== 'all' || checkIds.length > 0 || weekly || days.length > 0}
    >
      <form
        className="stack"
        style={{ gap: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h2 className="card-title">{t('settings.maintenance.schedule')}</h2>
        <div className="hstack" style={{ gap: 8 }}>
          <Toggle on={weekly} onChange={setWeekly} label={t('settings.maintenance.repeats')} />
          <span aria-hidden="true">{t('settings.maintenance.repeats')}</span>
        </div>
        {weekly ? (
          <>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="field-label">{t('settings.maintenance.days')}</legend>
              <div className="hstack wrap" style={{ gap: 6 }}>
                {WEEKDAYS.map((d) => (
                  <Chip
                    key={d}
                    size="sm"
                    on={days.includes(d)}
                    onClick={() => setDays((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d]))}
                  >
                    {t(`settings.maintenance.dayNames.${dayKey(d)}`)}
                  </Chip>
                ))}
              </div>
              {err['recurrence.days']?.[0] && (
                <div className="field-error" role="alert">
                  {err['recurrence.days'][0]}
                </div>
              )}
            </fieldset>
            <div className="grid-3" style={{ gap: 12 }}>
              <Field label={t('settings.maintenance.startTime')} error={err['recurrence.start']?.[0]}>
                {(p) => <Input {...p} type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />}
              </Field>
              <Field
                label={t('settings.maintenance.duration')}
                hint={t('settings.maintenance.durationHint')}
                error={err['recurrence.durationMinutes']?.[0]}
              >
                {(p) => (
                  <Input
                    {...p}
                    type="number"
                    inputMode="numeric"
                    min={5}
                    max={1440}
                    step={5}
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                  />
                )}
              </Field>
              <Field label={t('settings.maintenance.timezone')} error={err['recurrence.timezone']?.[0]}>
                {(p) => <Select id={p.id} className="select" value={timezone} onChange={setTimezone} options={zoneOptions(timezone)} />}
              </Field>
            </div>
          </>
        ) : (
          <>
            <div className="grid-2" style={{ gap: 12 }}>
              <Field label={t('settings.maintenance.starts')} error={err.startsAt?.[0]}>
                {(p) => <Input {...p} type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />}
              </Field>
              <Field label={t('settings.maintenance.ends')} error={err.endsAt?.[0]}>
                {(p) => <Input {...p} type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />}
              </Field>
            </div>
            <p className="muted t-xs" style={{ margin: 0 }}>
              {t('settings.maintenance.timesNote', { tz })}
            </p>
          </>
        )}
        <Field label={t('settings.maintenance.scope')} error={err.scope?.[0]}>
          {(p) => (
            <Select
              id={p.id}
              className="select"
              value={scope}
              onChange={setScope}
              options={MAINTENANCE_SCOPES.map((s) => [s, t(`settings.maintenance.scopes.${s}`)] as const)}
            />
          )}
        </Field>
        {scope === 'components' && (
          <Field label={t('settings.maintenance.components')} hint={t('settings.maintenance.componentsHint')} error={err.components?.[0]}>
            {(p) => <Input {...p} value={components} onChange={(e) => setComponents(e.target.value)} />}
          </Field>
        )}
        {scope === 'checks' && (
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="field-label">{t('settings.maintenance.checks')}</legend>
            {checks.length === 0 ? (
              <p className="muted t-sm">{t('settings.maintenance.noChecks')}</p>
            ) : (
              <div className="hstack wrap" style={{ gap: 6 }}>
                {checks.map((c) => (
                  <Chip
                    key={c.id}
                    size="sm"
                    on={checkIds.includes(c.id)}
                    onClick={() => setCheckIds((ids) => (ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id]))}
                  >
                    {c.name}
                  </Chip>
                ))}
              </div>
            )}
            {err.checkIds?.[0] && (
              <div className="field-error" role="alert">
                {err.checkIds[0]}
              </div>
            )}
          </fieldset>
        )}
        <Field label={t('settings.maintenance.comment')} error={err.comment?.[0]}>
          {(p) => <Textarea {...p} rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />}
        </Field>
        {general && (
          <div className="callout callout--bad" role="alert">
            {general}
          </div>
        )}
        <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            {t('settings.cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={create.isPending}>
            {create.isPending && <Spinner />} {t('settings.maintenance.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

const STATE_TONE: Record<MonitoringMaintenance['state'], Tone> = { upcoming: 'info', active: 'warn', ended: 'flat', cancelled: 'flat' };

function WindowItem({ w, checks, canManage }: { w: MonitoringMaintenance; checks: MonitoringUptimeCheck[]; canManage: boolean }) {
  const t = useT();
  const cancel = useCancelMaintenance();
  const what =
    w.scope === 'all'
      ? t('settings.maintenance.scopes.all')
      : w.scope === 'components'
        ? w.components.join(', ')
        : w.checkIds.map((id) => checks.find((c) => c.id === id)?.name ?? id).join(', ');
  const live = w.state === 'upcoming' || w.state === 'active';
  return (
    <li className="row" style={{ display: 'block', padding: '10px 0' }}>
      <div className="hstack wrap" style={{ gap: 8 }}>
        <Badge tone={STATE_TONE[w.state]}>{t(`settings.maintenance.state.${w.state}`)}</Badge>
        {w.recurrence && <Badge tone="info">{t('settings.maintenance.weekly')}</Badge>}
        <span style={{ fontWeight: 600 }}>{w.comment}</span>
        {canManage && live && (
          <span style={{ marginLeft: 'auto' }}>
            <ConfirmButton
              className="btn btn--sm btn--danger"
              confirmLabel={t('settings.maintenance.confirmCancel')}
              pending={cancel.isPending}
              onConfirm={() => cancel.mutate(w.id, { onSuccess: () => toast(t('settings.maintenance.cancelled')) })}
            >
              {t('settings.maintenance.cancelWindow')}
              <span className="sr-only">{` ${w.comment}`}</span>
            </ConfirmButton>
          </span>
        )}
      </div>
      <div className="muted t-xs" style={{ marginTop: 2, overflowWrap: 'anywhere' }}>
        {[
          w.recurrence
            ? t('settings.maintenance.recurrence', {
                days: w.recurrence.days.map((d) => t(`settings.maintenance.dayNames.${dayKey(d)}`)).join(', '),
                start: w.recurrence.start,
                minutes: w.recurrence.durationMinutes,
                tz: w.recurrence.timezone,
              })
            : t('settings.maintenance.window', { start: formatClock(w.startsAt, false), end: formatClock(w.endsAt, false) }),
          w.recurrence && w.nextOccurrenceAt ? t('settings.maintenance.next', { time: formatClock(w.nextOccurrenceAt, false) }) : null,
          t('settings.maintenance.covers', { what }),
          w.createdByName ? t('settings.maintenance.by', { name: w.createdByName }) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </div>
    </li>
  );
}

export function Maintenance({ canManage }: { canManage: boolean }) {
  const t = useT();
  const q = useMaintenance();
  const checks = useUptimeChecks().data?.checks ?? [];
  const [open, setOpen] = useState(false);
  return (
    <Card
      id="mon-settings-maintenance"
      title={t('settings.maintenance.title')}
      sub={t('settings.maintenance.sub')}
      right={
        canManage && (
          <button type="button" className="btn btn--sm btn--primary" onClick={() => setOpen(true)}>
            {t('settings.maintenance.schedule')}
          </button>
        )
      }
    >
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <SkItems rows={2} />
      ) : q.data.length === 0 ? (
        <Empty>{t('settings.maintenance.none')}</Empty>
      ) : (
        <ul className="plain-list" aria-label={t('settings.maintenance.list')}>
          {q.data.map((w) => (
            <WindowItem key={w.id} w={w} checks={checks} canManage={canManage} />
          ))}
        </ul>
      )}
      {open && <MaintenanceModal checks={checks} onClose={() => setOpen(false)} />}
    </Card>
  );
}
