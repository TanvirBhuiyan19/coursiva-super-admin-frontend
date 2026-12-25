// An accessible time-series chart on uPlot (canvas, ~50 KB, loaded with this chunk only on first use).
// - The summary (aria-label) and an sr-only table (latest, min, max per series) say what the canvas shows.
// - Legend: one button per series (toggles it); colour is never the only cue (names, tooltip, table).
// - Tooltip: time and every visible series at the hovered point (crosshair), also on keyboard focus.
// - Colours are the theme's --viz1…8 tokens (categorical, fixed order; series past 7 fold into "Other"), re-read when
//   the theme switches; the size follows the card (ResizeObserver).
import { useEffect, useId, useRef, useState } from 'react';
import type uPlot from 'uplot';
import { env } from '@/config/env';
import { formatClock, formatTick, formatValue } from '../format';
import { useT } from '../i18n';
import { foldSeries } from '../lib';
import type { MonitoringSeries } from '../types';

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'currentColor';

function stats(values: (number | null)[]) {
  const nums = values.filter((v): v is number => v != null);
  let latest: number | null = null;
  for (let i = values.length - 1; i >= 0; i -= 1) {
    const v = values[i];
    if (v != null) {
      latest = v;
      break;
    }
  }
  return { latest, min: nums.length ? Math.min(...nums) : null, max: nums.length ? Math.max(...nums) : null };
}

interface Props {
  /** Visible title of the card the chart sits in (the summary starts with it). */
  title: string;
  timestamps: number[];
  series: MonitoringSeries[];
  unit: string;
  height?: number;
  /** Fixed y range for 0–1 panels (probe up/down). */
  yMax?: number;
}

export function TimeSeriesChart({ title, timestamps, series, unit, height = 200, yMax }: Props) {
  const t = useT();
  const wrapRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<uPlot | null>(null);
  const tableId = useId();
  const shown = foldSeries(series, unit, t('chart.other'));
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [hover, setHover] = useState<{ idx: number; left: number; width: number } | null>(null);
  const [themeTick, setThemeTick] = useState(0);
  const [failed, setFailed] = useState(false);

  // Theme switches change the tokens: rebuild with the new colours.
  useEffect(() => {
    const mo = new MutationObserver(() => setThemeTick((n) => n + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] });
    return () => mo.disconnect();
  }, []);

  const dataKey = `${timestamps.length}:${timestamps[0] ?? 0}:${timestamps.at(-1) ?? 0}:${shown.map((s) => s.name).join('|')}`;

  useEffect(() => {
    // jsdom (tests) has no canvas: the legend, summary and table still render.
    if (env.isTest || !plotRef.current) return undefined;
    let disposed = false;
    let ro: ResizeObserver | null = null;
    const el = plotRef.current;
    void Promise.all([import('uplot'), import('uplot/dist/uPlot.min.css')])
      .then(([mod]) => {
        if (disposed) return;
        const UPlot = mod.default;
        const grid = cssVar('--vizGrid');
        const axis = cssVar('--vizAxis');
        const ink = cssVar('--tx3');
        const font = `11px ${cssVar('--font-body')}`;
        const opts: uPlot.Options = {
          width: Math.max(200, el.clientWidth),
          height,
          legend: { show: false },
          cursor: { points: { size: 8 }, drag: { x: false, y: false } },
          scales: { x: { time: true }, y: { range: (_u, min, max) => [Math.min(0, min), yMax ?? (max > 0 ? max * 1.1 : 1)] } },
          axes: [
            { stroke: ink, grid: { stroke: grid, width: 1 }, ticks: { stroke: axis, width: 1 }, font },
            {
              stroke: ink,
              grid: { stroke: grid, width: 1 },
              ticks: { show: false },
              font,
              size: 62,
              values: (_u, splits) => splits.map((v) => formatTick(v, unit)),
            },
          ],
          series: [
            {},
            ...shown.map((s) => ({
              label: s.name,
              stroke: cssVar(s.color),
              width: 2,
              points: { show: false },
              spanGaps: false,
              show: !hidden.has(s.name),
            })),
          ],
          hooks: {
            setCursor: [
              (u: uPlot) => {
                const idx = u.cursor.idx;
                const left = u.cursor.left ?? -1;
                setHover(idx == null || left < 0 ? null : { idx, left, width: u.over.clientWidth });
              },
            ],
          },
        };
        const data = [timestamps, ...shown.map((s) => s.values)] as uPlot.AlignedData;
        chartRef.current?.destroy();
        chartRef.current = new UPlot(opts, data, el);
        ro = new ResizeObserver(() => chartRef.current?.setSize({ width: Math.max(200, el.clientWidth), height }));
        ro.observe(el);
      })
      .catch(() => setFailed(true));
    return () => {
      disposed = true;
      ro?.disconnect();
      chartRef.current?.destroy();
      chartRef.current = null;
    };
    // The chart is rebuilt when its data shape, the theme or the visible set changes; values alone update in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dataKey stands for timestamps/series identity
  }, [dataKey, themeTick, height, unit, yMax, hidden]);

  // New values with the same shape: update without rebuilding (auto-refresh keeps the hover and legend state).
  useEffect(() => {
    chartRef.current?.setData([timestamps, ...shown.map((s) => s.values)] as uPlot.AlignedData);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on every new payload
  }, [series, timestamps]);

  const summaries = shown.map((s) => ({ ...s, ...stats(s.values) }));
  const visible = summaries.filter((s) => !hidden.has(s.name));
  const summary = t('chart.summary', {
    title,
    count: shown.length,
    latest: visible
      .slice(0, 4)
      .map((s) => `${s.name} ${formatValue(s.latest, unit)}`)
      .join(', '),
  });
  const hoverTime = hover ? timestamps[hover.idx] : undefined;

  const toggle = (name: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      // Never hide every series.
      return next.size >= shown.length ? prev : next;
    });

  return (
    <figure ref={wrapRef} className="mon-chart" style={{ margin: 0, minWidth: 0 }}>
      <div style={{ position: 'relative' }} onMouseLeave={() => setHover(null)}>
        <div ref={plotRef} role="img" aria-label={summary} aria-describedby={tableId} style={{ height, width: '100%' }} />
        {failed && <p className="t-xs muted">{t('chart.failed')}</p>}
        {hover && hoverTime != null && (
          <div
            className="card card--tight"
            role="presentation"
            style={{
              position: 'absolute',
              top: 4,
              left: Math.max(0, Math.min(hover.left + 70, hover.width - 120)),
              pointerEvents: 'none',
              zIndex: 2,
              minWidth: 170,
              maxWidth: 260,
              padding: '8px 10px',
              fontSize: 12,
              boxShadow: 'var(--shPop)',
            }}
          >
            <div className="muted" style={{ marginBottom: 4 }}>
              {formatClock(new Date(hoverTime * 1000).toISOString())}
            </div>
            {visible.map((s) => (
              <div key={s.name} className="hstack" style={{ gap: 6, justifyContent: 'space-between' }}>
                <span className="hstack min0" style={{ gap: 6 }}>
                  <span
                    aria-hidden="true"
                    style={{ width: 10, height: 2, borderRadius: 2, background: `var(${s.color})`, flexShrink: 0 }}
                  />
                  <span className="ellipsis">{s.name}</span>
                </span>
                <span className="mono">{formatValue(s.values[hover.idx], unit)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {shown.length > 1 && (
        <figcaption>
          <ul className="plain-list hstack wrap" aria-label={t('chart.legend', { title })} style={{ gap: '4px 12px', marginTop: 8 }}>
            {summaries.map((s) => {
              const off = hidden.has(s.name);
              return (
                <li key={s.name}>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm mon-legend"
                    aria-pressed={!off}
                    onClick={() => toggle(s.name)}
                    style={{
                      padding: '2px 4px',
                      fontSize: 12,
                      opacity: off ? 0.5 : 1,
                      gap: 6,
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                  >
                    <span aria-hidden="true" style={{ width: 12, height: 3, borderRadius: 2, background: `var(${s.color})` }} />
                    <span>{s.name}</span>
                    <span className="muted mono">{formatValue(s.latest, unit)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </figcaption>
      )}
      <table id={tableId} className="sr-only">
        <caption>{t('chart.tableCaption', { title })}</caption>
        <thead>
          <tr>
            <th scope="col">{t('chart.series')}</th>
            <th scope="col">{t('chart.latest')}</th>
            <th scope="col">{t('chart.min')}</th>
            <th scope="col">{t('chart.max')}</th>
          </tr>
        </thead>
        <tbody>
          {summaries.map((s) => (
            <tr key={s.name}>
              <th scope="row">{s.name}</th>
              <td>{formatValue(s.latest, unit)}</td>
              <td>{formatValue(s.min, unit)}</td>
              <td>{formatValue(s.max, unit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
