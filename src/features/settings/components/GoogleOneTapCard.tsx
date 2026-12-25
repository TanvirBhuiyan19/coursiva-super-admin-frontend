import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, QueryState, LoadingRegion, SkText } from '@/components/ui';
import { Disclosure } from '@/components/ui/Disclosure';
import { pathOf } from '@/app/screens';
import { toast } from '@/store/ui';
import { useGoogleOneTapSetup } from '../api';
import { useT } from '../i18n';
import type { GoogleOneTapHost } from '../types';

/** Copies text, says "Copied" on the button for a moment and announces it to screen readers. */
function CopyButton({ text, label, children }: { text: string; label: string; children?: string }) {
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
      toast(t('oneTap.copyFailed'), 'error');
    }
  };
  return (
    <>
      <button type="button" className="link" style={{ fontSize: 11, whiteSpace: 'nowrap' }} aria-label={label} onClick={copy}>
        {copied ? t('oneTap.copied') : (children ?? t('oneTap.copy'))}
      </button>
      <span role="status" className="sr-only">
        {copied ? t('oneTap.copied') : ''}
      </span>
    </>
  );
}

function HostStatus({ h }: { h: GoogleOneTapHost }) {
  const t = useT();
  if (h.school && h.primary)
    return (
      <Badge tone="good" xs pill>
        {t('oneTap.primary')}
      </Badge>
    );
  return (
    <Badge tone="warn" xs pill>
      {t(h.school ? 'oneTap.notPrimary' : 'oneTap.noSchool')}
    </Badge>
  );
}

/**
 * What the platform Google OAuth client must list for One Tap: the Authorized JavaScript origins (each listed school
 * host — Google allows no wildcards; One Tap is for school sites only, the marketing site has no sign-in) and the
 * redirect URI, with each listed host's status.
 */
export function GoogleOneTapCard() {
  const t = useT();
  const q = useGoogleOneTapSetup();
  return (
    <Card title={t('oneTap.title')}>
      <p className="t-sm muted" style={{ marginTop: 0, lineHeight: 1.55 }}>
        {t('oneTap.intro')}
      </p>
      <QueryState
        query={q}
        compact
        skeleton={
          <LoadingRegion>
            <SkText lines={4} />
          </LoadingRegion>
        }
      >
        {(d) => (
          <div className="stack" style={{ gap: 14 }}>
            {!d.connected ? (
              <p className="note" style={{ margin: 0 }}>
                {t('oneTap.notConnected')}
              </p>
            ) : (
              !d.offeredToLearners && (
                <p className="note" style={{ margin: 0 }}>
                  {t('oneTap.notOffered')}
                </p>
              )
            )}
            {/* The how-to is closed by default (setup guidance opens with the arrow); the values to copy stay open. */}
            <Disclosure icon="steps" heading={3} title={t('oneTap.steps')}>
              <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12, lineHeight: 1.55 }}>
                <li>
                  {t('oneTap.step1')}{' '}
                  <Link to={`${pathOf('connections')}?section=oauth#conn-oauth_google`} className="link">
                    {t('oneTap.step1Link')}
                  </Link>
                </li>
                <li>{t('oneTap.step2')}</li>
                <li>{t('oneTap.step3')}</li>
              </ol>
            </Disclosure>
            <div>
              <div className="hstack" style={{ gap: 8, marginBottom: 4 }}>
                <h3 className="eyebrow" style={{ margin: 0, flex: 1 }}>
                  {t('oneTap.origins')}{' '}
                  <span className="faint" style={{ fontWeight: 500 }}>
                    · {t('oneTap.originsCount', { count: d.javascriptOrigins.length })}
                  </span>
                </h3>
                {d.javascriptOrigins.length > 1 && (
                  <CopyButton text={d.javascriptOrigins.join('\n')} label={t('oneTap.copyAllLabel', { count: d.javascriptOrigins.length })}>
                    {t('oneTap.copyAll')}
                  </CopyButton>
                )}
              </div>
              <ul className="plain-list stack" style={{ gap: 4 }}>
                {d.javascriptOrigins.map((origin) => (
                  <li key={origin} className="hstack" style={{ gap: 8, alignItems: 'flex-start' }}>
                    <code className="mono min0" style={{ flex: 1, fontSize: 11.5, overflowWrap: 'anywhere', lineHeight: 1.4 }}>
                      {origin}
                    </code>
                    <CopyButton text={origin} label={t('oneTap.copyOrigin', { origin })} />
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="eyebrow" style={{ margin: '0 0 4px' }}>
                {t('oneTap.redirectUri')}
              </h3>
              <div className="hstack" style={{ gap: 8, alignItems: 'flex-start' }}>
                <code className="mono min0" style={{ flex: 1, fontSize: 11.5, overflowWrap: 'anywhere', lineHeight: 1.4 }}>
                  {d.redirectUri}
                </code>
                <CopyButton text={d.redirectUri} label={t('oneTap.copyRedirect')} />
              </div>
            </div>
            <div>
              <h3 className="eyebrow" style={{ margin: '0 0 4px' }}>
                {t('oneTap.hosts')}
              </h3>
              {d.hosts.length === 0 ? (
                <p className="faint t-sm" style={{ margin: 0 }}>
                  {t('oneTap.noHosts')}
                </p>
              ) : (
                <ul className="plain-list stack" style={{ gap: 6 }}>
                  {d.hosts.map((h) => (
                    <li key={h.host} className="hstack" style={{ gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
                      <span className="mono" style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                        {h.host}
                      </span>
                      {h.school && <span className="muted">{h.school.name}</span>}
                      <HostStatus h={h} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </QueryState>
    </Card>
  );
}
