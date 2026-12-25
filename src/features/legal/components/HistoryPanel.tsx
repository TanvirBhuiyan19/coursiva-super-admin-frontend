// Version history: every published version (live / scheduled / archived) with its author and change summary; view any
// version as rendered today, and compare any two (or a version with the text being edited) word by word.
import { useId, useState } from 'react';
import { Badge, Card, Drawer, ErrorState, LoadingRegion, Modal, SkText, Toggle } from '@/components/ui';
import type { Tone } from '@/lib/domain';
import { formatDate, formatDateTime } from '@/lib/format';
import { useLegalVersion } from '../api';
import { useT } from '../i18n';
import type { LegalScope, LegalSection, LegalVersionState, LegalVersionSummary } from '../types';
import { DiffView } from './DiffView';
import { LegalDocView } from './LegalDocView';

const STATE_TONE: Record<LegalVersionState, Tone> = { live: 'good', scheduled: 'info', archived: 'flat' };
/** The text in the editor, as a compare option. */
const CURRENT = 'current';

interface Props {
  scope: LegalScope;
  docKey: string;
  history: readonly LegalVersionSummary[];
  /** The editor's text (draft and unsaved changes). */
  current: { title: string; sections: readonly LegalSection[] };
}

function VersionModal({ scope, docKey, n, onClose }: { scope: LegalScope; docKey: string; n: number; onClose: () => void }) {
  const t = useT();
  const q = useLegalVersion(scope, docKey, n);
  const label = t('history.viewTitle', { n });
  return (
    <Modal onClose={onClose} label={label} width={820} top>
      <div className="hstack" style={{ gap: 10, marginBottom: 10 }}>
        <h2 className="modal-title" style={{ flex: 1 }}>
          {label}
        </h2>
        <button type="button" className="btn btn--sm" onClick={onClose}>
          {t('history.close')}
        </button>
      </div>
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />
      ) : q.isPending ? (
        <LoadingRegion>
          <SkText lines={8} />
        </LoadingRegion>
      ) : (
        <>
          <p className="t-xs muted" style={{ margin: '0 0 12px' }}>
            {t('history.viewNote')}
          </p>
          <div style={{ maxHeight: '65vh', overflowY: 'auto' }}>
            <LegalDocView title={q.data.rendered.title} sections={q.data.rendered.sections} label={label} />
          </div>
        </>
      )}
    </Modal>
  );
}

function CompareDrawer({
  scope,
  docKey,
  from,
  to,
  current,
  onClose,
  nameOf,
}: {
  scope: LegalScope;
  docKey: string;
  from: string;
  to: string;
  current: Props['current'];
  onClose: () => void;
  nameOf: (v: string) => string;
}) {
  const t = useT();
  const [showSame, setShowSame] = useState(false);
  const a = useLegalVersion(scope, docKey, from === CURRENT ? null : Number(from));
  const b = useLegalVersion(scope, docKey, to === CURRENT ? null : Number(to));
  const sectionsOf = (v: string, q: typeof a) => (v === CURRENT ? current.sections : q.data?.sections);
  const left = sectionsOf(from, a);
  const right = sectionsOf(to, b);
  const error = a.error ?? b.error;
  const label = t('history.compareTitle', { from: nameOf(from), to: nameOf(to) });
  return (
    <Drawer onClose={onClose} label={label} width={760}>
      <div className="hstack" style={{ gap: 10, marginBottom: 12 }}>
        <h2 className="modal-title" style={{ flex: 1 }}>
          {label}
        </h2>
        <button type="button" className="btn btn--sm" onClick={onClose}>
          {t('history.close')}
        </button>
      </div>
      <div className="hstack" style={{ gap: 8, marginBottom: 12 }}>
        <Toggle on={showSame} onChange={setShowSame} label={t('history.showSame')} />
        <span className="t-sm muted" aria-hidden="true">
          {t('history.showSame')}
        </span>
      </div>
      {error ? (
        <ErrorState error={error} compact />
      ) : !left || !right ? (
        <LoadingRegion>
          <SkText lines={8} />
        </LoadingRegion>
      ) : (
        <DiffView from={left} to={right} showSame={showSame} />
      )}
    </Drawer>
  );
}

export function HistoryPanel({ scope, docKey, history, current }: Props) {
  const t = useT();
  const fromId = useId();
  const toId = useId();
  const [viewing, setViewing] = useState<number | null>(null);
  const live = history.find((v) => v.state === 'live');
  const [from, setFrom] = useState(() => String(live?.number ?? history[0]?.number ?? 1));
  const [to, setTo] = useState(CURRENT);
  const [comparing, setComparing] = useState(false);
  const options = [
    [CURRENT, t('history.currentOption')] as const,
    ...history.map((v) => [String(v.number), t('history.versionOption', { n: v.number, state: t(`history.state.${v.state}`) })] as const),
  ];
  const nameOf = (v: string) => (v === CURRENT ? t('history.currentName') : t('history.versionName', { n: Number(v) }));
  const compareWithPrevious = (v: LegalVersionSummary) => {
    const prev = history.find((x) => x.number < v.number);
    setFrom(String(prev?.number ?? v.number));
    setTo(String(v.number));
    setComparing(true);
  };
  return (
    <Card id="legal-history" title={t('history.title')} sub={t('history.sub', { count: history.length })} style={{ padding: '16px 18px' }}>
      <div className="hstack wrap" style={{ gap: 8, alignItems: 'flex-end', marginBottom: 10 }}>
        <div style={{ flex: '1 1 150px' }}>
          <label className="field-label" htmlFor={fromId}>
            {t('history.from')}
          </label>
          <select id={fromId} className="select" value={from} onChange={(e) => setFrom(e.target.value)}>
            {options.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div style={{ flex: '1 1 150px' }}>
          <label className="field-label" htmlFor={toId}>
            {t('history.to')}
          </label>
          <select id={toId} className="select" value={to} onChange={(e) => setTo(e.target.value)}>
            {options.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="btn btn--sm" disabled={from === to} onClick={() => setComparing(true)}>
          {t('history.compare')}
        </button>
      </div>
      <ol className="plain-list" aria-label={t('history.listLabel')}>
        {history.map((v) => (
          <li key={v.ref} className="t-sm" style={{ padding: '10px 0', borderTop: '1px solid var(--bd2)' }}>
            <div className="hstack wrap" style={{ gap: 6 }}>
              <span className="t-strong">{t('history.versionName', { n: v.number })}</span>
              <Badge tone={STATE_TONE[v.state]}>{t(`history.state.${v.state}`)}</Badge>
              {v.material && <Badge tone="warn">{t('history.material')}</Badge>}
              <div className="spacer" />
              <button
                type="button"
                className="link"
                onClick={() => setViewing(v.number)}
                aria-label={t('history.viewLabel', { n: v.number })}
              >
                {t('history.view')}
              </button>
              {history.some((x) => x.number < v.number) && (
                <button
                  type="button"
                  className="link"
                  onClick={() => compareWithPrevious(v)}
                  aria-label={t('history.diffLabel', { n: v.number })}
                >
                  {t('history.diff')}
                </button>
              )}
            </div>
            <div className="t-xs muted" style={{ marginTop: 3 }}>
              {v.effectiveAt && (
                <time dateTime={v.effectiveAt} title={formatDateTime(v.effectiveAt)}>
                  {t(v.state === 'scheduled' ? 'history.takesEffect' : 'history.effective', { date: formatDate(v.effectiveAt) })}
                </time>
              )}
              {v.authorName ? ` · ${t('history.by', { name: v.authorName })}` : ` · ${t('history.builtIn')}`}
            </div>
            {v.changeSummary && <div style={{ marginTop: 4 }}>{v.changeSummary}</div>}
          </li>
        ))}
      </ol>
      {viewing != null && <VersionModal scope={scope} docKey={docKey} n={viewing} onClose={() => setViewing(null)} />}
      {comparing && (
        <CompareDrawer
          scope={scope}
          docKey={docKey}
          from={from}
          to={to}
          current={current}
          nameOf={nameOf}
          onClose={() => setComparing(false)}
        />
      )}
    </Card>
  );
}
