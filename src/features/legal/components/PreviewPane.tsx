// Live preview (debounced `POST /legal/preview`) in the public pages' look, and the checklist of variables that have
// no value (with where to fix each) or aren't variables at all.
import { Link } from 'react-router-dom';
import { Badge, Card, ErrorState, LoadingRegion, SkText, Spinner } from '@/components/ui';
import { useDebounced } from '@/lib/useDebounced';
import { useLegalPreview } from '../api';
import { useT } from '../i18n';
import type { LegalPreviewInput, LegalScope, LegalSection, LegalVariable } from '../types';
import { LegalDocView } from './LegalDocView';
import { settingHref } from './links';

/** How long typing pauses before the preview re-renders. */
export const PREVIEW_DEBOUNCE_MS = 600;

const profileAnchor = (key: string) => `/website/legal?section=details#legal-profile-${key.replace(/[._]/g, '-')}`;

function FixLink({ v, scope }: { v: LegalVariable; scope: LegalScope }) {
  const t = useT();
  if (scope === 'template') return <span className="t-xs muted">{t('checklist.schoolSets')}</span>;
  if (v.editable)
    return (
      <Link to={profileAnchor(v.key)} className="link t-xs" aria-label={t('checklist.fixProfileLabel', { label: v.label })}>
        {t('checklist.fixProfile')}
      </Link>
    );
  if (v.setting)
    return (
      <Link to={settingHref(v.setting)} className="link t-xs" aria-label={t('checklist.fixSettingLabel', { label: v.label })}>
        {t('checklist.fixSetting')}
      </Link>
    );
  return <span className="t-xs muted">{t('checklist.from', { source: v.source })}</span>;
}

export function PreviewPane({
  scope,
  docKey,
  title,
  sections,
}: {
  scope: LegalScope;
  docKey: string;
  title: string;
  sections: LegalSection[];
}) {
  const t = useT();
  // Debounced as a string: a new object every render would restart the timer for ever.
  const payload = useDebounced(JSON.stringify({ scope, key: docKey, title, sections }), PREVIEW_DEBOUNCE_MS);
  const q = useLegalPreview(JSON.parse(payload) as LegalPreviewInput);
  const missing = q.data?.variables.filter((v) => v.missing) ?? [];
  const unknown = q.data?.unknown ?? [];
  const label = t('preview.title');
  return (
    <>
      <Card
        id="legal-checklist"
        title={t('checklist.title')}
        right={
          q.data && missing.length + unknown.length === 0 ? (
            <Badge tone="good">{t('checklist.allSet')}</Badge>
          ) : q.data ? (
            <Badge tone="warn">{t('checklist.count', { count: missing.length + unknown.length })}</Badge>
          ) : undefined
        }
        style={{ padding: '14px 18px' }}
      >
        {q.isPending ? (
          <LoadingRegion>
            <SkText lines={2} />
          </LoadingRegion>
        ) : missing.length + unknown.length === 0 ? (
          <p className="t-sm muted" style={{ margin: 0 }}>
            {t('checklist.none')}
          </p>
        ) : (
          <ul className="plain-list" aria-label={t('checklist.title')}>
            {missing.map((v) => (
              <li key={v.key} className="row wrap t-sm" style={{ gap: 8, padding: '6px 0' }}>
                <Badge tone="warn">{t('checklist.missing')}</Badge>
                <div className="min0" style={{ flex: 1 }}>
                  <span className="t-strong">{v.label}</span> <code className="t-xs faint">{`{{${v.key}}}`}</code>
                  {v.fallback && <div className="t-xs muted">{t('checklist.fallback', { value: v.fallback })}</div>}
                </div>
                <FixLink v={v} scope={scope} />
              </li>
            ))}
            {unknown.map((k) => (
              <li key={k} className="row wrap t-sm" style={{ gap: 8, padding: '6px 0' }}>
                <Badge tone="bad">{t('checklist.unknown')}</Badge>
                <div className="min0" style={{ flex: 1 }}>
                  <code className="t-xs">{`{{${k}}}`}</code>
                  <div className="t-xs muted">{t('checklist.unknownHint')}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card
        id="legal-preview"
        title={label}
        right={q.isFetching ? <Spinner /> : undefined}
        sub={t('preview.sub')}
        style={{ padding: '14px 18px' }}
      >
        {q.error ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />
        ) : !q.data ? (
          <LoadingRegion>
            <SkText lines={10} />
          </LoadingRegion>
        ) : (
          <div aria-busy={q.isFetching} style={{ maxHeight: '75vh', overflowY: 'auto' }}>
            <LegalDocView title={q.data.title} sections={q.data.sections} label={label} />
          </div>
        )}
      </Card>
    </>
  );
}
