// The differences between two versions, section by section (word level). Insertions and deletions are <ins>/<del>
// (underlined / struck through, not colour alone) with screen-reader markers.
import { Badge } from '@/components/ui';
import type { Tone } from '@/lib/domain';
import { diffSections, type DiffPart, type SectionChange } from '../diff';
import { useT } from '../i18n';
import type { LegalSection } from '../types';

const TONE: Record<SectionChange, Tone> = { same: 'flat', changed: 'warn', added: 'good', removed: 'bad', moved: 'info' };

function Parts({ parts }: { parts: readonly DiffPart[] }) {
  const t = useT();
  return (
    <>
      {parts.map((p, i) =>
        p.op === 'eq' ? (
          <span key={i}>{p.text}</span>
        ) : p.op === 'ins' ? (
          <ins key={i} className="legal-ins">
            <span className="sr-only">{t('diff.insStart')}</span>
            {p.text}
            <span className="sr-only">{t('diff.insEnd')}</span>
          </ins>
        ) : (
          <del key={i} className="legal-del">
            <span className="sr-only">{t('diff.delStart')}</span>
            {p.text}
            <span className="sr-only">{t('diff.delEnd')}</span>
          </del>
        ),
      )}
    </>
  );
}

export function DiffView({ from, to, showSame }: { from: readonly LegalSection[]; to: readonly LegalSection[]; showSame: boolean }) {
  const t = useT();
  const rows = diffSections(from, to);
  const shown = showSame ? rows : rows.filter((r) => r.change !== 'same');
  if (shown.length === 0) return <p className="t-sm muted">{t('diff.noChanges')}</p>;
  return (
    <ol className="plain-list legal-diff" aria-label={t('diff.listLabel')}>
      {shown.map((r) => (
        <li key={`${r.change}-${r.id}`} className="legal-diff-section">
          <div className="hstack wrap" style={{ gap: 8, marginBottom: 6 }}>
            <h3 className="min0" style={{ margin: 0, fontSize: 14, flex: 1 }}>
              <Parts parts={r.heading} />
            </h3>
            <Badge tone={TONE[r.change]}>{t(`diff.change.${r.change}`)}</Badge>
          </div>
          {r.summary.length > 0 && (
            <p className="legal-doc-summary t-sm" style={{ margin: '0 0 6px' }}>
              <strong>{t('preview.inShort')}</strong> <Parts parts={r.summary} />
            </p>
          )}
          <div className="legal-diff-body">
            <Parts parts={r.body} />
          </div>
        </li>
      ))}
    </ol>
  );
}
