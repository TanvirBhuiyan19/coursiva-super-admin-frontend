import type { CSSProperties, ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { useT as useCommonT } from '@/lib/i18n/common';
import { Skeleton } from './Misc';

/** The page shapes a loading screen can take; later tasks map routes to these. */
export type PageKind = 'overview' | 'table' | 'cards' | 'form' | 'detail' | 'report' | 'list';

/**
 * The one `role="status"` per loading region (fades in after 150 ms, so fast loads never flash). Put shapes inside it;
 * never nest regions. The shapes themselves are `aria-hidden`.
 */
export function LoadingRegion({ children, label, className }: { children: ReactNode; label?: string; className?: string }) {
  const tc = useCommonT();
  return (
    <div className={cx('sk-region', className)} role="status" aria-busy="true" aria-label={label ?? tc('states.loadingLabel')}>
      {children}
    </div>
  );
}

const track = (c: number | string) => (typeof c === 'number' ? `${c}px` : c);

/** Paragraph lines; the last is shorter. */
export function SkText({ lines = 3, last = '60%' }: { lines?: number; last?: string }) {
  return (
    <div className="stack" style={{ gap: 10 }}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} h={13} w={i === lines - 1 && lines > 1 ? last : '100%'} />
      ))}
    </div>
  );
}

/**
 * Stat tiles, the size of the real `.kpi` card: label, value and a `.kpi-sub` line. In a narrow tile (two a row on a
 * phone) the real sub line wraps to two lines, so a second line shows there (`.sk-kpi-wrap`, a container query on
 * `.sk-kpi`). `sub={false}` for tiles with a label and value only (e.g. `card--tight` stat strips).
 */
export function SkKpis({ count = 4, sub = true, style }: { count?: number; sub?: boolean; style?: CSSProperties }) {
  return (
    <div className="grid-kpi" style={style}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card kpi sk-kpi">
          <Skeleton h={12} w="50%" />
          <Skeleton h={28} w="70%" style={{ marginTop: 6 }} />
          {sub && (
            <>
              <Skeleton h={11} w="40%" style={{ marginTop: 8 }} />
              <span className="sk-kpi-wrap">
                <Skeleton h={11} w="60%" style={{ marginTop: 3 }} />
              </span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/** A flush card with a header row and 44 px body rows. `cols` are px numbers or CSS tracks. */
export function SkTable({
  cols,
  rows = 8,
  toolbar,
  select,
  avatar,
}: {
  cols: (number | string)[];
  rows?: number;
  toolbar?: boolean;
  select?: boolean;
  avatar?: boolean;
}) {
  const template = [...(select ? ['18px'] : []), ...cols.map(track)].join(' ');
  const cell = (c: number | string, ci: number, h: number) =>
    avatar && ci === 0 && h > 12 ? (
      <div key={ci} className="hstack" style={{ gap: 10, minWidth: 0 }}>
        <Skeleton h={28} w={28} r={14} style={{ flexShrink: 0 }} />
        <Skeleton h={h} w="70%" />
      </div>
    ) : (
      <Skeleton key={ci} h={h} w={c} />
    );
  const row = (key: number | string, head: boolean) => (
    <div key={key} className={cx('trow', head && 'trow--head')} style={{ gridTemplateColumns: template }}>
      {select && <Skeleton h={head ? 12 : 16} w={16} r={4} />}
      {cols.map((c, ci) => cell(c, ci, head ? 12 : 18))}
    </div>
  );
  return (
    <div className="card card--flush">
      {toolbar && (
        <div className="hstack" style={{ gap: 10, padding: 12 }}>
          <Skeleton h={34} w={260} r={8} />
          <Skeleton h={34} w={96} r={8} />
        </div>
      )}
      <div className="table-scroll" style={{ padding: '0 16px' }}>
        {row(-1, true)}
        {Array.from({ length: rows }, (_, i) => row(i, false))}
      </div>
    </div>
  );
}

/** A cell shape for `SkTableRows`: a width (px number, `'70%'`, `'80px'`, `'1fr'`), a checkbox, an avatar + two lines, a two-line cell, or an explicit box. */
export type SkLength = number | `${number}%` | `${number}px` | `${number}fr` | 'auto';
export type SkCell = SkLength | 'check' | 'avatar' | 'two' | { w: SkLength; h?: number; r?: number };

/**
 * Rows only (no card, no toolbar): for a table inside an existing card or under a real head. Use `SkTable` for a
 * whole table card. `template` is the real `grid-template-columns`, `cells` one shape per track. Body cells are 18 px
 * (a 44 px row at the default padding); give taller content (two-line, buttons: 33 px) as `'two'` / `{ h }` and the
 * real `gap` / `padding` as `rowStyle` so the row matches the real one. `head` adds a header row. Render it
 * OUTSIDE any `role="table"` element: it carries the one `LoadingRegion`, unless `bare` (the caller's own region
 * already wraps it together with neighbouring shapes, so they all fade in together).
 */
export function SkTableRows({
  template,
  cells,
  rows = 8,
  min,
  head,
  rowStyle,
  bare,
}: {
  template: string;
  cells: SkCell[];
  rows?: number;
  min?: number;
  head?: boolean;
  rowStyle?: CSSProperties;
  bare?: boolean;
}) {
  const cell = (c: SkCell, ci: number, isHead: boolean) => {
    if (c === 'check') return <Skeleton key={ci} h={isHead ? 12 : 16} w={16} r={4} />;
    if (isHead)
      return (
        <Skeleton
          key={ci}
          h={12}
          w={typeof c === 'object' ? c.w : c === 'avatar' || c === 'two' ? '50%' : c}
          style={{ maxWidth: '100%' }}
        />
      );
    if (c === 'avatar')
      return (
        <div key={ci} className="hstack" style={{ gap: 10, minWidth: 0 }}>
          <Skeleton h={28} w={28} r={14} style={{ flexShrink: 0 }} />
          <div className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}>
            <Skeleton h={17} w="70%" />
            <Skeleton h={15} w="50%" />
          </div>
        </div>
      );
    if (c === 'two')
      return (
        <div key={ci} className="stack" style={{ gap: 2, minWidth: 0 }}>
          <Skeleton h={17} w="70%" />
          <Skeleton h={14} w="45%" />
        </div>
      );
    if (typeof c === 'object') return <Skeleton key={ci} h={c.h ?? 18} w={c.w} r={c.r} style={{ maxWidth: '100%' }} />;
    return <Skeleton key={ci} h={18} w={c} style={{ maxWidth: '100%' }} />;
  };
  const row = (key: number, isHead: boolean) => (
    <div
      key={key}
      className={cx('trow', isHead && 'trow--head')}
      style={{ gridTemplateColumns: template, minWidth: min, ...(isHead ? { gap: rowStyle?.gap } : rowStyle) }}
    >
      {cells.map((c, ci) => cell(c, ci, isHead))}
    </div>
  );
  const shapes = (
    <>
      {head && row(-1, true)}
      {Array.from({ length: rows }, (_, r) => row(r, false))}
    </>
  );
  return bare ? shapes : <LoadingRegion>{shapes}</LoadingRegion>;
}

/** A grid of cards, optionally with a media block on top. */
export function SkCards({ count = 6, media }: { count?: number; media?: boolean }) {
  return (
    <div className="grid-2">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card">
          {media && <Skeleton h={120} r={8} style={{ marginBottom: 14 }} />}
          <Skeleton h={16} w="55%" />
          <div style={{ marginTop: 12 }}>
            <SkText lines={2} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A chart card: title line over a plot area of height `h`. */
export function SkChart({ h = 220 }: { h?: number }) {
  return (
    <div className="card">
      <Skeleton h={16} w="35%" style={{ marginBottom: 14 }} />
      <Skeleton h={h} r={8} />
    </div>
  );
}

/** Padded list rows (`.row`), e.g. activity feeds. */
export function SkList({ rows = 5, avatar, meta }: { rows?: number; avatar?: boolean; meta?: boolean }) {
  return (
    <div className="card">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="row">
          {avatar && <Skeleton h={28} w={28} r={14} style={{ flexShrink: 0 }} />}
          <div className="stack" style={{ gap: 6, flex: 1, minWidth: 0 }}>
            <Skeleton h={14} w={`${70 - ((i * 11) % 30)}%`} />
            {meta && <Skeleton h={11} w="35%" />}
          </div>
        </div>
      ))}
    </div>
  );
}

/** A tab bar. */
export function SkTabs({ count = 4 }: { count?: number }) {
  return (
    <div className="hstack" style={{ gap: 20, borderBottom: '1px solid var(--bd2)', paddingBottom: 10 }}>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} h={14} w={72} />
      ))}
    </div>
  );
}

/** Card groups of label + input pairs. */
export function SkForm({ groups = 2, fields = 4 }: { groups?: number; fields?: number }) {
  return (
    <>
      {Array.from({ length: groups }, (_, g) => (
        <div key={g} className="card">
          <Skeleton h={16} w="30%" style={{ marginBottom: 16 }} />
          <div className="stack" style={{ gap: 16 }}>
            {Array.from({ length: fields }, (_, f) => (
              <div key={f} className="stack" style={{ gap: 6 }}>
                <Skeleton h={12} w={90} />
                <Skeleton h={36} r={8} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

/** Page title, subtitle and action buttons. */
export function SkHeader({ actions = 1 }: { actions?: number }) {
  return (
    <div className="hstack" style={{ gap: 12, justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <div className="stack" style={{ gap: 8, flex: 1, minWidth: 0 }}>
        <Skeleton h={26} w={220} />
        <Skeleton h={13} w={320} style={{ maxWidth: '100%' }} />
      </div>
      <div className="hstack" style={{ gap: 8 }}>
        {Array.from({ length: actions }, (_, i) => (
          <Skeleton key={i} h={34} w={104} r={8} />
        ))}
      </div>
    </div>
  );
}

function body(kind: PageKind): ReactNode {
  switch (kind) {
    case 'overview':
      return (
        <>
          <SkKpis />
          <div className="grid-2">
            <SkChart />
            <SkList rows={5} avatar meta />
          </div>
        </>
      );
    case 'cards':
      return <SkCards media />;
    case 'form':
      return <SkForm />;
    case 'detail':
      return (
        <>
          <SkTabs />
          <SkKpis count={3} />
          <div className="card">
            <SkText lines={4} />
          </div>
        </>
      );
    case 'report':
      return (
        <>
          <SkKpis />
          <SkChart h={260} />
          <SkTable cols={['1fr', 120, 120]} rows={5} />
        </>
      );
    case 'list':
      return <SkList rows={8} avatar meta />;
    case 'table':
    default:
      return <SkTable cols={['2fr', '1fr', '1fr', 120]} toolbar select avatar />;
  }
}

/** A whole-page placeholder for `kind`. Wraps itself in one `LoadingRegion` unless `bare` (the caller owns the region). */
export function PageSkeleton({ kind = 'table', bare }: { kind?: PageKind; bare?: boolean }) {
  const shapes = (
    <div className="stack" style={{ gap: 16 }}>
      <SkHeader />
      {body(kind)}
    </div>
  );
  return bare ? shapes : <LoadingRegion>{shapes}</LoadingRegion>;
}
