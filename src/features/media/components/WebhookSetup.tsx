import { useEffect, useRef, useState } from 'react';
import { Disclosure, type DisclosureStatus } from '@/components/ui/Disclosure';
import type { Tone } from '@/lib/domain';
import { timeAgo, toneFg } from '@/lib/format';
import { toast } from '@/store/ui';
import { useT } from '../i18n';
import type { ConnectionWebhook } from '../types';

const SUBHEAD = { margin: '0 0 2px', fontSize: 10.5, fontWeight: 400 } as const;

/** Copies text, says "Copied" on the button for a moment and announces it to screen readers. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      toast(t('webhook.copyFailed'), 'error');
    }
  };
  return (
    <>
      <button
        type="button"
        className="link"
        style={{ fontSize: 10.5, whiteSpace: 'nowrap', minHeight: 24, minWidth: 24, padding: '0 2px' }}
        aria-label={label}
        onClick={copy}
      >
        {copied ? t('webhook.copied') : t('webhook.copy')}
      </button>
      <span role="status" className="sr-only">
        {copied ? t('webhook.copied') : ''}
      </span>
    </>
  );
}

function statusOf(w: ConnectionWebhook, t: ReturnType<typeof useT>): { tone: Tone; text: string } {
  if (w.automatic)
    return w.status === 'set'
      ? { tone: 'good', text: t('webhook.status.registered') }
      : { tone: 'warn', text: t('webhook.status.notRegistered') };
  switch (w.status) {
    case 'set':
      return { tone: 'good', text: t('webhook.status.set') };
    case 'set_env':
      return { tone: 'good', text: t('webhook.status.setEnv') };
    case 'optional':
      return { tone: 'flat', text: t('webhook.status.optional') };
    default:
      return { tone: 'bad', text: t('webhook.status.missing') };
  }
}

const RANK: Record<Tone, number> = { bad: 4, warn: 3, info: 2, flat: 1, accent: 1, good: 0 };

/** The closed row's one status line: each distinct status once, in the worst webhook's tone; one healthy webhook adds its last delivery. */
function summaryOf(webhooks: ConnectionWebhook[], deliveries: boolean, t: ReturnType<typeof useT>): DisclosureStatus {
  const all = webhooks.map((w) => statusOf(w, t));
  const tone = all.reduce<Tone>((worst, s) => (RANK[s.tone] > RANK[worst] ? s.tone : worst), 'good');
  const texts = all.map((s) => s.text).filter((x, i, xs) => xs.indexOf(x) === i);
  const only = webhooks.length === 1 ? webhooks[0] : undefined;
  if (only?.lastDeliveryAt && deliveries && tone === 'good') texts.push(t('webhook.lastDelivery', { ago: timeAgo(only.lastDeliveryAt) }));
  return { tone, text: texts.join(' · ') };
}

interface OneProps {
  w: ConnectionWebhook;
  name: string;
  titled: boolean;
  /** The card's own field keys: a secret field among them is "paste into"; another is named where it is entered. */
  fieldKeys: readonly string[];
  deliveries: boolean;
}

function OneWebhook({ w, name, titled, fieldKeys, deliveries }: OneProps) {
  const t = useT();
  const status = statusOf(w, t);
  return (
    <div className="stack" style={{ gap: 7, minWidth: 0 }} aria-label={titled ? w.label : undefined} role={titled ? 'group' : undefined}>
      {titled && <div style={{ fontWeight: 700, fontSize: 11.5 }}>{w.label}</div>}
      <div className="hstack" style={{ gap: 6, flexWrap: 'wrap' }}>
        {/* One webhook: its badge is on the disclosure row. Several: each says its own here. */}
        {titled && (
          <span className="hstack" style={{ gap: 6, fontSize: 11, fontWeight: 600, color: toneFg(status.tone) }}>
            <span className={`dot dot-${status.tone}`} aria-hidden="true" />
            {status.text}
          </span>
        )}
        {w.lastDeliveryAt ? (
          <span className="faint" style={{ fontSize: 10.5 }}>
            {t('webhook.lastDelivery', { ago: timeAgo(w.lastDeliveryAt) })}
          </span>
        ) : (
          deliveries &&
          w.status !== 'missing' && (
            <span className="faint" style={{ fontSize: 10.5 }}>
              {t('webhook.noDelivery')}
            </span>
          )
        )}
      </div>
      {w.optional && w.status === 'optional' && w.optionalNote && (
        <div className="faint" style={{ fontSize: 10.5, lineHeight: 1.45 }}>
          {w.optionalNote}
        </div>
      )}
      <div>
        <div className="faint" style={{ fontSize: 10.5, marginBottom: 2 }}>
          {t('webhook.url')}
        </div>
        <div className="hstack" style={{ gap: 8, alignItems: 'flex-start' }}>
          <code className="mono min0" style={{ flex: 1, fontSize: 11, overflowWrap: 'anywhere', lineHeight: 1.4 }}>
            {w.url}
          </code>
          <CopyButton text={w.url} label={t('webhook.copyUrl', { label: `${name} ${w.label}` })} />
        </div>
      </div>
      {w.notes.length > 0 && (
        <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 10px', fontSize: 11 }}>
          {w.notes.map((n) => (
            <div key={n.label} style={{ display: 'contents' }}>
              <dt className="faint">{n.label}</dt>
              <dd style={{ margin: 0, fontWeight: 600, overflowWrap: 'anywhere' }}>{n.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {w.events.length > 0 ? (
        <div>
          <div className="hstack" style={{ gap: 8 }}>
            <span className="faint" style={{ fontSize: 10.5, flex: 1 }}>
              {t('webhook.events', { count: w.events.length })}
            </span>
            <CopyButton
              text={w.events.join('\n')}
              label={t('webhook.copyEvents', { count: w.events.length, label: `${name} ${w.label}` })}
            />
          </div>
          <ul className="plain-list hstack" style={{ flexWrap: 'wrap', gap: 4, marginTop: 3 }}>
            {w.events.map((e) => (
              <li key={e} className="mono" style={{ fontSize: 10.5, background: 'var(--pg2)', borderRadius: 5, padding: '1px 6px' }}>
                {e}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="faint" style={{ fontSize: 10.5 }}>
          {t('webhook.noEvents')}
        </div>
      )}
      <div style={{ fontSize: 11, lineHeight: 1.45 }}>
        {w.automatic
          ? t('webhook.automatic')
          : w.secretField &&
            w.secretFieldLabel &&
            t(fieldKeys.includes(w.secretField) ? 'webhook.secretInto' : 'webhook.secretWhere', { field: w.secretFieldLabel })}
        <span className="faint"> {w.authNote}</span>
      </div>
      {w.steps.length > 0 && (
        <div>
          <h5 className="faint" style={SUBHEAD}>
            {t('webhook.steps')}
          </h5>
          <ol style={{ margin: 0, paddingLeft: 18, fontSize: 11, lineHeight: 1.5 }}>
            {w.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
      )}
      <a
        className="link"
        style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', minHeight: 24, alignSelf: 'flex-start' }}
        href={w.setupUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('webhook.openLabel', { name: `${name} ${w.label}` })}
      >
        {t('webhook.open')}
      </a>
    </div>
  );
}

/**
 * The webhooks a connection receives, with everything needed to create them at the provider: the URL and events to
 * copy, the scope and API version, where the signing secret goes, and whether it is set. Shown whether or not the
 * connection is connected; several webhooks (Stripe's platform and Connect endpoints) are listed separately.
 * Closed by default behind a disclosure; its row keeps the status badges (e.g. "No secret: webhook deliveries are
 * refused") visible, so a problem is seen without opening it.
 */
export function WebhookSetup({
  webhooks,
  name,
  fieldKeys,
  deliveries = true,
}: {
  webhooks: ConnectionWebhook[];
  name: string;
  fieldKeys: readonly string[];
  /** Whether the server reports last deliveries (the console does). */
  deliveries?: boolean;
}) {
  const t = useT();
  if (webhooks.length === 0) return null;
  const titled = webhooks.length > 1;
  const summary = summaryOf(webhooks, deliveries, t);
  return (
    <div role="group" aria-label={t('webhook.region', { name })}>
      <Disclosure heading={4} icon="webhook" title={t('webhook.heading', { count: webhooks.length })} status={summary}>
        <div className="stack" style={{ gap: 12 }}>
          {webhooks.map((w, i) => (
            <div key={w.id} style={i > 0 ? { paddingTop: 10, borderTop: '1px dashed var(--bd2)' } : undefined}>
              <OneWebhook w={w} name={name} titled={titled} fieldKeys={fieldKeys} deliveries={deliveries} />
            </div>
          ))}
        </div>
      </Disclosure>
    </div>
  );
}
