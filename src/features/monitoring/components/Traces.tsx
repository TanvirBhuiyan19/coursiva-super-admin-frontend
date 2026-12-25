import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, ChipGroup, Empty, ErrorState, Field, Input, SkTableRows } from '@/components/ui';
import { useTrace, useTraces } from '../api';
import { formatClock, formatMs } from '../format';
import { SkDataTable } from './Sk';
import { useT } from '../i18n';
import type { Span, Trace, TraceSummary } from '../types';
import { useMonitoringView } from '../view';
import { SourceNotice } from './Panel';
import { DataTable } from './Table';

const TRACE_ID = /^[0-9a-fA-F]{32}$|^[0-9a-fA-F]{16}$/;
const THRESHOLDS = ['100', '250', '500', '1000', '2000', '5000'] as const;
type Threshold = (typeof THRESHOLDS)[number];

/** One span row: indented name, a bar placed on the trace's timeline, and its details on demand. */
function SpanRow({ s, total, open, onToggle }: { s: Span; total: number; open: boolean; onToggle: () => void }) {
  const t = useT();
  const left = total > 0 ? (s.startMs / total) * 100 : 0;
  const width = total > 0 ? Math.max(0.4, (s.durationMs / total) * 100) : 100;
  const err = s.status === 'error';
  return (
    <li className="row" style={{ display: 'block', padding: '3px 0' }}>
      <button
        type="button"
        className="btn btn--ghost btn--sm mon-span"
        aria-expanded={open}
        aria-label={t('traces.barLabel', { name: s.name, start: formatMs(s.startMs), duration: formatMs(s.durationMs) })}
        onClick={onToggle}
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(140px, 38%) minmax(0, 1fr) 64px',
          gap: 8,
          width: '100%',
          padding: '2px 0',
          fontWeight: 400,
          textAlign: 'left',
          alignItems: 'center',
        }}
      >
        <span className="min0 ellipsis" style={{ paddingLeft: Math.min(s.depth, 12) * 12, fontSize: 12 }}>
          <span className={err ? 'fg-bad' : undefined} style={{ fontWeight: 600 }}>
            {s.name}
          </span>{' '}
          <span className="faint t-xs">{s.service}</span>
        </span>
        <span aria-hidden="true" style={{ position: 'relative', height: 10, background: 'var(--track)', borderRadius: 3 }}>
          <span
            style={{
              position: 'absolute',
              left: `${Math.min(left, 99.6)}%`,
              width: `${Math.min(width, 100 - Math.min(left, 99.6))}%`,
              top: 0,
              bottom: 0,
              borderRadius: 3,
              background: err ? 'var(--rDot)' : 'var(--viz1)',
            }}
          />
        </span>
        <span className="mono t-xs" style={{ textAlign: 'right' }}>
          {formatMs(s.durationMs)}
        </span>
      </button>
      {open && (
        <div className="card card--inset" style={{ margin: '4px 0 6px', fontSize: 12 }}>
          <div className="hstack wrap" style={{ gap: 8, marginBottom: 6 }}>
            <Badge style={{ fontSize: 11 }}>{t(`traces.kind.${s.kind}`)}</Badge>
            <Badge tone={err ? 'bad' : s.status === 'ok' ? 'good' : 'flat'} style={{ fontSize: 11 }}>
              {t(`traces.spanStatus.${s.status}`)}
            </Badge>
            <span className="muted t-xs">
              {formatMs(s.startMs)} → {formatMs(s.startMs + s.durationMs)}
            </span>
          </div>
          {s.statusMessage && <p className="fg-bad t-xs">{t('traces.statusMessage', { message: s.statusMessage })}</p>}
          <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, max-content) minmax(0, 1fr)', gap: '2px 12px', margin: 0 }}>
            {s.attributes.map((a) => (
              <div key={a.name} style={{ display: 'contents' }}>
                <dt className="mono t-xs muted">{a.name}</dt>
                <dd className="mono t-xs" style={{ margin: 0, wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>
                  {a.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </li>
  );
}

export function Waterfall({ trace, logsHref }: { trace: Trace; logsHref: string }) {
  const t = useT();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <section aria-label={t('traces.waterfall', { id: trace.traceId })}>
      <div className="hstack wrap" style={{ gap: 10, marginBottom: 8 }}>
        <span style={{ fontWeight: 600 }}>{trace.rootName}</span>
        <span className="muted t-xs">
          {t('traces.summary', { spans: trace.spanCount, services: trace.services.join(', '), duration: formatMs(trace.durationMs) })}
        </span>
        {trace.errorCount > 0 && <Badge tone="bad">{t('traces.errorsCount', { count: trace.errorCount })}</Badge>}
        <span className="muted t-xs">{formatClock(trace.startedAt)}</span>
        <Link to={logsHref} style={{ marginLeft: 'auto' }}>
          {t('traces.logs')}
        </Link>
      </div>
      {trace.truncated && <p className="t-xs fg-warn">{t('traces.truncated')}</p>}
      <div className="table-scroll">
        <ol className="plain-list" style={{ minWidth: 520 }}>
          {trace.spans.map((s) => (
            <SpanRow key={s.spanId} s={s} total={trace.durationMs} open={open.has(s.spanId)} onToggle={() => toggle(s.spanId)} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function TraceView({ id, logsHref, onClose }: { id: string; logsHref: string; onClose: () => void }) {
  const t = useT();
  const q = useTrace(id);
  return (
    <Card
      title={t('traces.waterfall', { id })}
      id="mon-trace"
      right={
        <button type="button" className="btn btn--ghost btn--sm" aria-label={t('traces.close')} onClick={onClose}>
          ×
        </button>
      }
    >
      {q.isPending ? (
        <div className="table-scroll">
          <SkTableRows
            template="minmax(150px,260px) minmax(0,1fr)"
            min={520}
            rows={8}
            rowStyle={{ padding: '6px 0' }}
            cells={['85%', { w: '60%', h: 12, r: 6 }]}
          />
        </div>
      ) : q.error ? (
        <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.trace ? (
        <Waterfall trace={q.data.trace} logsHref={logsHref} />
      ) : q.data.status === 'empty' ? (
        <Empty>{q.data.message}</Empty>
      ) : (
        <SourceNotice status={q.data.status} source="Tempo" message={q.data.message} />
      )}
    </Card>
  );
}

function TraceList({ kind, onOpen }: { kind: 'slow' | 'errors'; onOpen: (id: string) => void }) {
  const t = useT();
  const { range, auto } = useMonitoringView();
  const [minMs, setMinMs] = useState<Threshold>('500');
  const q = useTraces(kind, range, Number(minMs), auto);
  const title = kind === 'slow' ? t('traces.slow') : t('traces.errors');
  return (
    <Card
      title={title}
      id={kind === 'slow' ? 'mon-traces-slow' : 'mon-traces-errors'}
      right={
        kind === 'slow' ? (
          <ChipGroup
            label={t('traces.slowerThan')}
            caption={t('traces.slowerCaption')}
            value={minMs}
            onChange={setMinMs}
            options={THRESHOLDS.map((v) => [v, t(`traces.thresholds.${v}`)] as const)}
          />
        ) : undefined
      }
    >
      {q.isPending ? (
        <SkDataTable widths={['minmax(180px, 2fr)', 'minmax(90px, 1fr)', '80px', '120px']} rows={5} cells={['75%', '60%', 56, 80]} />
      ) : q.error ? (
        <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.status === 'empty' ? (
        <Empty>{t('traces.none')}</Empty>
      ) : q.data.status !== 'ok' ? (
        <SourceNotice status={q.data.status} source="Tempo" message={q.data.message} />
      ) : (
        <DataTable
          label={title}
          min={480}
          columns={[
            { label: t('traces.root'), width: 'minmax(180px, 2fr)' },
            { label: t('traces.service'), width: 'minmax(90px, 1fr)' },
            { label: t('traces.duration'), width: '80px', align: 'right' },
            { label: t('traces.started'), width: '120px', align: 'right' },
          ]}
          rows={q.data.traces.map((tr: TraceSummary) => ({
            key: tr.traceId,
            onClick: () => onOpen(tr.traceId),
            cells: [
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                style={{ padding: 0, fontSize: 12.5, textAlign: 'left', whiteSpace: 'normal' }}
                aria-label={t('traces.openLabel', { id: tr.traceId })}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen(tr.traceId);
                }}
              >
                {tr.rootName}
              </button>,
              <span className="t-xs">{tr.rootService}</span>,
              <span className="mono">{formatMs(tr.durationMs)}</span>,
              <span className="t-xs muted">{formatClock(tr.startedAt)}</span>,
            ],
          }))}
        />
      )}
    </Card>
  );
}

export function Traces({
  traceId,
  onTrace,
  logsHref,
}: {
  traceId: string;
  onTrace: (id: string) => void;
  logsHref: (id: string) => string;
}) {
  const t = useT();
  const [draft, setDraft] = useState(traceId);
  const [invalid, setInvalid] = useState(false);
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Card title={t('traces.lookup')} sub={<span className="t-xs muted">{t('traces.rangeNote')}</span>}>
        <form
          className="hstack wrap"
          style={{ gap: 8, alignItems: 'flex-end' }}
          onSubmit={(e) => {
            e.preventDefault();
            const id = draft.trim().toLowerCase();
            if (!TRACE_ID.test(id)) {
              setInvalid(true);
              return;
            }
            setInvalid(false);
            onTrace(id);
          }}
        >
          <Field
            label={t('traces.traceId')}
            hint={t('traces.traceIdHint')}
            error={invalid ? t('traces.invalid') : undefined}
            style={{ flex: '1 1 280px' }}
          >
            {(p) => <Input {...p} className="input mono" maxLength={40} value={draft} onChange={(e) => setDraft(e.target.value)} />}
          </Field>
          <button type="submit" className="btn btn--primary" style={{ marginBottom: invalid ? 22 : 18 }}>
            {t('traces.open')}
          </button>
        </form>
      </Card>
      {traceId && <TraceView key={traceId} id={traceId} logsHref={logsHref(traceId)} onClose={() => onTrace('')} />}
      <TraceList kind="slow" onOpen={onTrace} />
      <TraceList kind="errors" onOpen={onTrace} />
    </div>
  );
}
