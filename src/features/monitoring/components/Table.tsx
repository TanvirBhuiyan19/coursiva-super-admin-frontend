// A compact ARIA table on the console's grid rows (TRow); it scrolls inside its card on narrow screens.
import type { ReactNode } from 'react';
import { TRow } from '@/components/ui';

export interface Column {
  label: ReactNode;
  /** A grid track, e.g. `minmax(0, 2fr)` or `90px`. */
  width: string;
  align?: 'right';
  /** Accessible name when the label isn't text (a sort button). */
  ariaSort?: 'ascending' | 'descending' | 'none';
}

export interface Row {
  key: string;
  cells: ReactNode[];
  onClick?: () => void;
  selected?: boolean;
}

export function DataTable({ label, columns, rows, min = 480 }: { label: string; columns: Column[]; rows: Row[]; min?: number }) {
  const cols = columns.map((c) => c.width).join(' ');
  return (
    <div className="table-scroll">
      <div role="table" aria-label={label}>
        <TRow cols={cols} min={min} head style={{ gap: 10 }}>
          {columns.map((c, i) => (
            <div key={i} role="columnheader" aria-sort={c.ariaSort} style={c.align ? { textAlign: 'right' } : undefined}>
              {c.label}
            </div>
          ))}
        </TRow>
        {rows.map((r) => (
          <TRow
            key={r.key}
            cols={cols}
            min={min}
            onClick={r.onClick}
            selected={r.selected}
            style={{ gap: 10, padding: '9px 0', fontSize: 12.5 }}
          >
            {r.cells.map((cell, i) => (
              <div
                key={i}
                role={i === 0 ? 'rowheader' : 'cell'}
                className="min0"
                style={columns[i]?.align ? { textAlign: 'right' } : undefined}
              >
                {cell}
              </div>
            ))}
          </TRow>
        ))}
      </div>
    </div>
  );
}
