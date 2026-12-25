// Video & storage → Storage → Image delivery (docs/api/settings.md → Image delivery): the image CDN that resizes stored WebP
// masters for srcsets. Cloudflare Image Transformations is the default, Bunny Optimizer the backup/scale option. The
// provider, host and switch are edited as a draft; Save and Verify need a recently confirmed password (423 → the
// shell's prompt, retried once by the API client). Verify checks the draft provider and host without saving.
// With Bunny, a write-only API key (cache purges) is pasted here: the API only says whether one is stored
// (`has_bunny_api_key`), so a stored key shows as "Key saved" with Replace, and is never displayed or prefilled.
import { useEffect, useId, useRef, useState } from 'react';
import {
  Badge,
  Card,
  Field,
  FormError,
  Input,
  LoadingRegion,
  QueryState,
  Seg,
  Select,
  SkForm,
  Spinner,
  ToggleRow,
  UnsavedChangesGuard,
} from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { toast } from '@/store/ui';
import { useImageDelivery, useUpdateImageDelivery, useVerifyImageDelivery } from '../api';
import { useT } from '../i18n';
import type { ImageDelivery, ImageDeliveryProvider, ImageDeliveryVerify } from '../types';
import { isBucketEndpoint, isDeliveryHost } from '../validation';

const DEFAULT_QUALITY = 80;
const QUALITIES = [60, 65, 70, 75, 80, 85, 90] as const;

export function ImageDeliveryCard() {
  const t = useT();
  const q = useImageDelivery();
  return (
    <Card title={t('imageDelivery.title')} id="setting-image-delivery" right={q.data ? <DeliveryStatus saved={q.data} /> : undefined}>
      <p className="muted t-sm" style={{ margin: '0 0 16px', maxWidth: '72ch', lineHeight: 1.55 }}>
        {t('imageDelivery.intro')}
      </p>
      <QueryState
        query={q}
        compact
        skeleton={
          <LoadingRegion label={t('imageDelivery.loading')}>
            <SkForm groups={1} fields={3} />
          </LoadingRegion>
        }
      >
        {(data) => (
          <DeliveryForm key={`${data.provider}|${data.host ?? ''}|${data.enabled}|${data.quality}|${data.hasBunnyApiKey}`} saved={data} />
        )}
      </QueryState>
    </Card>
  );
}

/** The saved state at a glance: live (on with a host) through which CDN, or off. */
function DeliveryStatus({ saved }: { saved: ImageDelivery }) {
  const t = useT();
  const live = saved.enabled && saved.host != null;
  const name = saved.provider === 'bunny' ? t('imageDelivery.bunny') : t('imageDelivery.cloudflare');
  return (
    <Badge pill tone={live ? 'good' : 'flat'}>
      {live ? t('imageDelivery.statusLive', { provider: name }) : t('imageDelivery.statusOff')}
    </Badge>
  );
}

/** What one resized request looks like with the draft settings (display only; the API builds the real srcsets). */
const exampleUrl = (provider: ImageDeliveryProvider, host: string, quality: number) => {
  const key = 'schools/{school}/img/{id}.webp';
  return provider === 'bunny'
    ? `https://${host}/${key}?width=800&quality=${quality}&format=webp`
    : `https://${host}/cdn-cgi/image/width=800,quality=${quality},format=webp,fit=scale-down/${key}`;
};

const PANEL = { border: '1px solid var(--bd2)', borderRadius: 12, padding: '12px 14px', background: 'var(--pg2)' } as const;

function DeliveryForm({ saved }: { saved: ImageDelivery }) {
  const t = useT();
  const manage = useCan()('platform.manage');
  const update = useUpdateImageDelivery();
  const verify = useVerifyImageDelivery();
  const [provider, setProvider] = useState<ImageDeliveryProvider>(saved.provider);
  const [host, setHost] = useState(saved.host ?? '');
  const [enabled, setEnabled] = useState(saved.enabled);
  const [quality, setQuality] = useState(saved.quality);
  const [hostError, setHostError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<ImageDeliveryVerify | null>(null);
  const [bunnyKey, setBunnyKey] = useState('');
  const [keyError, setKeyError] = useState<string | null>(null);
  // A stored key shows as "Key saved"; Replace opens an empty field (the key is write-only, never prefilled).
  const [replacingKey, setReplacingKey] = useState(false);
  const keyLabelId = useId();
  const exampleId = useId();
  const keyInput = useRef<HTMLInputElement>(null);
  // Replace swaps its own button for the field: move focus there so keyboard users land where they paste.
  useEffect(() => {
    if (replacingKey) keyInput.current?.focus();
  }, [replacingKey]);

  const cleanHost = host.trim().toLowerCase();
  const cleanKey = provider === 'bunny' ? bunnyKey.trim() : '';
  const dirty =
    provider !== saved.provider ||
    cleanHost !== (saved.host ?? '') ||
    enabled !== saved.enabled ||
    quality !== saved.quality ||
    cleanKey !== '';
  const resetKey = () => {
    setBunnyKey('');
    setKeyError(null);
    setReplacingKey(false);
  };
  const checkHost = () => {
    const invalid = cleanHost !== '' && !isDeliveryHost(cleanHost);
    const bucket = !invalid && cleanHost !== '' && isBucketEndpoint(cleanHost);
    setHostError(invalid ? t('imageDelivery.hostInvalid') : bucket ? t('imageDelivery.hostBucket') : null);
    return !invalid && !bucket;
  };
  const fail = (err: unknown, fallback: string) => {
    if (err instanceof ApiError && err.field('host')) setHostError(err.field('host') ?? null);
    else if (err instanceof ApiError && err.field('bunnyApiKey')) setKeyError(err.field('bunnyApiKey') ?? null);
    else setFormError(errorMessage(err) || fallback);
  };

  const save = () => {
    setFormError(null);
    if (!checkHost()) return;
    update.mutate(
      { provider, host: cleanHost === '' ? null : cleanHost, enabled, quality, ...(cleanKey !== '' ? { bunnyApiKey: cleanKey } : {}) },
      {
        onSuccess: () => {
          // A replaced key leaves the form's remount key unchanged: clear the field and show "Key saved" again.
          resetKey();
          toast(t('imageDelivery.saved'));
        },
        onError: (err) => fail(err, t('imageDelivery.saveFailed')),
      },
    );
  };
  const runVerify = () => {
    setFormError(null);
    setResult(null);
    if (cleanHost === '' || !checkHost()) {
      if (cleanHost === '') setHostError(t('imageDelivery.hostHint'));
      return;
    }
    verify.mutate({ provider, host: cleanHost }, { onSuccess: setResult, onError: (err) => fail(err, t('imageDelivery.verifyFailed')) });
  };

  return (
    <>
      <UnsavedChangesGuard when={manage && dirty && !update.isPending} />
      {saved.production && !saved.enabled && (
        <div className="callout callout--warn" role="alert" style={{ marginBottom: 12 }}>
          {t('imageDelivery.offInProduction')}
        </div>
      )}
      <div className="vstack" style={{ gap: 18 }}>
        <div>
          <div className="field-label" aria-hidden="true">
            {t('imageDelivery.provider')}
          </div>
          <div style={{ maxWidth: 360 }}>
            <Seg<ImageDeliveryProvider>
              label={t('imageDelivery.provider')}
              options={[
                ['cloudflare', t('imageDelivery.cloudflare')],
                ['bunny', t('imageDelivery.bunny')],
              ]}
              value={provider}
              disabled={!manage}
              onChange={(v) => {
                setProvider(v);
                setResult(null);
              }}
            />
          </div>
          <p className="t-xs muted" style={{ margin: '8px 0 6px' }}>
            {provider === 'bunny' ? t('imageDelivery.bunnySub') : t('imageDelivery.cloudflareSub')}
          </p>
        </div>
        <div className="hstack" style={{ gap: 14, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '2 1 320px', minWidth: 0 }}>
            <Field label={t('imageDelivery.host')} hint={t('imageDelivery.hostHint')} error={hostError ?? undefined}>
              {(p) => (
                <Input
                  {...p}
                  value={host}
                  disabled={!manage}
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t('imageDelivery.hostPlaceholder')}
                  onChange={(e) => {
                    setHost(e.target.value);
                    setHostError(null);
                    setResult(null);
                  }}
                  onBlur={checkHost}
                />
              )}
            </Field>
          </div>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <Field label={t('imageDelivery.quality')} hint={t('imageDelivery.qualityHint')}>
              {(p) => (
                <Select
                  id={p.id}
                  value={String(quality)}
                  disabled={!manage}
                  onChange={(v) => setQuality(Number(v))}
                  options={(QUALITIES.some((q) => q === quality) ? [...QUALITIES] : [...QUALITIES, quality].sort((a, b) => a - b)).map(
                    (q) =>
                      [
                        String(q),
                        q === DEFAULT_QUALITY ? t('imageDelivery.qualityRecommended', { q }) : t('imageDelivery.qualityOption', { q }),
                      ] as const,
                  )}
                  style={{ width: '100%' }}
                />
              )}
            </Field>
          </div>
        </div>
        {provider === 'bunny' &&
          (saved.hasBunnyApiKey && !replacingKey ? (
            <div>
              <div className="field-label" id={keyLabelId}>
                {t('imageDelivery.bunnyKey')}
              </div>
              <div className="hstack" style={{ gap: 8, flexWrap: 'wrap' }} role="group" aria-labelledby={keyLabelId}>
                <Badge tone="good" xs>
                  {t('imageDelivery.bunnyKeySaved')}
                </Badge>
                <span className="t-sm muted" style={{ marginRight: 'auto' }}>
                  {t('imageDelivery.bunnyKeySavedSub')}
                </span>
                {manage && (
                  <button type="button" className="btn btn--sm" onClick={() => setReplacingKey(true)}>
                    {t('imageDelivery.bunnyKeyReplace')}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <Field label={t('imageDelivery.bunnyKey')} hint={t('imageDelivery.bunnyKeyHint')} error={keyError ?? undefined}>
              {(p) => (
                <div className="hstack" style={{ gap: 8 }}>
                  <Input
                    {...p}
                    ref={keyInput}
                    type="password"
                    // "new-password": browsers ignore "off" and would fill in the signed-in user's saved login here.
                    autoComplete="new-password"
                    data-1p-ignore
                    data-lpignore="true"
                    data-bwignore
                    spellCheck={false}
                    maxLength={200}
                    value={bunnyKey}
                    disabled={!manage}
                    style={{ flex: 1 }}
                    onChange={(e) => {
                      setBunnyKey(e.target.value);
                      setKeyError(null);
                    }}
                  />
                  {replacingKey && (
                    <button type="button" className="btn btn--sm" onClick={resetKey}>
                      {t('imageDelivery.bunnyKeyKeep')}
                    </button>
                  )}
                </div>
              )}
            </Field>
          ))}
        {cleanHost !== '' && isDeliveryHost(cleanHost) && (
          <div>
            <div className="field-label" id={exampleId}>
              {t('imageDelivery.example')}
            </div>
            <code
              className="mono"
              aria-labelledby={exampleId}
              style={{ ...PANEL, display: 'block', fontSize: 12, lineHeight: 1.6, overflowWrap: 'anywhere', color: 'var(--tx2)' }}
            >
              {exampleUrl(provider, cleanHost, quality)}
            </code>
            <p className="t-xs muted" style={{ margin: '6px 0 0' }}>
              {t('imageDelivery.exampleHint')}
            </p>
          </div>
        )}
        <div style={PANEL}>
          <ToggleRow
            label={t('imageDelivery.enabled')}
            sub={t('imageDelivery.enabledSub')}
            on={enabled}
            disabled={!manage}
            onChange={setEnabled}
          />
        </div>
      </div>

      <div aria-live="polite" style={{ marginTop: 12 }}>
        {verify.isPending && (
          <p className="t-sm muted hstack" style={{ gap: 6, margin: 0 }}>
            <Spinner /> {t('imageDelivery.verifying')}
          </p>
        )}
        {result &&
          (result.ok ? (
            <div className="callout" role="status">
              <Badge tone="good" xs>
                {t('imageDelivery.verifiedBadge')}
              </Badge>
              <span>{t('imageDelivery.verifiedOk')}</span>
            </div>
          ) : (
            <div className="callout callout--bad" role="status">
              <span>
                <strong>{t('imageDelivery.verifiedFail')}</strong> {result.reason}
              </span>
            </div>
          ))}
      </div>
      <FormError>{formError}</FormError>

      {manage ? (
        <div
          className="hstack"
          style={{ gap: 8, marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--bd2)', justifyContent: 'flex-end', flexWrap: 'wrap' }}
        >
          <span className="t-xs muted" style={{ marginRight: 'auto' }}>
            {t('imageDelivery.verifyHint')}
          </span>
          <button type="button" className="btn btn--sm" onClick={runVerify} disabled={verify.isPending}>
            {verify.isPending && <Spinner />} {t('imageDelivery.verify')}
          </button>
          {dirty && (
            <>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => {
                  setProvider(saved.provider);
                  setHost(saved.host ?? '');
                  setEnabled(saved.enabled);
                  setQuality(saved.quality);
                  setHostError(null);
                  resetKey();
                }}
              >
                {t('imageDelivery.discard')}
              </button>
              <button type="button" className="btn btn--sm btn--primary" onClick={save} disabled={update.isPending}>
                {update.isPending && <Spinner />} {t('imageDelivery.save')}
              </button>
            </>
          )}
        </div>
      ) : (
        <p className="note" style={{ marginTop: 12 }}>
          {t('imageDelivery.readOnly')}
        </p>
      )}
    </>
  );
}
