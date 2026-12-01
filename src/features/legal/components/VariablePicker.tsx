// The variable picker: every variable of the document's scope, grouped and searchable, with its current value (or
// that it is missing). Opened from a section's "Insert variable" button or by typing `{{` in its body.
import { useId, useState } from 'react';
import { Badge, Empty, Modal } from '@/components/ui';
import { groupLabel, useT } from '../i18n';
import type { LegalVariable } from '../types';

interface Props {
  variables: readonly LegalVariable[];
  onPick: (v: LegalVariable) => void;
  onClose: () => void;
}

const matches = (v: LegalVariable, q: string) => !q || [v.key, v.label, v.description, v.group].some((s) => s.toLowerCase().includes(q));

export function VariablePicker({ variables, onPick, onClose }: Props) {
  const t = useT();
  const [q, setQ] = useState('');
  const searchId = useId();
  const needle = q.trim().toLowerCase();
  const shown = variables.filter((v) => matches(v, needle));
  const groups = [...new Set(shown.map((v) => v.group))];
  return (
    <Modal onClose={onClose} label={t('picker.title')} width={560} top>
      <h2 className="modal-title">{t('picker.title')}</h2>
      <p className="t-sm muted" style={{ margin: '4px 0 12px' }}>
        {t('picker.intro')}
      </p>
      <label className="field-label" htmlFor={searchId}>
        {t('picker.search')}
      </label>
      <input
        id={searchId}
        className="input"
        type="search"
        value={q}
        autoComplete="off"
        placeholder={t('picker.searchPlaceholder')}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          // Enter picks the only (or first) match, so `{{` + a few letters + Enter inserts without the mouse.
          if (e.key === 'Enter' && shown[0]) {
            e.preventDefault();
            onPick(shown[0]);
          }
        }}
      />
      <div style={{ maxHeight: 'min(60vh, 520px)', overflowY: 'auto', marginTop: 12 }} aria-live="polite">
        {shown.length === 0 ? (
          <Empty>{t('picker.noMatch')}</Empty>
        ) : (
          groups.map((g) => (
            <section key={g} aria-label={groupLabel(g)} style={{ marginBottom: 12 }}>
              <h3 className="eyebrow" style={{ margin: '0 0 6px' }}>
                {groupLabel(g)}
              </h3>
              <ul className="plain-list">
                {shown
                  .filter((v) => v.group === g)
                  .map((v) => (
                    <li key={v.key}>
                      <button
                        type="button"
                        className="row row--click"
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          gap: 10,
                          padding: '7px 8px',
                          border: 0,
                          background: 'none',
                          borderRadius: 8,
                        }}
                        onClick={() => onPick(v)}
                        aria-label={t(v.missing ? 'picker.optionMissing' : 'picker.option', { label: v.label, key: v.key })}
                      >
                        <span className="min0" style={{ flex: 1 }}>
                          <span className="t-sm t-strong">{v.label}</span> <code className="t-xs faint">{`{{${v.key}}}`}</code>
                          <span className="t-xs muted ellipsis" style={{ display: 'block' }}>
                            {v.kind === 'table'
                              ? t('picker.tableValue')
                              : (v.value ?? (v.fallback ? t('picker.fallback', { value: v.fallback }) : '—'))}
                          </span>
                        </span>
                        {v.missing && <Badge tone="warn">{t('picker.missing')}</Badge>}
                        {v.kind === 'table' && <Badge tone="info">{t('picker.block')}</Badge>}
                      </button>
                    </li>
                  ))}
              </ul>
            </section>
          ))
        )}
      </div>
      <div className="hstack" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button type="button" className="btn" onClick={onClose}>
          {t('picker.close')}
        </button>
      </div>
    </Modal>
  );
}
