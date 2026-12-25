import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, Empty, ErrorState, Field, Input, Select, SkTableRows, Spinner } from '@/components/ui';
import type { Tone } from '@/lib/domain';
import { fetchLogs, useLogs } from '../api';
import { formatClock } from '../format';
import { useT } from '../i18n';
import type { LogFilter, LogLine } from '../types';
import { SourceNotice } from './Panel';
import { K } from '../keys';

const LEVEL_TONE: Record<string, Tone> = { error: 'bad', warn: 'warn', info: 'info', debug: 'flat' };
const SERVICES = ['all', 'coursiva-api', 'coursiva-worker', 'nginx'] as const;
const LEVELS = ['all', 'error', 'warn', 'info', 'debug'] as const;

/** The filters as the page keeps them (strings in the URL). */
export type LogParams = Omit<LogFilter, 'range'>;

function Line({ l, traceHref, onRequest }: { l: LogLine; traceHref: (id: string) => string; onRequest: (id: string) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const time = formatClock(l.time);
  return (
    <li className="row" style={{ display: 'block', padding: '6px 0', fontSize: 12.5 }}>
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        aria-expanded={open}
        aria-label={t('logs.expand', { time })}
        onClick={() => setOpen((o) => !o)}
        style={{
          padding: 0,
          width: '100%',
          justifyContent: 'flex-start',
          textAlign: 'left',
          fontWeight: 400,
          display: 'flex',
          gap: 8,
          alignItems: 'baseline',
        }}
      >
        <span className="mono t-xs muted nowrap">{time}</span>
        <Badge tone={LEVEL_TONE[l.level] ?? 'flat'} style={{ fontSize: 10.5, flexShrink: 0 }}>
          {l.level || '—'}
        </Badge>
        <span className="t-xs faint nowrap">{l.service}</span>
        <span className="min0" style={{ wordBreak: 'break-word' }}>
          {l.message}
        </span>
      </button>
      {open && (
        <div className="card card--inset" style={{ marginTop: 6 }}>
          <div className="hstack wrap" style={{ gap: 12, marginBottom: 6 }}>
            {l.traceId && <Link to={traceHref(l.traceId)}>{t('logs.openTrace')}</Link>}
            {l.requestId && (
              <button type="button" className="btn btn--ghost btn--sm" style={{ padding: 0 }} onClick={() => onRequest(l.requestId ?? '')}>
                {t('logs.filterRequest')}
              </button>
            )}
          </div>
          <dl
            className="mon-fields"
            style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, max-content) minmax(0, 1fr)', gap: '2px 12px', margin: 0 }}
          >
            {[
              ...(l.requestId ? [{ name: K.request_id, value: l.requestId }] : []),
              ...(l.tenantId ? [{ name: K.tenant_id, value: l.tenantId }] : []),
              ...(l.traceId ? [{ name: K.trace_id, value: l.traceId }] : []),
              ...l.fields,
            ].map((f) => (
              <div key={f.name} style={{ display: 'contents' }}>
                <dt className="mono t-xs muted">{f.name}</dt>
                <dd className="mono t-xs" style={{ margin: 0, wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>
                  {f.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </li>
  );
}

export function Logs({
  filter,
  onFilter,
  traceHref,
}: {
  filter: LogFilter;
  onFilter: (patch: Partial<LogParams>) => void;
  traceHref: (id: string) => string;
}) {
  const t = useT();
  const [draft, setDraft] = useState<LogParams>(filter);
  const [older, setOlder] = useState<{ key: string; lines: LogLine[]; before: string | null; done: boolean }>({
    key: '',
    lines: [],
    before: null,
    done: false,
  });
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<unknown>(null);
  const q = useLogs(filter);
  const key = JSON.stringify(filter);
  // Pages loaded with "Load older" belong to one search: a new search starts again from the newest lines.
  const extra = older.key === key ? older : { key, lines: [], before: null, done: false };
  const before = extra.lines.length ? extra.before : (q.data?.before ?? null);

  const loadOlder = () => {
    if (!before) return;
    setLoadingOlder(true);
    setOlderError(null);
    fetchLogs(filter, before)
      .then((page) => setOlder({ key, lines: [...extra.lines, ...page.lines], before: page.before, done: page.before == null }))
      .catch((e: unknown) => setOlderError(e))
      .finally(() => setLoadingOlder(false));
  };

  const apply = (next: LogParams) => {
    setDraft(next);
    onFilter(next);
  };

  return (
    <Card title={t('logs.title')} id="mon-logs" sub={<span className="t-xs muted">{t('logs.rangeNote')}</span>}>
      <form
        aria-label={t('logs.filters')}
        onSubmit={(e) => {
          e.preventDefault();
          apply(draft);
        }}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 10, alignItems: 'end' }}
      >
        <Field label={t('logs.service')}>
          {(p) => (
            <Select
              id={p.id}
              value={draft.service || 'all'}
              onChange={(v) => setDraft({ ...draft, service: v === 'all' ? '' : v })}
              options={SERVICES.map((s) => [s, t(`logs.services.${s}`)] as const)}
            />
          )}
        </Field>
        <Field label={t('logs.level')}>
          {(p) => (
            <Select
              id={p.id}
              value={draft.level || 'all'}
              onChange={(v) => setDraft({ ...draft, level: v === 'all' ? '' : v })}
              options={LEVELS.map((s) => [s, t(`logs.levels.${s}`)] as const)}
            />
          )}
        </Field>
        <Field label={t('logs.search')}>
          {(p) => (
            <Input
              {...p}
              type="search"
              maxLength={200}
              placeholder={t('logs.searchPlaceholder')}
              value={draft.q}
              onChange={(e) => setDraft({ ...draft, q: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('logs.requestId')}>
          {(p) => (
            <Input
              {...p}
              maxLength={64}
              className="input mono"
              value={draft.requestId}
              onChange={(e) => setDraft({ ...draft, requestId: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('logs.tenantId')}>
          {(p) => (
            <Input
              {...p}
              maxLength={64}
              className="input mono"
              value={draft.tenantId}
              onChange={(e) => setDraft({ ...draft, tenantId: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('logs.traceId')}>
          {(p) => (
            <Input
              {...p}
              maxLength={32}
              className="input mono"
              value={draft.traceId}
              onChange={(e) => setDraft({ ...draft, traceId: e.target.value })}
            />
          )}
        </Field>
        <div className="hstack" style={{ gap: 8 }}>
          <button type="submit" className="btn btn--primary">
            {t('logs.apply')}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => apply({ service: '', level: '', q: '', requestId: '', tenantId: '', traceId: '' })}
          >
            {t('logs.clear')}
          </button>
        </div>
      </form>
      <div style={{ marginTop: 14 }}>
        {q.isPending ? (
          <SkTableRows template="minmax(0,1fr)" rows={8} rowStyle={{ padding: '6px 0' }} cells={[{ w: '90%', h: 20 }]} />
        ) : q.error ? (
          <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.status === 'empty' ? (
          <Empty>{t('logs.empty')}</Empty>
        ) : q.data.status !== 'ok' ? (
          <SourceNotice status={q.data.status} source="Loki" message={q.data.message} />
        ) : (
          <>
            <ul
              className="plain-list"
              aria-label={t('logs.title')}
              aria-busy={q.isPlaceholderData}
              style={{ opacity: q.isPlaceholderData ? 0.6 : 1 }}
            >
              {[...q.data.lines, ...extra.lines].map((l) => (
                <Line key={l.id} l={l} traceHref={traceHref} onRequest={(id) => apply({ ...draft, requestId: id })} />
              ))}
            </ul>
            {olderError != null && <ErrorState compact error={olderError} onRetry={loadOlder} />}
            {before && !extra.done ? (
              <button type="button" className="btn btn--sm" style={{ marginTop: 10 }} disabled={loadingOlder} onClick={loadOlder}>
                {loadingOlder && <Spinner />} {t('logs.loadOlder')}
              </button>
            ) : (
              <p className="t-xs faint" style={{ marginTop: 10 }}>
                {t('logs.noOlder')}
              </p>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
