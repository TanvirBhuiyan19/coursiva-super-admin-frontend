// Loading shapes for the monitoring screens. Each carries its own `LoadingRegion`: render one per loading area.
import { LoadingRegion, SkTableRows, SkText, Skeleton } from '@/components/ui';
import type { SkCell } from '@/components/ui';

/**
 * Placeholder for `DataTable`: the real column tracks, the head and 36 px rows (9 px padding, 12.5 px text). Pass
 * `cells` for a taller row (e.g. `'two'`), and `rowStyle` follows from it.
 */
export function SkDataTable({ widths, rows = 6, min = 480, cells }: { widths: string[]; rows?: number; min?: number; cells?: SkCell[] }) {
  return (
    <div className="table-scroll">
      <SkTableRows
        template={widths.join(' ')}
        min={min}
        head
        rows={rows}
        rowStyle={{ gap: 10, padding: '9px 0' }}
        cells={cells ?? widths.map((_, i): SkCell => (i === 0 ? '70%' : 56))}
      />
    </div>
  );
}

/** Placeholder for a `.row` list whose items are a 22 px line (badge / button) with 10 px padding (42 px per item). */
export function SkItems({ rows }: { rows: number }) {
  return <SkTableRows template="minmax(0,1fr)" rows={rows} rowStyle={{ padding: '10px 0' }} cells={[{ w: '65%', h: 22 }]} />;
}

/** Placeholder for the plot of a chart or panel of height `h`. */
export function SkPlot({ h }: { h: number }) {
  return (
    <LoadingRegion>
      <Skeleton h={h} r={8} />
    </LoadingRegion>
  );
}

/** Placeholder for a card body of label + input pairs (a settings form). */
export function SkFields({ fields }: { fields: number }) {
  return (
    <LoadingRegion>
      <div className="stack" style={{ gap: 16 }}>
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="stack" style={{ gap: 6 }}>
            <Skeleton h={12} w={90} />
            <Skeleton h={36} r={8} />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

/** Placeholder for the SLO tiles (`card--inset`: name + badge, 24 px value, target, three figures). */
export function SkSlos() {
  return (
    <LoadingRegion>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 12 }}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="card card--inset">
            <div className="hstack" style={{ justifyContent: 'space-between' }}>
              <Skeleton h={14} w="45%" />
              <Skeleton h={22} w={70} r={11} />
            </div>
            <Skeleton h={28} w="40%" style={{ marginTop: 6 }} />
            <Skeleton h={12} w="50%" style={{ marginTop: 4 }} />
            <Skeleton h={34} style={{ marginTop: 10 }} />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

/** Placeholder for the Switch card: the state line with its button, then a note. */
export function SkSwitch() {
  return (
    <LoadingRegion>
      <div className="stack" style={{ gap: 12 }}>
        <div className="hstack" style={{ gap: 12, justifyContent: 'space-between' }}>
          <Skeleton h={24} w={140} />
          <Skeleton h={38} w={110} r={8} />
        </div>
        <SkText lines={2} />
      </div>
    </LoadingRegion>
  );
}

/** Placeholder for the alerts summary: the five count badges and a line. */
export function SkAlertCounts() {
  return (
    <LoadingRegion>
      <div className="hstack" style={{ gap: 8 }}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} h={22} w={88} r={11} />
        ))}
      </div>
      <Skeleton h={16} w="40%" style={{ marginTop: 10 }} />
    </LoadingRegion>
  );
}
