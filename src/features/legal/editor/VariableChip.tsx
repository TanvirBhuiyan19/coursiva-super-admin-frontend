// The chip a {{variable}} shows as in the legal editor (decorator of VariableNode).
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getNodeByKey, type NodeKey } from 'lexical';
import { use, useId, useState, type KeyboardEvent } from 'react';
import { cx } from '@/lib/cx';
import { useT } from '../i18n';
import { LegalVariablesContext } from './context';

/** The chip: label, state (ok / missing / unknown) and a tooltip with the value and where it comes from. */
export function VariableChip({ name, nodeKey }: { name: string; nodeKey: NodeKey }) {
  const t = useT();
  const [editor] = useLexicalComposerContext();
  const ctx = use(LegalVariablesContext);
  const v = ctx?.byKey.get(name);
  const [open, setOpen] = useState(false);
  const tipId = useId();
  const state = !v ? 'unknown' : v.missing ? 'missing' : 'ok';
  const value = v?.kind === 'table' ? t('chip.table') : (v?.value ?? null);
  const remove = (e: KeyboardEvent) => {
    if (e.key !== 'Backspace' && e.key !== 'Delete') return;
    e.preventDefault();
    if (!editor.isEditable()) return;
    editor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if (node) node.selectPrevious();
      node?.remove();
    });
    editor.focus();
  };
  const label = !v
    ? t('chip.ariaUnknown', { key: name })
    : v.missing
      ? t('chip.ariaMissing', { label: v.label })
      : t('chip.aria', { label: v.label, value: value ?? '' });
  return (
    <span
      className={cx('rte-var', `is-${state}`, v?.kind === 'table' && 'rte-var--block')}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="rte-var-chip"
        aria-label={label}
        aria-describedby={tipId}
        data-variable={name}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={remove}
      >
        {v ? v.label : name}
      </button>
      <span role="tooltip" id={tipId} className="rte-var-tip" hidden={!open}>
        <span className="rte-var-tip-title">{v ? v.label : t('chip.unknownTitle')}</span>
        <code className="rte-var-tip-key">{`{{${name}}}`}</code>
        {!v ? (
          <span>{t('chip.unknownBody')}</span>
        ) : v.missing ? (
          <span>{v.fallback ? t('chip.missingFallback', { fallback: v.fallback }) : t('chip.missing')}</span>
        ) : (
          <span>{t('chip.value', { value: value ?? '' })}</span>
        )}
        {v && <span className="rte-var-tip-source">{t('chip.source', { source: v.source })}</span>}
      </span>
    </span>
  );
}
