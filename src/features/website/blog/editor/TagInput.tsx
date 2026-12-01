import { useId, useState, type KeyboardEvent } from 'react';
import { cx } from '@/lib/cx';
import { useTags } from '../api';
import { useT } from '../i18n';
import { TAG_MAX, TAGS_MAX, cleanTags } from '../rules';

/**
 * Tags combobox (WAI-ARIA combobox with a listbox popup): suggests the blog's tags as you type; Enter or comma adds the
 * active suggestion or the typed name ("Create …"); Backspace on an empty field removes the last tag. New names are
 * created by the server when the post saves.
 */
export function TagInput({
  value,
  onChange,
  disabled,
  error,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  disabled?: boolean;
  error?: string | undefined;
}) {
  const t = useT();
  const id = useId();
  const tags = useTags();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  /** The suggestion moved to with the arrow keys; -1 = none (Enter adds what was typed). */
  const [active, setActive] = useState(-1);
  const full = value.length >= TAGS_MAX;
  const q = text.trim().toLowerCase();
  const taken = new Set(value.map((v) => v.toLowerCase()));
  const known = tags.data ?? [];
  const matches = known.filter((x) => !taken.has(x.name.toLowerCase()) && (!q || x.name.toLowerCase().includes(q))).slice(0, 8);
  const exactTag = known.find((x) => x.name.toLowerCase() === q);
  const exact = !!exactTag || taken.has(q);
  const options = [
    ...matches.map((m) => ({ key: m.id, name: m.name, create: false })),
    ...(q && !exact ? [{ key: '+', name: text.trim(), create: true }] : []),
  ];
  const showList = open && !full && options.length > 0;
  const idx = active >= 0 && options.length ? Math.min(active, options.length - 1) : -1;

  const add = (name: string) => {
    onChange(cleanTags([...value, name.slice(0, TAG_MAX)]).slice(0, TAGS_MAX));
    setText('');
    setActive(-1);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && options.length) {
      e.preventDefault();
      setOpen(true);
      setActive(idx < 0 ? 0 : (idx + 1) % options.length);
    } else if (e.key === 'ArrowUp' && options.length) {
      e.preventDefault();
      setOpen(true);
      setActive(idx < 0 ? options.length - 1 : (idx - 1 + options.length) % options.length);
    } else if (e.key === 'Enter' || e.key === ',') {
      if (!q) {
        if (e.key === ',') e.preventDefault();
        return;
      }
      e.preventDefault();
      if (full) return;
      // A suggestion counts only when chosen with the arrow keys; otherwise an existing tag of that name (its own
      // spelling) or exactly what was typed.
      const pick = showList && idx >= 0 ? options[idx] : undefined;
      add(pick ? pick.name : (exactTag?.name ?? text.trim()));
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'Backspace' && !text && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  return (
    <div>
      <label className="field-label" htmlFor={`${id}-input`}>
        {t('editor.tags')}
      </label>
      {value.length > 0 && (
        <ul className="plain-list hstack wrap" style={{ gap: 6, marginBottom: 6 }} aria-label={t('editor.tags')}>
          {value.map((tag) => (
            <li key={tag} className="wb-token">
              {tag}
              {!disabled && (
                <button
                  type="button"
                  className="wb-token-x"
                  aria-label={t('editor.tagRemove', { name: tag })}
                  onClick={() => onChange(value.filter((v) => v !== tag))}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div style={{ position: 'relative' }}>
        <input
          id={`${id}-input`}
          className="input"
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showList && idx >= 0 ? `${id}-opt-${String(idx)}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-hint`}
          autoComplete="off"
          placeholder={t('editor.tagsPh')}
          maxLength={TAG_MAX}
          value={text}
          disabled={disabled || full}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKey}
        />
        <ul id={`${id}-list`} role="listbox" aria-label={t('editor.tagSuggestions')} className="wb-combo-list" hidden={!showList}>
          {showList &&
            options.map((o, i) => (
              <li
                key={o.key}
                id={`${id}-opt-${String(i)}`}
                role="option"
                aria-selected={i === idx}
                className={cx('wb-combo-opt', i === idx && 'is-active')}
                // Mouse down, not click: the input's blur would close the list first.
                onMouseDown={(e) => {
                  e.preventDefault();
                  add(o.name);
                }}
              >
                {o.create ? t('editor.tagCreate', { name: o.name }) : o.name}
              </li>
            ))}
        </ul>
      </div>
      <div id={`${id}-hint`} className={error ? 'field-error' : 'field-hint'} role={error ? 'alert' : undefined}>
        {error ?? (full ? t('editor.tagsFull', { max: TAGS_MAX }) : t('editor.tagsHint', { max: TAGS_MAX }))}
      </div>
    </div>
  );
}
