import { useId, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from '@/lib/cx';

/** An option is either a value (shown as-is) or a [value, label] pair. */
export type Option<V extends string> = V | readonly [V, ReactNode];

const split = <V extends string>(o: Option<V>): readonly [V, ReactNode] => (typeof o === 'string' ? [o, o] : o);

interface ChipProps {
  on?: boolean;
  onClick?: () => void;
  size?: 'sm' | 'xs';
  accent?: boolean;
  children: ReactNode;
  title?: string;
  disabled?: boolean;
}

/** A toggle tag (multi-select tags, removable tokens; `aria-pressed`). Single-choice filters use `ChipGroup`, not a row of chips. */
export function Chip({ on, onClick, size, accent, children, title, disabled }: ChipProps) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={!!on}
      className={cx('chip', size === 'sm' && 'chip--sm', size === 'xs' && 'chip--xs', accent && 'chip--accent', on && 'is-on')}
    >
      {children}
    </button>
  );
}

interface ChipGroupProps<V extends string> {
  options: readonly Option<V>[];
  value: V;
  onChange: (v: V) => void;
  /** @deprecated Ignored: every filter renders at the one compact toolbar size. Kept so older callers still compile. */
  size?: 'sm' | 'xs';
  /** @deprecated Ignored (see `size`). */
  accent?: boolean;
  /** Accessible name for the group, e.g. "Filter by plan". */
  label: string;
  /** Short visible caption before the control (e.g. "Plan"). Shown for every long list (falls back to `label`). */
  caption?: string;
}

/** Up to this many options render as a segmented track; more become a `<select>` so a long list never wraps into rows. */
export const CHIP_GROUP_MAX_SEGMENTS = 6;

/**
 * A single-choice filter or period picker — the one style used across the console, so pages never diverge:
 * up to six options render as the compact segmented track (`Seg size="sm"`, a radiogroup with arrow keys);
 * more render as a compact labelled `<select>`. Put it in a `.toolbar` row with the page's other filters.
 * (Multi-select tags and removable tokens use `Chip`.)
 */
export function ChipGroup<V extends string>({ options, value, onChange, label, caption }: ChipGroupProps<V>) {
  const id = useId();
  if (options.length > CHIP_GROUP_MAX_SEGMENTS) {
    return (
      <div className="filter-field">
        <label className="filter-caption" htmlFor={id}>
          {caption ?? label}
        </label>
        <Select id={id} className="select select--sm" label={label} options={options} value={value} onChange={onChange} />
      </div>
    );
  }
  return (
    <div className="filter-field">
      {caption != null && (
        // The radiogroup's accessible name already says this; the caption is the visual version of it.
        <span className="filter-caption" aria-hidden="true">
          {caption}
        </span>
      )}
      <Seg size="sm" label={label} options={options} value={value} onChange={onChange} />
    </div>
  );
}

interface SegProps<V extends string> {
  options: readonly Option<V>[];
  value: V;
  onChange: (v: V) => void;
  label: string;
  disabled?: boolean;
  /** `sm`: a compact toolbar control (date ranges, view switches) on a soft track, sized to its options. */
  size?: 'sm';
}

/**
 * Segmented radio control (plan / region pickers; `size="sm"` for toolbars). A proper radiogroup: one tab stop (the
 * checked option), arrow keys move and select (wrapping), Home / End jump to the ends.
 */
export function Seg<V extends string>({ options, value, onChange, label, disabled, size }: SegProps<V>) {
  const values = options.map((o) => split(o)[0]);
  const checked = values.indexOf(value);
  // With nothing checked (e.g. a custom date range), the first option is the tab stop.
  const tabStop = checked === -1 ? 0 : checked;
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = values.length;
    let next: number;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % n;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + n) % n;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    else return;
    e.preventDefault();
    const v = values[next];
    if (v === undefined) return;
    const group = e.currentTarget.parentElement;
    group?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
    if (v !== value) onChange(v);
  };
  return (
    <div className={size === 'sm' ? 'seg seg--sm' : 'seg'} role="radiogroup" aria-label={label} aria-disabled={disabled || undefined}>
      {options.map((o, i) => {
        const [v, text] = split(o);
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            tabIndex={i === tabStop ? 0 : -1}
            disabled={disabled}
            className={value === v ? 'is-on' : ''}
            onClick={() => onChange(v)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

interface ToggleProps {
  on: boolean;
  onChange?: (next: boolean) => void;
  disabled?: boolean;
  /** Accessible name (required — a switch has no visible text). */
  label: string;
}

export function Toggle({ on, onChange, disabled, label }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      className={cx('toggle', on && 'is-on')}
      onClick={() => onChange?.(!on)}
    >
      <span />
    </button>
  );
}

interface ToggleRowProps extends Omit<ToggleProps, 'label'> {
  label: string;
  sub?: ReactNode;
}

export function ToggleRow({ label, sub, on, onChange, disabled }: ToggleRowProps) {
  return (
    <div className="row" style={{ alignItems: 'center' }}>
      <div className="min0" style={{ flex: 1 }}>
        <div style={{ fontWeight: 600, fontSize: 13 }}>{label}</div>
        {sub != null && (
          <div className="t-xs muted" style={{ marginTop: 2, lineHeight: 1.45 }}>
            {sub}
          </div>
        )}
      </div>
      <Toggle on={on} onChange={onChange} disabled={disabled} label={label} />
    </div>
  );
}

interface SelectProps<V extends string> {
  value: V;
  onChange: (v: V) => void;
  options: readonly Option<V>[];
  className?: string;
  style?: CSSProperties;
  label?: string;
  disabled?: boolean;
  id?: string;
  /** Options shown but not selectable (say why in their text). */
  disabledOptions?: readonly V[];
}

export function Select<V extends string>({
  value,
  onChange,
  options,
  className = 'select',
  style,
  label,
  disabled,
  id,
  disabledOptions,
}: SelectProps<V>) {
  return (
    <select
      id={id}
      className={className}
      value={value}
      onChange={(e) => onChange(e.target.value as V)}
      style={style}
      aria-label={label}
      disabled={disabled}
    >
      {options.map((o) => {
        const [v, text] = split(o);
        return (
          <option key={v} value={v} disabled={disabledOptions?.includes(v)}>
            {typeof text === 'string' ? text : v}
          </option>
        );
      })}
    </select>
  );
}
