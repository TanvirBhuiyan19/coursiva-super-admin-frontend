// Small presentational pieces shared by the analytics screens.
import type { ReactNode } from 'react';
import { Bar, LoadingRegion, Skeleton } from '@/components/ui';

/** A labelled horizontal bar row (funnel stages). The bar itself is decorative; pair it with an sr-only table. */
export function FunnelBar({
  label,
  right,
  width,
  h,
  foot,
}: {
  label: string;
  right: ReactNode;
  width: number;
  h: number;
  foot?: ReactNode;
}) {
  return (
    <div>
      <div className="hstack" style={{ justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
        <span style={{ fontWeight: 600 }}>{label}</span>
        <span className="muted">{right}</span>
      </div>
      <Bar value={width} style={{ height: h, borderRadius: 5 }} />
      {foot && (
        <div className="faint" style={{ fontSize: 11, marginTop: 3 }}>
          {foot}
        </div>
      )}
    </div>
  );
}

/**
 * Placeholder for a stack of `FunnelBar`s (label line over a bar of height `h`; the label row is 16 px, 4 px gap).
 * Carries its own `LoadingRegion`.
 */
export function SkBars({ rows, h }: { rows: number; h: number }) {
  return (
    <LoadingRegion>
      <div className="stack" style={{ gap: 10, marginTop: 8 }}>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i}>
            <div className="hstack" style={{ justifyContent: 'space-between', height: 16, marginBottom: 4 }}>
              <Skeleton h={12} w="30%" />
              <Skeleton h={12} w={48} />
            </div>
            <Skeleton h={h} r={5} />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}
