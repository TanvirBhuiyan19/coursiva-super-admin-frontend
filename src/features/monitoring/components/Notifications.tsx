// Settings → alert channels, notification rules and alert history (docs/api/monitoring.md → Settings → Notifications).
import { useState } from 'react';
import {
  Badge,
  Card,
  Chip,
  ChipGroup,
  ConfirmButton,
  Dot,
  Empty,
  ErrorState,
  Field,
  Input,
  Modal,
  Pagination,
  Select,
  Spinner,
  Textarea,
  Seg,
  Toggle,
} from '@/components/ui';
import { Disclosure } from '@/components/ui/Disclosure';
import { ApiError, errorMessage } from '@/lib/api/errors';
import type { Tone } from '@/lib/domain';
import { timeAgo } from '@/lib/format';
import { toast } from '@/store/ui';
import {
  useAckAlert,
  useAlertHistory,
  useChannels,
  useDeleteChannel,
  useDeleteNotificationRule,
  usePatchChannel,
  useNotificationRules,
  useRuntime,
  useSaveChannel,
  useSaveNotificationRule,
  useTestChannel,
} from '../api';
import { formatClock } from '../format';
import { SkItems } from './Sk';
import { useT } from '../i18n';
import { WHATSAPP_TEMPLATE } from '../keys';
import { localZone, zoneOptions } from '../lib';
import {
  ALERT_SEVERITIES,
  CHANNEL_KINDS,
  DEFAULT_WHATSAPP_PARAMETERS,
  MAX_WHATSAPP_PARAMETERS,
  STAFF_ROLES,
  WHATSAPP_FIELDS,
  WHATSAPP_PROVIDERS,
  type AlertDelivery,
  type AlertSeverity,
  type ChannelKind,
  type ChannelSecretKey,
  type MonitoringAlertEvent,
  type MonitoringChannel,
  type MonitoringChannelInput,
  type MonitoringChannelPatch,
  type MonitoringNotificationRule,
  type RuleMatcher,
  type StaffRoleKey,
  type WhatsAppField,
  type WhatsAppProvider,
} from '../types';
import type { HistoryFilter } from './Settings';
import { maskedSecret } from '@/lib/secretMask';

const errorsOf = (e: unknown) => (e instanceof ApiError ? e.fieldErrors : {});
const generalOf = (e: unknown) => (e instanceof ApiError && !e.isValidation ? e.message : undefined);

function GeneralError({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <div className="callout callout--bad" role="alert" style={{ marginTop: 12 }}>
      {message}
    </div>
  );
}

// ---------- channels ----------

type SecretField = keyof NonNullable<MonitoringChannelInput['secrets']>;

/** The one secret a channel kind (and WhatsApp provider) takes. */
const secretFieldOf = (kind: ChannelKind, provider: WhatsAppProvider): SecretField | null =>
  kind === 'whatsapp'
    ? provider === 'meta'
      ? 'accessToken'
      : 'authToken'
    : {
        slack: 'url' as const,
        teams: 'url' as const,
        pagerduty: 'routingKey' as const,
        webhook: 'secret' as const,
        email: null,
        telegram: 'botToken' as const,
      }[kind];
const SECRET_WIRE: Record<SecretField, ChannelSecretKey> = {
  url: 'url',
  routingKey: 'routing_key',
  secret: 'secret',
  botToken: 'bot_token',
  accessToken: 'access_token',
  authToken: 'auth_token',
};
const lines = (v: string) =>
  v
    .split(/[\n,]/)
    .map((a) => a.trim())
    .filter(Boolean);
/** The first error under `prefix.` (an indexed list's items). */
const firstIndexed = (err: Record<string, string[]>, prefix: string) =>
  Object.entries(err).find(([k]) => k.startsWith(`${prefix}.`))?.[1][0];

function ParameterList({
  value,
  onChange,
  error,
}: {
  value: WhatsAppField[];
  onChange: (v: WhatsAppField[]) => void;
  error: string | undefined;
}) {
  const t = useT();
  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const a = next[i];
    const b = next[i + d];
    if (a === undefined || b === undefined) return;
    next[i] = b;
    next[i + d] = a;
    onChange(next);
  };
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="field-label">{t('settings.channels.parameters')}</legend>
      <p className="muted t-xs" style={{ margin: '0 0 6px' }}>
        {t('settings.channels.parametersHint')}
      </p>
      <ol className="stack" style={{ gap: 6, margin: 0, paddingLeft: 22 }}>
        {value.map((p, i) => {
          const n = String(i + 1);
          return (
            <li key={i}>
              <span className="hstack wrap" style={{ gap: 6 }}>
                <Select
                  className="select"
                  label={t('settings.channels.parameterRow', { n })}
                  value={p}
                  onChange={(v) => onChange(value.map((x, j) => (j === i ? v : x)))}
                  options={WHATSAPP_FIELDS.map((f) => [f, t(`settings.channels.fields.${f}`)] as const)}
                  style={{ flex: '1 1 180px', minWidth: 0 }}
                />
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  aria-label={t('settings.channels.moveUp', { n })}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  {t('settings.channels.up')}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  aria-label={t('settings.channels.moveDown', { n })}
                  disabled={i === value.length - 1}
                  onClick={() => move(i, 1)}
                >
                  {t('settings.channels.down')}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  aria-label={t('settings.channels.removeParameter', { n })}
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                >
                  {t('settings.channels.remove')}
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      {value.length < MAX_WHATSAPP_PARAMETERS && (
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          style={{ marginTop: 6 }}
          onClick={() => onChange([...value, WHATSAPP_FIELDS.find((f) => !value.includes(f)) ?? 'alertname'])}
        >
          {t('settings.channels.addParameter')}
        </button>
      )}
      {error && (
        <div className="field-error" role="alert">
          {error}
        </div>
      )}
    </fieldset>
  );
}

function TextField({
  label,
  value,
  onChange,
  error,
  hint,
  max,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error: string | undefined;
  hint?: string;
  max: number;
}) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(p) => <Input {...p} value={value} maxLength={max} autoComplete="off" onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

function ChannelModal({ channel, onClose }: { channel: MonitoringChannel | null; onClose: () => void }) {
  const t = useT();
  const save = useSaveChannel();
  const defaultLimit = useRuntime().data?.channelMaxPerHour;
  const [kind, setKind] = useState<ChannelKind>(channel?.kind ?? 'slack');
  const [name, setName] = useState(channel?.name ?? '');
  const [enabled, setEnabled] = useState(channel?.enabled ?? true);
  const [url, setUrl] = useState(channel?.url ?? '');
  const [secret, setSecret] = useState('');
  const [roles, setRoles] = useState<StaffRoleKey[]>(channel?.roles ?? []);
  const [addresses, setAddresses] = useState((channel?.addresses ?? []).join('\n'));
  const [chatId, setChatId] = useState(channel?.chatId ?? '');
  const [threadId, setThreadId] = useState(channel?.messageThreadId != null ? String(channel.messageThreadId) : '');
  const [provider, setProvider] = useState<WhatsAppProvider>(channel?.provider ?? 'meta');
  const [phoneNumberId, setPhoneNumberId] = useState(channel?.phoneNumberId ?? '');
  const [template, setTemplate] = useState(channel?.template ?? 'coursiva_alert');
  const [language, setLanguage] = useState(channel?.language ?? 'en_US');
  const [accountSid, setAccountSid] = useState(channel?.accountSid ?? '');
  const [from, setFrom] = useState(channel?.from ?? '');
  const [contentSid, setContentSid] = useState(channel?.contentSid ?? '');
  const [recipients, setRecipients] = useState((channel?.recipients ?? []).join('\n'));
  const [parameters, setParameters] = useState<WhatsAppField[]>(
    channel?.parameters.length ? channel.parameters : [...DEFAULT_WHATSAPP_PARAMETERS],
  );
  const [maxPerHour, setMaxPerHour] = useState(String(channel?.maxPerHour ?? 0));
  const [severityPreset, setSeverityPreset] = useState<SeverityPreset>(presetOf(channel?.severities ?? ['critical', 'warning']));
  const err = errorsOf(save.error);
  const secretField = secretFieldOf(kind, provider);
  // A provider change drops the other provider's secret, so it's only "kept" while the provider stays.
  const stored =
    channel && (kind !== 'whatsapp' || channel.provider === provider)
      ? channel.secrets.find((s) => secretField && s.key === SECRET_WIRE[secretField])
      : undefined;
  const secretLabel: Record<SecretField, string> = {
    url: kind === 'slack' ? t('settings.channels.slackUrl') : t('settings.channels.teamsUrl'),
    routingKey: t('settings.channels.routingKey'),
    secret: t('settings.channels.signingSecret'),
    botToken: t('settings.channels.botToken'),
    accessToken: t('settings.channels.accessToken'),
    authToken: t('settings.channels.authToken'),
  };
  const secretHint: Partial<Record<SecretField, string>> = {
    secret: t('settings.channels.signingHint'),
    botToken: t('settings.channels.botTokenHint'),
    accessToken: t('settings.channels.accessTokenHint'),
  };

  const [touched, setTouched] = useState(false);
  const submit = () => {
    const input: MonitoringChannelInput = { name, enabled, maxPerHour: maxPerHour.trim() === '' ? 0 : Number(maxPerHour) };
    // A custom subset set elsewhere (the API) is kept as it is unless a preset is picked here.
    if (severityPreset !== 'custom') input.severities = [...SEVERITY_PRESETS[severityPreset]];
    if (!channel) input.kind = kind;
    if (kind === 'webhook') input.url = url;
    if (kind === 'email') {
      input.roles = roles;
      input.addresses = lines(addresses);
    }
    if (kind === 'telegram') {
      input.chatId = chatId.trim();
      input.messageThreadId = threadId.trim() === '' ? 0 : Number(threadId);
    }
    if (kind === 'whatsapp') {
      input.provider = provider;
      input.recipients = lines(recipients);
      input.parameters = parameters;
      if (provider === 'meta')
        Object.assign(input, { phoneNumberId: phoneNumberId.trim(), template: template.trim(), language: language.trim() });
      else Object.assign(input, { accountSid: accountSid.trim(), from: from.trim(), contentSid: contentSid.trim() });
    }
    if (secretField && secret.trim() !== '') input.secrets = { [secretField]: secret.trim() };
    save.mutate(
      { id: channel?.id ?? null, input },
      {
        onSuccess: (c) => {
          toast(channel ? t('settings.channels.updated', { name: c.name }) : t('settings.channels.created', { name: c.name }));
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      onClose={onClose}
      label={channel ? t('settings.channels.titleEdit', { name: channel.name }) : t('settings.channels.titleNew')}
      width={600}
      dirty={touched}
    >
      <form
        className="stack"
        style={{ gap: 12 }}
        noValidate
        onChange={() => setTouched(true)}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h2 className="card-title">
          {channel ? t('settings.channels.titleEdit', { name: channel.name }) : t('settings.channels.titleNew')}
        </h2>
        {!channel && (
          <Field label={t('settings.channels.kind')} error={err.kind?.[0]}>
            {(p) => (
              <Select
                id={p.id}
                className="select"
                value={kind}
                onChange={(k) => {
                  setKind(k);
                  setSecret('');
                }}
                options={CHANNEL_KINDS.map((k) => [k, t(`settings.channels.kinds.${k}`)] as const)}
              />
            )}
          </Field>
        )}
        <Field label={t('settings.channels.name')} error={err.name?.[0]}>
          {(p) => <Input {...p} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}
        </Field>
        {kind === 'whatsapp' && (
          <Field label={t('settings.channels.provider')} error={err.provider?.[0]}>
            {(p) => (
              <Select
                id={p.id}
                className="select"
                value={provider}
                onChange={(v) => {
                  setProvider(v);
                  setSecret('');
                }}
                options={WHATSAPP_PROVIDERS.map((v) => [v, t(`settings.channels.providers.${v}`)] as const)}
              />
            )}
          </Field>
        )}
        {kind === 'webhook' && (
          <Field label={t('settings.channels.webhookUrl')} error={err.url?.[0]}>
            {(p) => <Input {...p} type="url" value={url} maxLength={500} onChange={(e) => setUrl(e.target.value)} />}
          </Field>
        )}
        {kind === 'whatsapp' && provider === 'meta' && (
          <TextField
            label={t('settings.channels.phoneNumberId')}
            value={phoneNumberId}
            onChange={setPhoneNumberId}
            error={err.phoneNumberId?.[0]}
            hint={t('settings.channels.phoneNumberIdHint')}
            max={20}
          />
        )}
        {kind === 'whatsapp' && provider === 'twilio' && (
          <TextField
            label={t('settings.channels.accountSid')}
            value={accountSid}
            onChange={setAccountSid}
            error={err.accountSid?.[0]}
            max={34}
          />
        )}
        {secretField && (
          <Field
            label={secretLabel[secretField]}
            error={err[`secrets.${secretField}`]?.[0]}
            hint={stored?.configured ? t('settings.channels.secretKept') : secretHint[secretField]}
          >
            {(p) => (
              <Input
                {...p}
                type="password"
                // "new-password": browsers ignore "off" and would fill in the signed-in user's saved login here.
                autoComplete="new-password"
                data-1p-ignore
                data-lpignore="true"
                data-bwignore
                // The saved secret shows as a Stripe-style mask (a placeholder, never the value); empty keeps it.
                placeholder={stored?.configured ? maskedSecret(stored.last4) : undefined}
                value={secret}
                maxLength={500}
                onChange={(e) => setSecret(e.target.value)}
              />
            )}
          </Field>
        )}
        {kind === 'telegram' && (
          <div className="grid-2" style={{ gap: 12 }}>
            <TextField
              label={t('settings.channels.chatId')}
              value={chatId}
              onChange={setChatId}
              error={err.chatId?.[0]}
              hint={t('settings.channels.chatIdHint')}
              max={40}
            />
            <Field label={t('settings.channels.threadId')} hint={t('settings.channels.threadIdHint')} error={err.messageThreadId?.[0]}>
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={threadId}
                  onChange={(e) => setThreadId(e.target.value)}
                />
              )}
            </Field>
          </div>
        )}
        {kind === 'whatsapp' && provider === 'meta' && (
          <div className="grid-2" style={{ gap: 12 }}>
            <TextField
              label={t('settings.channels.template')}
              value={template}
              onChange={setTemplate}
              error={err.template?.[0]}
              max={512}
            />
            <TextField
              label={t('settings.channels.language')}
              value={language}
              onChange={setLanguage}
              error={err.language?.[0]}
              hint={t('settings.channels.languageHint')}
              max={10}
            />
          </div>
        )}
        {kind === 'whatsapp' && provider === 'twilio' && (
          <div className="grid-2" style={{ gap: 12 }}>
            <TextField
              label={t('settings.channels.from')}
              value={from}
              onChange={setFrom}
              error={err.from?.[0]}
              hint={t('settings.channels.fromHint')}
              max={40}
            />
            <TextField
              label={t('settings.channels.contentSid')}
              value={contentSid}
              onChange={setContentSid}
              error={err.contentSid?.[0]}
              hint={t('settings.channels.contentSidHint')}
              max={34}
            />
          </div>
        )}
        {kind === 'whatsapp' && (
          <>
            <Field
              label={t('settings.channels.recipients')}
              hint={t('settings.channels.recipientsHint')}
              error={err.recipients?.[0] ?? firstIndexed(err, 'recipients')}
            >
              {(p) => <Textarea {...p} rows={3} value={recipients} onChange={(e) => setRecipients(e.target.value)} />}
            </Field>
            <ParameterList value={parameters} onChange={setParameters} error={err.parameters?.[0] ?? firstIndexed(err, 'parameters')} />
            <Disclosure icon="message" heading={false} title={t('settings.channels.templateTitle')}>
              <p className="muted t-xs" style={{ margin: '0 0 6px' }}>
                {t('settings.channels.templateHint')}
              </p>
              <pre className="t-xs" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                {WHATSAPP_TEMPLATE}
              </pre>
            </Disclosure>
          </>
        )}
        {kind === 'email' && (
          <>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="field-label">{t('settings.channels.roles')}</legend>
              <div className="hstack wrap" style={{ gap: 6 }}>
                {STAFF_ROLES.map((r) => (
                  <Chip
                    key={r}
                    size="sm"
                    on={roles.includes(r)}
                    onClick={() => setRoles((rs) => (rs.includes(r) ? rs.filter((x) => x !== r) : [...rs, r]))}
                  >
                    {t(`settings.channels.roleNames.${r}`)}
                  </Chip>
                ))}
              </div>
              {err.roles?.[0] && (
                <div className="field-error" role="alert">
                  {err.roles[0]}
                </div>
              )}
            </fieldset>
            <Field
              label={t('settings.channels.addresses')}
              hint={t('settings.channels.addressesHint')}
              error={err.addresses?.[0] ?? firstIndexed(err, 'addresses')}
            >
              {(p) => <Textarea {...p} rows={3} value={addresses} onChange={(e) => setAddresses(e.target.value)} />}
            </Field>
          </>
        )}
        <Field
          label={t('settings.channels.maxPerHour')}
          hint={t('settings.channels.maxPerHourHint', { n: defaultLimit ?? 30 })}
          error={err.maxPerHour?.[0]}
        >
          {(p) => (
            <Input
              {...p}
              type="number"
              inputMode="numeric"
              min={0}
              max={1000}
              step={1}
              value={maxPerHour}
              onChange={(e) => setMaxPerHour(e.target.value)}
              style={{ maxWidth: 140 }}
            />
          )}
        </Field>
        <div>
          <span className="field-label" id="channel-severities-label">
            {t('settings.channels.severities')}
          </span>
          <Seg label={t('settings.channels.severities')} options={severityOptions(t)} value={severityPreset} onChange={setSeverityPreset} />
          <p className="field-hint">{t('settings.channels.severitiesHint')}</p>
          {err.severities?.[0] && <p className="field-error">{err.severities[0]}</p>}
        </div>
        <div className="hstack" style={{ gap: 8 }}>
          <Toggle on={enabled} onChange={setEnabled} label={t('settings.enabled')} />
          <span aria-hidden="true">{t('settings.enabled')}</span>
        </div>
        <GeneralError message={generalOf(save.error)} />
        <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            {t('settings.cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={save.isPending}>
            {save.isPending && <Spinner />} {t('settings.channels.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ChannelStatus({ c }: { c: MonitoringChannel }) {
  const t = useT();
  if (!c.lastStatus || !c.lastDeliveredAt) return <span className="muted t-xs">{t('settings.channels.never')}</span>;
  const ok = c.lastStatus === 'sent';
  return (
    <span className="hstack t-xs" style={{ gap: 6 }}>
      <Dot tone={ok ? 'good' : 'bad'} size={6} />
      <span style={{ overflowWrap: 'anywhere' }}>
        {ok
          ? t('settings.channels.lastSent', { time: timeAgo(c.lastDeliveredAt) })
          : t('settings.channels.lastFailed', { time: timeAgo(c.lastDeliveredAt), error: c.lastError ?? '' })}
      </span>
    </span>
  );
}

function channelDetail(c: MonitoringChannel, t: ReturnType<typeof useT>): string | null {
  switch (c.kind) {
    case 'webhook':
      return c.url;
    case 'email':
      return [...c.roles.map((r) => t(`settings.channels.roleNames.${r}`)), ...c.addresses].join(', ');
    case 'telegram':
      return [c.chatId, c.messageThreadId ? t('settings.channels.topic', { id: String(c.messageThreadId) }) : null]
        .filter(Boolean)
        .join(' · ');
    case 'whatsapp':
      return [
        c.provider ? t(`settings.channels.providers.${c.provider}`) : null,
        t('settings.channels.recipientsCount', { count: c.recipients.length }),
        c.recipients.join(', '),
      ]
        .filter(Boolean)
        .join(' · ');
    default:
      return null;
  }
}

/** The choices for which alerts a channel gets (on top of its rules): critical only, critical + warning, or all. */
const SEVERITY_PRESETS = {
  critical: ['critical'],
  critical_warning: ['critical', 'warning'],
  all: ['critical', 'warning', 'info'],
} as const satisfies Record<string, readonly AlertSeverity[]>;
type SeverityPreset = keyof typeof SEVERITY_PRESETS | 'custom';

/** The preset a channel's severities match ("custom" for another subset, set through the API). */
function presetOf(sev: readonly AlertSeverity[]): SeverityPreset {
  const key = [...sev].sort().join();
  for (const [p, v] of Object.entries(SEVERITY_PRESETS)) if ([...v].sort().join() === key) return p as SeverityPreset;
  return 'custom';
}

const severityOptions = (t: ReturnType<typeof useT>) =>
  (['critical', 'critical_warning', 'all'] as const).map((p) => [p, t(`settings.channels.presets.${p}`)] as const);

function ChannelItem({ c, canManage, onEdit }: { c: MonitoringChannel; canManage: boolean; onEdit: () => void }) {
  const t = useT();
  const test = useTestChannel();
  const del = useDeleteChannel();
  const quick = usePatchChannel();
  const detail = channelDetail(c, t);
  const preset = presetOf(c.severities);
  const apply = (patch: MonitoringChannelPatch, done: string) =>
    quick.mutate(
      { id: c.id, patch },
      {
        onSuccess: () => toast(done),
        onError: (e) => toast(errorMessage(e), 'error'),
      },
    );
  return (
    <li className="row" style={{ display: 'block', padding: '10px 0' }}>
      <div className="hstack wrap" style={{ gap: 8 }}>
        {canManage && (
          // One click: on or off at once (new alerts skip it; queued ones are dropped when they run).
          <Toggle
            on={c.enabled}
            disabled={quick.isPending}
            label={t('settings.channels.switchLabel', { name: c.name })}
            onChange={(on) =>
              apply({ enabled: on }, t(on ? 'settings.channels.switchedOn' : 'settings.channels.switchedOff', { name: c.name }))
            }
          />
        )}
        <span style={{ fontWeight: 600, opacity: c.enabled ? 1 : 0.6 }}>{c.name}</span>
        <Badge tone="flat">{t(`settings.channels.kinds.${c.kind}`)}</Badge>
        {!c.enabled && <Badge tone="warn">{t('settings.off')}</Badge>}
        {c.maxPerHour != null && <Badge tone="info">{t('settings.channels.maxPerHourBadge', { n: c.maxPerHour })}</Badge>}
        {canManage && (
          <span className="hstack wrap" style={{ gap: 6, marginLeft: 'auto' }}>
            <button
              type="button"
              className="btn btn--sm"
              aria-label={t('settings.channels.testLabel', { name: c.name })}
              disabled={test.isPending}
              onClick={() =>
                test.mutate(c.id, {
                  onSuccess: (r) =>
                    toast(
                      r.ok
                        ? t('settings.channels.testOk', { name: c.name })
                        : t('settings.channels.testFailed', { name: c.name, error: r.message }),
                      r.ok ? undefined : 'error',
                    ),
                })
              }
            >
              {test.isPending && <Spinner />} {t('settings.channels.test')}
            </button>
            <button type="button" className="btn btn--sm" aria-label={t('settings.channels.editLabel', { name: c.name })} onClick={onEdit}>
              {t('settings.edit')}
            </button>
            <ConfirmButton
              className="btn btn--sm btn--danger"
              confirmLabel={t('settings.confirmDelete')}
              pending={del.isPending}
              onConfirm={() => del.mutate(c.id, { onSuccess: () => toast(t('settings.channels.deleted', { name: c.name })) })}
            >
              {t('settings.delete')}
              <span className="sr-only">{` ${c.name}`}</span>
            </ConfirmButton>
          </span>
        )}
      </div>
      {detail && (
        <div className="muted t-xs" style={{ marginTop: 2, overflowWrap: 'anywhere' }}>
          {detail}
        </div>
      )}
      <div className="hstack wrap" style={{ gap: 10, marginTop: 6 }}>
        <span className="muted t-xs">{t('settings.channels.severitiesShort')}</span>
        {canManage ? (
          <Seg
            size="sm"
            label={t('settings.channels.severitiesLabel', { name: c.name })}
            options={severityOptions(t)}
            value={preset}
            disabled={quick.isPending}
            onChange={(p) => {
              if (p === 'custom') return;
              apply(
                { severities: [...SEVERITY_PRESETS[p]] },
                t('settings.channels.severitiesSaved', { name: c.name, what: t(`settings.channels.presets.${p}`) }),
              );
            }}
          />
        ) : (
          <Badge tone="flat">{t(`settings.channels.presets.${preset}`)}</Badge>
        )}
      </div>
      <div style={{ marginTop: 4 }}>
        <ChannelStatus c={c} />
      </div>
    </li>
  );
}

export function Channels({ canManage }: { canManage: boolean }) {
  const t = useT();
  const q = useChannels();
  const [editing, setEditing] = useState<MonitoringChannel | 'new' | null>(null);
  return (
    <Card
      id="mon-settings-channels"
      title={t('settings.channels.title')}
      sub={t('settings.channels.sub')}
      right={
        canManage && (
          <button type="button" className="btn btn--sm btn--primary" onClick={() => setEditing('new')}>
            {t('settings.channels.add')}
          </button>
        )
      }
    >
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <SkItems rows={3} />
      ) : q.data.length === 0 ? (
        <Empty>{t('settings.channels.none')}</Empty>
      ) : (
        <ul className="plain-list" aria-label={t('settings.channels.list')}>
          {q.data.map((c) => (
            <ChannelItem key={c.id} c={c} canManage={canManage} onEdit={() => setEditing(c)} />
          ))}
        </ul>
      )}
      {editing && <ChannelModal channel={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

// ---------- notification rules ----------

const REPEATS = ['0', '15', '30', '60', '240', '1440'] as const;
type Repeat = (typeof REPEATS)[number];
const toRepeat = (m: number): Repeat => ((REPEATS as readonly string[]).includes(String(m)) ? (String(m) as Repeat) : '0');

function RuleModal({
  rule,
  channels,
  onClose,
}: {
  rule: MonitoringNotificationRule | null;
  channels: MonitoringChannel[];
  onClose: () => void;
}) {
  const t = useT();
  const save = useSaveNotificationRule();
  const [name, setName] = useState(rule?.name ?? '');
  const [severities, setSeverities] = useState<AlertSeverity[]>(rule?.severities ?? ['critical', 'warning']);
  const [channelIds, setChannelIds] = useState<string[]>(rule?.channelIds ?? (channels[0] ? [channels[0].id] : []));
  const [matchers, setMatchers] = useState<RuleMatcher[]>(rule?.matchers ?? []);
  const [sendResolved, setSendResolved] = useState(rule?.sendResolved ?? true);
  const [repeat, setRepeat] = useState<Repeat>(toRepeat(rule?.repeatMinutes ?? 0));
  const [quietStart, setQuietStart] = useState(rule?.quietStart ?? '');
  const [quietEnd, setQuietEnd] = useState(rule?.quietEnd ?? '');
  const [timezone, setTimezone] = useState(rule?.timezone ?? localZone());
  const [enabled, setEnabled] = useState(rule?.enabled ?? true);
  const err = errorsOf(save.error);
  const snapshot = JSON.stringify([name, severities, channelIds, matchers, sendResolved, repeat, quietStart, quietEnd, timezone, enabled]);
  const [initialSnapshot] = useState(snapshot);
  const tzOptions = zoneOptions(timezone);
  const toggle = <V,>(list: V[], v: V) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const setM = (i: number, patch: Partial<RuleMatcher>) => setMatchers((ms) => ms.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  const submit = () =>
    save.mutate(
      {
        id: rule?.id ?? null,
        input: {
          name,
          severities,
          channelIds,
          matchers: matchers.map((m) => ({ name: m.name.trim(), value: m.value, isRegex: m.isRegex })),
          sendResolved,
          repeatMinutes: Number(repeat),
          quietStart,
          quietEnd,
          timezone,
          enabled,
        },
      },
      {
        onSuccess: (r) => {
          toast(rule ? t('settings.rules.updated', { name: r.name }) : t('settings.rules.created', { name: r.name }));
          onClose();
        },
      },
    );

  const title = rule ? t('settings.rules.titleEdit', { name: rule.name }) : t('settings.rules.titleNew');
  return (
    <Modal onClose={onClose} label={title} width={620} dirty={snapshot !== initialSnapshot}>
      <form
        className="stack"
        style={{ gap: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h2 className="card-title">{title}</h2>
        <Field label={t('settings.channels.name')} error={err.name?.[0]}>
          {(p) => <Input {...p} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field-label">{t('settings.rules.severities')}</legend>
          <div className="hstack wrap" style={{ gap: 6 }}>
            {ALERT_SEVERITIES.map((s) => (
              <Chip key={s} size="sm" on={severities.includes(s)} onClick={() => setSeverities((l) => toggle(l, s))}>
                {t(`settings.rules.severity.${s}`)}
              </Chip>
            ))}
          </div>
          {err.severities?.[0] && (
            <div className="field-error" role="alert">
              {err.severities[0]}
            </div>
          )}
        </fieldset>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field-label">{t('settings.rules.channels')}</legend>
          <div className="hstack wrap" style={{ gap: 6 }}>
            {channels.map((c) => (
              <Chip key={c.id} size="sm" on={channelIds.includes(c.id)} onClick={() => setChannelIds((l) => toggle(l, c.id))}>
                {c.name}
              </Chip>
            ))}
          </div>
          {err.channelIds?.[0] && (
            <div className="field-error" role="alert">
              {err.channelIds[0]}
            </div>
          )}
        </fieldset>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field-label">{t('settings.rules.matchers')}</legend>
          <ul className="stack plain-list" style={{ gap: 6 }}>
            {matchers.map((m, i) => {
              const n = String(i + 1);
              const e = err[`matchers.${i}.name`]?.[0] ?? err[`matchers.${i}.value`]?.[0];
              return (
                <li key={i} className="hstack wrap" style={{ gap: 6 }}>
                  <Input
                    aria-label={t('settings.rules.matcherNameRow', { n })}
                    placeholder={t('settings.rules.matcherName')}
                    value={m.name}
                    onChange={(ev) => setM(i, { name: ev.target.value })}
                    style={{ flex: '1 1 110px', minWidth: 0 }}
                  />
                  <Input
                    aria-label={t('settings.rules.matcherValueRow', { n })}
                    placeholder={t('settings.rules.matcherValue')}
                    value={m.value}
                    onChange={(ev) => setM(i, { value: ev.target.value })}
                    style={{ flex: '2 1 160px', minWidth: 0 }}
                  />
                  <span className="hstack" style={{ gap: 4 }}>
                    <Toggle on={m.isRegex} onChange={(on) => setM(i, { isRegex: on })} label={t('settings.rules.regexRow', { n })} />
                    <span className="t-xs" aria-hidden="true">
                      {t('settings.rules.regex')}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    aria-label={t('settings.rules.removeMatcher', { n })}
                    onClick={() => setMatchers((ms) => ms.filter((_, j) => j !== i))}
                  >
                    {t('settings.delete')}
                  </button>
                  {e && (
                    <div className="field-error" role="alert" style={{ flexBasis: '100%' }}>
                      {e}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {matchers.length < 10 && (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              style={{ marginTop: 6 }}
              onClick={() => setMatchers((ms) => [...ms, { name: 'component', value: '', isRegex: false }])}
            >
              {t('settings.rules.addMatcher')}
            </button>
          )}
        </fieldset>
        <div className="grid-2" style={{ gap: 12 }}>
          <Field label={t('settings.rules.repeat')} error={err.repeatMinutes?.[0]}>
            {(p) => (
              <Select
                id={p.id}
                className="select"
                value={repeat}
                onChange={setRepeat}
                options={REPEATS.map((r) => [r, t(`settings.rules.repeats.${r}`)] as const)}
              />
            )}
          </Field>
          <div className="hstack" style={{ gap: 8, alignSelf: 'end', paddingBottom: 6 }}>
            <Toggle on={sendResolved} onChange={setSendResolved} label={t('settings.rules.sendResolved')} />
            <span aria-hidden="true">{t('settings.rules.sendResolved')}</span>
          </div>
        </div>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field-label">{t('settings.rules.quiet')}</legend>
          <p className="muted t-xs" style={{ margin: '0 0 6px' }}>
            {t('settings.rules.quietHint')}
          </p>
          <div className="grid-3" style={{ gap: 12 }}>
            <Field label={t('settings.rules.quietStart')} error={err.quietStart?.[0]}>
              {(p) => <Input {...p} type="time" value={quietStart} onChange={(e) => setQuietStart(e.target.value)} />}
            </Field>
            <Field label={t('settings.rules.quietEnd')} error={err.quietEnd?.[0]}>
              {(p) => <Input {...p} type="time" value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)} />}
            </Field>
            <Field label={t('settings.rules.timezone')} error={err.timezone?.[0]}>
              {(p) => <Select id={p.id} className="select" value={timezone} onChange={setTimezone} options={tzOptions} />}
            </Field>
          </div>
        </fieldset>
        <div className="hstack" style={{ gap: 8 }}>
          <Toggle on={enabled} onChange={setEnabled} label={t('settings.enabled')} />
          <span aria-hidden="true">{t('settings.enabled')}</span>
        </div>
        <GeneralError message={generalOf(save.error)} />
        <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            {t('settings.cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={save.isPending}>
            {save.isPending && <Spinner />} {t('settings.rules.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RuleItem({
  r,
  channels,
  canManage,
  onEdit,
}: {
  r: MonitoringNotificationRule;
  channels: MonitoringChannel[];
  canManage: boolean;
  onEdit: () => void;
}) {
  const t = useT();
  const del = useDeleteNotificationRule();
  const names = r.channelIds.map((id) => channels.find((c) => c.id === id)?.name ?? id).join(', ');
  const facts = [
    t('settings.rules.to', { channels: names }),
    r.matchers.length > 0
      ? t('settings.rules.labelsSummary', {
          matchers: r.matchers.map((m) => `${m.name}${m.isRegex ? '=~' : '='}"${m.value}"`).join(', '),
        })
      : null,
    r.sendResolved ? t('settings.rules.resolvedToo') : null,
    r.repeatMinutes > 0 ? t('settings.rules.repeatSummary', { every: t(`settings.rules.repeats.${toRepeat(r.repeatMinutes)}`) }) : null,
    r.quietStart && r.quietEnd ? t('settings.rules.quietSummary', { start: r.quietStart, end: r.quietEnd, tz: r.timezone }) : null,
  ].filter(Boolean);
  return (
    <li className="row" style={{ display: 'block', padding: '10px 0' }}>
      <div className="hstack wrap" style={{ gap: 8 }}>
        <span style={{ fontWeight: 600 }}>{r.name}</span>
        {r.severities.map((s) => (
          <Badge key={s} tone={s === 'critical' ? 'bad' : s === 'warning' ? 'warn' : 'info'}>
            {t(`settings.rules.severity.${s}`)}
          </Badge>
        ))}
        {!r.enabled && <Badge tone="warn">{t('settings.off')}</Badge>}
        {canManage && (
          <span className="hstack" style={{ gap: 6, marginLeft: 'auto' }}>
            <button type="button" className="btn btn--sm" aria-label={t('settings.rules.editLabel', { name: r.name })} onClick={onEdit}>
              {t('settings.edit')}
            </button>
            <ConfirmButton
              className="btn btn--sm btn--danger"
              confirmLabel={t('settings.confirmDelete')}
              pending={del.isPending}
              onConfirm={() => del.mutate(r.id, { onSuccess: () => toast(t('settings.rules.deleted', { name: r.name })) })}
            >
              {t('settings.delete')}
              <span className="sr-only">{` ${r.name}`}</span>
            </ConfirmButton>
          </span>
        )}
      </div>
      <div className="muted t-xs" style={{ marginTop: 2, overflowWrap: 'anywhere' }}>
        {facts.join(' · ')}
      </div>
    </li>
  );
}

export function NotificationRules({ canManage }: { canManage: boolean }) {
  const t = useT();
  const q = useNotificationRules();
  const ch = useChannels();
  const [editing, setEditing] = useState<MonitoringNotificationRule | 'new' | null>(null);
  const channels = ch.data ?? [];
  return (
    <Card
      id="mon-settings-rules"
      title={t('settings.rules.title')}
      sub={t('settings.rules.sub')}
      right={
        canManage && (
          <button
            type="button"
            className="btn btn--sm btn--primary"
            disabled={channels.length === 0}
            title={channels.length === 0 ? t('settings.rules.needChannel') : undefined}
            onClick={() => setEditing('new')}
          >
            {t('settings.rules.add')}
          </button>
        )
      }
    >
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <SkItems rows={2} />
      ) : q.data.length === 0 ? (
        <Empty>{t('settings.rules.none')}</Empty>
      ) : (
        <ul className="plain-list" aria-label={t('settings.rules.list')}>
          {q.data.map((r) => (
            <RuleItem key={r.id} r={r} channels={channels} canManage={canManage} onEdit={() => setEditing(r)} />
          ))}
        </ul>
      )}
      {editing && <RuleModal rule={editing === 'new' ? null : editing} channels={channels} onClose={() => setEditing(null)} />}
    </Card>
  );
}

// ---------- alert history ----------

const DELIVERY_TONE: Record<AlertDelivery['status'], Tone> = {
  queued: 'info',
  held: 'warn',
  grouped: 'info',
  folded: 'warn',
  sent: 'good',
  failed: 'bad',
  skipped: 'flat',
  suppressed: 'flat',
};
const SEV_TONE = (s: string): Tone => (s === 'critical' ? 'bad' : s === 'warning' ? 'warn' : s === 'info' ? 'info' : 'flat');
const HISTORY_STATUSES = ['all', 'firing', 'resolved'] as const;
const HISTORY_SEVERITIES = ['all', 'critical', 'warning', 'info'] as const;

function EventItem({ e, canManage }: { e: MonitoringAlertEvent; canManage: boolean }) {
  const t = useT();
  const ack = useAckAlert();
  const [open, setOpen] = useState(false);
  const canAck = canManage && e.status === 'firing' && !e.ackedAt;
  const facts = [
    e.ackedAt
      ? {
          key: 'ack',
          text: t('settings.history.acked', { name: e.ackedByName ?? t('settings.history.someone'), time: timeAgo(e.ackedAt) }),
          at: e.ackedAt,
        }
      : null,
    e.escalatedAt ? { key: 'esc', text: t('settings.history.escalated', { time: timeAgo(e.escalatedAt) }), at: e.escalatedAt } : null,
  ].filter((f) => f !== null);
  return (
    <li className="row" style={{ display: 'block', padding: '10px 0' }}>
      <div className="hstack wrap" style={{ gap: 8 }}>
        <Dot tone={e.status === 'firing' ? SEV_TONE(e.severity) : 'good'} size={8} />
        <span style={{ fontWeight: 600 }}>{e.alertname}</span>
        <Badge tone={e.status === 'firing' ? SEV_TONE(e.severity) : 'good'}>{t(`settings.history.statuses.${e.status}`)}</Badge>
        {e.severity && <Badge tone="flat">{e.severity}</Badge>}
        {e.component && <code className="t-xs">{e.component}</code>}
        <span className="hstack" style={{ gap: 8, marginLeft: 'auto' }}>
          <span className="muted t-xs" title={formatClock(e.receivedAt)}>
            {t('settings.history.received', { time: timeAgo(e.receivedAt) })}
          </span>
          {canAck && (
            <button
              type="button"
              className="btn btn--sm"
              aria-label={t('settings.history.ackLabel', { name: e.alertname })}
              disabled={ack.isPending}
              onClick={() => ack.mutate(e.id, { onSuccess: (r) => toast(t('settings.history.ackDone', { name: r.alertname })) })}
            >
              {ack.isPending && <Spinner />} {t('settings.history.ack')}
            </button>
          )}
        </span>
      </div>
      {e.summary && <div style={{ marginTop: 4 }}>{e.summary}</div>}
      {facts.length > 0 && (
        <div className="hstack wrap muted t-xs" style={{ gap: 12, marginTop: 4 }}>
          {facts.map((f) => (
            <span key={f.key} title={formatClock(f.at)}>
              {f.text}
            </span>
          ))}
        </div>
      )}
      <div style={{ marginTop: 6 }}>
        {e.deliveries.length === 0 ? (
          <span className="muted t-xs">{t('settings.history.noDelivery')}</span>
        ) : (
          <ul className="plain-list hstack wrap" aria-label={t('settings.history.deliveries')} style={{ gap: 6 }}>
            {e.deliveries.map((d, i) => (
              <li key={i}>
                <Badge
                  tone={DELIVERY_TONE[d.status]}
                  title={[t('settings.history.attempts', { count: d.attempts }), d.error ?? ''].filter(Boolean).join(' · ')}
                >
                  {d.channelName || t('settings.history.deletedChannel')}: {t(`settings.history.deliveryStatus.${d.status}`)}
                  {(d.status === 'held' || d.status === 'grouped') && d.heldUntil
                    ? ` ${t('settings.history.heldUntil', { time: formatClock(d.heldUntil, false) })}`
                    : ''}
                </Badge>
                {d.status === 'failed' && d.error && (
                  <span className="muted t-xs" style={{ marginLeft: 6 }}>
                    {d.error}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ marginTop: 4, padding: '2px 0' }}
      >
        {t('settings.history.labels')}
      </button>
      {open && (
        <ul className="plain-list hstack wrap" style={{ gap: 6, marginTop: 4 }}>
          {e.labels.map((l) => (
            <li key={l.name}>
              <code className="t-xs">
                {l.name}={l.value}
              </code>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function AlertHistory({
  filter,
  onFilter,
  canManage,
}: {
  filter: HistoryFilter;
  onFilter: (patch: Partial<HistoryFilter>) => void;
  canManage: boolean;
}) {
  const t = useT();
  const status = (HISTORY_STATUSES as readonly string[]).includes(filter.status)
    ? (filter.status as (typeof HISTORY_STATUSES)[number])
    : 'all';
  const severity = (HISTORY_SEVERITIES as readonly string[]).includes(filter.severity)
    ? (filter.severity as (typeof HISTORY_SEVERITIES)[number])
    : 'all';
  const q = useAlertHistory(status === 'all' ? '' : status, severity === 'all' ? '' : severity, filter.page);
  const filtered = status !== 'all' || severity !== 'all';
  return (
    <Card id="mon-settings-history" title={t('settings.history.title')} sub={t('settings.history.sub')}>
      <div className="toolbar">
        <div className="toolbar-group">
          <ChipGroup
            label={t('settings.history.status')}
            caption={t('settings.history.statusCaption')}
            value={status}
            onChange={(v) => onFilter({ status: v === 'all' ? '' : v, page: 1 })}
            options={HISTORY_STATUSES.map((s) => [s, t(`settings.history.statuses.${s}`)] as const)}
          />
          <ChipGroup
            label={t('settings.history.severity')}
            caption={t('settings.history.severityCaption')}
            value={severity}
            onChange={(v) => onFilter({ severity: v === 'all' ? '' : v, page: 1 })}
            options={HISTORY_SEVERITIES.map((s) => [s, t(`settings.history.severities.${s}`)] as const)}
          />
        </div>
      </div>
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <SkItems rows={4} />
      ) : q.data.data.length === 0 ? (
        <Empty>{filtered ? t('settings.history.noneFiltered') : t('settings.history.none')}</Empty>
      ) : (
        <>
          <ul className="plain-list" aria-label={t('settings.history.list')}>
            {q.data.data.map((e) => (
              <EventItem key={e.id} e={e} canManage={canManage} />
            ))}
          </ul>
          <Pagination meta={q.data.meta} onPage={(p) => onFilter({ page: p })} noun={t('settings.history.noun')} />
        </>
      )}
    </Card>
  );
}
