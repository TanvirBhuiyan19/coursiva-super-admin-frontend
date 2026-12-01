// One section of a document in the editor: heading, optional "In short" line and the Markdown body with variable chips.
import { useId, type HTMLAttributes, type Ref } from 'react';
import { RichTextEditor, STANDARD } from '@/components/editor';
import InlineEditor from '@/components/editor/InlineEditor';
import { Badge, ConfirmButton, DragHandle, Field, Icon, Input } from '@/components/ui';
import { cx } from '@/lib/cx';
import { LEGAL_EDITOR, LEGAL_SUMMARY } from '../editor/extension';
import { VariablesPlugin, type VariableInsertHandle } from '../editor/VariablesPlugin';
import { useT } from '../i18n';
import type { LegalSection } from '../types';

/** A section in the editor: `uid` keys it locally (its Lexical instance survives reordering). */
export interface EditableSection extends LegalSection {
  uid: string;
}

export const MAX_HEADING = 200;
export const MAX_SUMMARY = 500;
export const MAX_BODY = 20_000;

const ICON = {
  chevron: 'M6 9l6 6 6-6',
  up: 'M12 19V5M5 12l7-7 7 7',
  down: 'M12 5v14M19 12l-7 7-7-7',
};

interface Props {
  section: EditableSection;
  index: number;
  total: number;
  errors: { heading?: string; summary?: string; body?: string };
  collapsed: boolean;
  disabled: boolean;
  onChange: (patch: Partial<LegalSection>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onToggle: () => void;
  /** Opens the variable picker for this section's body or "In short" line. */
  onPick: (field: LegalTextField) => void;
  handle: (field: LegalTextField) => Ref<VariableInsertHandle | null>;
  /** Drag-and-drop props (useDragReorder): the row's and its grip's. */
  drag?: {
    row: HTMLAttributes<HTMLElement> & { 'data-drag-row': string };
    handle: HTMLAttributes<HTMLButtonElement> & { 'data-drag-handle': string };
  };
}

/** The fields of a section that take variables. */
export type LegalTextField = 'body' | 'summary';

export function SectionEditor({
  section: s,
  index,
  total,
  errors,
  collapsed,
  disabled,
  onChange,
  onMove,
  onRemove,
  onToggle,
  onPick,
  handle,
  drag,
}: Props) {
  const t = useT();
  const headingId = useId();
  const panelId = useId();
  const n = index + 1;
  const hasErrors = !!(errors.heading || errors.summary || errors.body);
  return (
    <li
      {...drag?.row}
      className={cx('card', drag?.row.className)}
      style={{ padding: '12px 16px' }}
      aria-labelledby={headingId}
      data-section={s.uid}
    >
      <div className="hstack" style={{ gap: 8 }}>
        {!disabled && drag && <DragHandle {...drag.handle} />}
        <button
          type="button"
          className="icon-btn"
          style={{ width: 30, height: 30 }}
          aria-expanded={!collapsed}
          aria-controls={panelId}
          aria-label={t(collapsed ? 'sections.expand' : 'sections.collapse', { n })}
          onClick={onToggle}
        >
          <Icon d={ICON.chevron} style={{ transform: collapsed ? 'rotate(-90deg)' : undefined, transition: 'transform .15s' }} />
        </button>
        <h3 id={headingId} className="min0 ellipsis" style={{ flex: 1, margin: 0, fontSize: 14, fontWeight: 700 }}>
          <span className="faint" style={{ fontWeight: 600 }}>
            {t('sections.number', { n })}
          </span>{' '}
          {s.heading.trim() || t('sections.untitled')}
        </h3>
        {hasErrors && <Badge tone="bad">{t('sections.hasErrors')}</Badge>}
        {!disabled && (
          <>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 30, height: 30 }}
              disabled={index === 0}
              aria-label={t('sections.moveUp', { n })}
              onClick={() => onMove(-1)}
            >
              <Icon d={ICON.up} />
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 30, height: 30 }}
              disabled={index === total - 1}
              aria-label={t('sections.moveDown', { n })}
              onClick={() => onMove(1)}
            >
              <Icon d={ICON.down} />
            </button>
            <ConfirmButton
              className="btn btn--sm btn--ghost"
              confirmLabel={t('sections.confirmRemove')}
              onConfirm={onRemove}
              disabled={total <= 1}
            >
              {t('sections.remove')}
            </ConfirmButton>
          </>
        )}
      </div>
      <div id={panelId} hidden={collapsed} style={{ display: collapsed ? 'none' : 'grid', gap: 12, marginTop: 12 }}>
        <Field label={t('sections.heading')} error={errors.heading}>
          {(p) => (
            <Input
              {...p}
              value={s.heading}
              maxLength={MAX_HEADING}
              disabled={disabled}
              onChange={(e) => onChange({ heading: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('sections.summary')} hint={t('sections.summaryHint')} error={errors.summary}>
          {(p) => (
            <div>
              {!disabled && (
                <div className="hstack" style={{ justifyContent: 'flex-end', marginBottom: 6 }}>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => onPick('summary')}
                    aria-label={t('picker.openForSummary', { n })}
                  >
                    {t('picker.open')}
                  </button>
                </div>
              )}
              {/* Plain text with variable chips (no formatting, one paragraph): stored as text with {{tokens}}. */}
              <InlineEditor
                {...p}
                value={s.summary}
                onChange={(summary) => onChange({ summary })}
                maxLength={MAX_SUMMARY}
                disabled={disabled}
                extensions={{
                  ...LEGAL_SUMMARY,
                  children: <VariablesPlugin handle={handle('summary')} onTrigger={() => onPick('summary')} />,
                }}
              />
            </div>
          )}
        </Field>
        <Field label={t('sections.body')} error={errors.body} hint={t('sections.bodyHint')}>
          {(p) => (
            <div>
              {!disabled && (
                <div className="hstack" style={{ justifyContent: 'flex-end', marginBottom: 6 }}>
                  <button type="button" className="btn btn--sm" onClick={() => onPick('body')} aria-label={t('picker.openFor', { n })}>
                    {t('picker.open')}
                  </button>
                </div>
              )}
              <RichTextEditor
                {...p}
                value={s.body}
                onChange={(body) => onChange({ body })}
                features={STANDARD}
                maxLength={MAX_BODY}
                minHeight={140}
                disabled={disabled}
                extensions={{ ...LEGAL_EDITOR, children: <VariablesPlugin handle={handle('body')} onTrigger={() => onPick('body')} /> }}
              />
            </div>
          )}
        </Field>
      </div>
    </li>
  );
}
