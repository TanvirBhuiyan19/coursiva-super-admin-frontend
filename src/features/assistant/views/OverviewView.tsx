import { Link } from 'react-router-dom';
import { Bar, Card, Empty, ErrorState, KpiRow, Seg, Skeleton, SkeletonRows } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { formatDay, num, toneFg } from '@/lib/format';
import { useUrlState } from '@/lib/useUrlState';
import { useAssistantOverview, useAssistantSettings } from '../api';
import { rate, shiftDay, todayUtc, usd } from '../format';
import { useT } from '../i18n';
import { screenLabel } from '../labels';
import type { AssistantOverview, AssistantOverviewParams } from '../types';

const PRESETS = ['d7', 'd30', 'd90'] as const;
type Preset = (typeof PRESETS)[number];
const PRESET_DAYS: Record<Preset, number> = { d7: 7, d30: 30, d90: 90 };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A `YYYY-MM-DD` day as a label (noon UTC, so no time zone moves it to the neighbouring day). */
const dayLabel = (day: string) => formatDay(`${day}T12:00:00Z`);

function KpiSkeletons({ n }: { n: number }) {
  return (
    <div className="grid-kpi" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="card card--tight">
          <Skeleton h={12} w="50%" />
          <Skeleton h={24} w="60%" style={{ marginTop: 10 }} />
          <Skeleton h={11} w="70%" style={{ marginTop: 10 }} />
        </div>
      ))}
    </div>
  );
}

/** Questions per day: one column per day (decorative), with a screen-reader table carrying every figure. */
function DailyChart({ o }: { o: AssistantOverview }) {
  const t = useT();
  const peak = Math.max(1, ...o.daily.map((d) => (Number.isFinite(d.questions) ? Math.max(0, d.questions) : 0)));
  const total = o.daily.reduce((s, d) => s + d.questions, 0);
  if (!total) return <Empty>{t('overview.daily.empty')}</Empty>;
  const ticks = new Set([0, Math.floor((o.daily.length - 1) / 2), o.daily.length - 1]);
  return (
    <figure style={{ margin: 0 }}>
      <div aria-hidden="true">
        <div className="faint" style={{ fontSize: 10.5, marginTop: 8 }}>
          {t('overview.daily.peak', { count: peak })}
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            gap: o.daily.length > 45 ? 1 : 3,
            height: 150,
            marginTop: 6,
            borderBottom: '1px solid var(--bd)',
            minWidth: 0,
          }}
        >
          {o.daily.map((d, i) => (
            <div
              key={d.date}
              title={t('overview.daily.barTitle', { day: dayLabel(d.date), count: d.questions })}
              style={{
                flex: 1,
                minWidth: 0,
                height: `${String(Math.round((Math.max(0, d.questions) / peak) * 100))}%`,
                borderRadius: '3px 3px 0 0',
                background: i === o.daily.length - 1 ? 'var(--ac)' : 'var(--acBar)',
              }}
            />
          ))}
        </div>
        <div style={{ display: 'flex', marginTop: 6 }}>
          {o.daily.map((d, i) => (
            <div key={d.date} className="faint" style={{ flex: 1, minWidth: 0, fontSize: 10.5, overflow: 'visible', whiteSpace: 'nowrap' }}>
              {ticks.has(i) ? (
                <span
                  style={{
                    display: 'block',
                    transform: i === o.daily.length - 1 ? 'translateX(-100%)' : i ? 'translateX(-50%)' : undefined,
                  }}
                >
                  {dayLabel(d.date)}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </div>
      <div className="sr-only">
        <table>
          <caption>{t('overview.daily.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('overview.daily.day')}</th>
              <th scope="col">{t('overview.daily.questions')}</th>
              <th scope="col">{t('overview.daily.noAnswer')}</th>
              <th scope="col">{t('overview.daily.cost')}</th>
            </tr>
          </thead>
          <tbody>
            {o.daily.map((d) => (
              <tr key={d.date}>
                <th scope="row">{d.date}</th>
                <td>{num(d.questions)}</td>
                <td>{num(d.noAnswer)}</td>
                <td>{usd(d.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/** A ranked list with share bars (decorative) and its sr-only table. */
function Ranked({
  rows,
  caption,
  head,
  empty,
}: {
  rows: { key: string; label: string; value: number; valueText: string }[];
  caption: string;
  head: [string, string];
  empty: string;
}) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <figure style={{ margin: 0 }}>
      <div className="stack" style={{ gap: 10, marginTop: 6 }} aria-hidden="true">
        {rows.map((r) => (
          <div key={r.key}>
            <div className="hstack" style={{ justifyContent: 'space-between', gap: 10, fontSize: 12.5 }}>
              <span className="ellipsis min0">{r.label}</span>
              <span className="nowrap muted">{r.valueText}</span>
            </div>
            <Bar value={(r.value / max) * 100} style={{ marginTop: 5 }} />
          </div>
        ))}
      </div>
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{head[0]}</th>
              <th scope="col">{head[1]}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row">{r.label}</th>
                <td>{num(r.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

function BudgetCard({ o }: { o: AssistantOverview }) {
  const t = useT();
  const can = useCan();
  const { monthToDateCost: spent, monthlyBudgetUsd: budget } = o.totals;
  const pct = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 100;
  const tone = pct >= 100 ? 'bad' : pct >= 80 ? 'warn' : 'accent';
  return (
    <Card
      id="assistant-budget-usage"
      title={t('overview.budget.title')}
      right={
        can('support.manage') && (
          <Link className="btn btn--sm" to="/support/assistant/settings#assistant-budget" style={{ marginLeft: 'auto' }}>
            {t('overview.budget.edit')}
          </Link>
        )
      }
    >
      {/* The note goes under the heading, not beside it: next to the button it squeezed the title into a column. */}
      <p className="t-xs muted" style={{ margin: 0 }}>
        {t('overview.budget.sub')}
      </p>
      <div style={{ fontWeight: 700, fontSize: 15, marginTop: 8 }}>
        {t('overview.budget.of', { spent: usd(spent), budget: usd(budget) })}
      </div>
      <Bar value={pct} color={toneFg(tone)} size="md" style={{ marginTop: 10 }} label={t('overview.budget.barLabel', { pct })} />
      {budget <= 0 ? (
        <div className="callout callout--warn" role="status" style={{ marginTop: 10 }}>
          {t('overview.budget.noBudget')}
        </div>
      ) : (
        spent >= budget && (
          <div className="callout callout--bad" role="status" style={{ marginTop: 10 }}>
            {t('overview.budget.reached')}
          </div>
        )
      )}
    </Card>
  );
}

export default function OverviewView() {
  const t = useT();
  const [f, setF] = useUrlState({ from: '', to: '' });
  const today = todayUtc();
  const from = DATE.test(f.from) ? f.from : '';
  const to = DATE.test(f.to) ? f.to : '';
  const params: AssistantOverviewParams = { ...(from ? { from } : {}), ...(to ? { to } : {}) };
  const preset: Preset | '' = !from && !to ? 'd30' : (PRESETS.find((p) => !to && from === shiftDay(today, 1 - PRESET_DAYS[p])) ?? '');
  const q = useAssistantOverview(params);
  const settings = useAssistantSettings();
  const o = q.data;
  const s = settings.data;

  const totals = o?.totals;
  const kpis = totals
    ? [
        {
          label: t('overview.kpis.questions'),
          value: num(totals.questions),
          sub: t('overview.kpis.questionsSub', { count: totals.members }),
        },
        {
          label: t('overview.kpis.conversations'),
          value: num(totals.conversations),
          sub: t('overview.kpis.conversationsSub', { count: totals.escalations }),
        },
        { label: t('overview.kpis.schools'), value: num(totals.schools), sub: t('overview.kpis.schoolsSub') },
        {
          label: t('overview.kpis.deflection'),
          value: rate(totals.deflectionRate) ?? t('overview.none'),
          sub: t('overview.kpis.deflectionSub'),
        },
        {
          label: t('overview.kpis.helpful'),
          value: rate(totals.helpfulRate) ?? t('overview.none'),
          sub: t('overview.kpis.helpfulSub', { up: num(totals.thumbsUp), down: num(totals.thumbsDown) }),
        },
        {
          label: t('overview.kpis.noAnswer'),
          value: rate(totals.noAnswerRate) ?? t('overview.none'),
          sub: t('overview.kpis.noAnswerSub', { count: totals.noAnswer }),
        },
        {
          label: t('overview.kpis.cost'),
          value: usd(totals.costUsd),
          sub: totals.questions
            ? t('overview.kpis.costSub', { amount: usd(totals.costUsd / totals.questions) })
            : t('overview.kpis.costSubEmpty'),
        },
        {
          label: t('overview.kpis.cacheHit'),
          value: rate(totals.cacheHitRatio) ?? t('overview.none'),
          sub: t('overview.kpis.cacheHitSub'),
        },
      ]
    : null;

  const dateInput = (key: 'from' | 'to', value: string) => (
    <label className="date-range-field">
      <span>{t(`overview.range.${key}`)}</span>
      <input type="date" value={value} max={today} onChange={(e) => setF({ [key]: e.target.value })} />
    </label>
  );

  return (
    <>
      {s && (!s.enabled || !s.connected) && (
        <div className="callout callout--warn" role="status">
          {!s.enabled ? t('overview.unavailable.disabled') : t('overview.unavailable.notConnected')}{' '}
          <Link
            to={!s.enabled ? '/support/assistant/settings#assistant-enabled' : '/support/assistant/settings#assistant-connection'}
            className="link"
          >
            {t('areas.settings')}
          </Link>
        </div>
      )}

      {/* One toolbar: quick periods, then the exact range (a custom range leaves no period selected). */}
      <div className="toolbar" role="group" aria-label={t('overview.range.label')}>
        <Seg<Preset | ''>
          size="sm"
          label={t('overview.range.label')}
          options={PRESETS.map((p) => [p, t(`overview.range.${p}`)] as const)}
          value={preset}
          onChange={(p) => (p === 'd30' ? setF({ from: '', to: '' }) : p && setF({ from: shiftDay(today, 1 - PRESET_DAYS[p]), to: '' }))}
        />
        <div className="date-range">
          {dateInput('from', from || o?.from || '')}
          <span className="date-range-sep" aria-hidden="true">
            –
          </span>
          {dateInput('to', to || o?.to || '')}
        </div>
      </div>

      {q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          {kpis ? <KpiRow items={kpis} /> : <KpiSkeletons n={8} />}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
            <Card
              title={t('overview.daily.title')}
              sub={o ? t('overview.daily.sub', { from: dayLabel(o.from), to: dayLabel(o.to) }) : undefined}
              style={{ flex: '2 1 520px', minWidth: 0 }}
            >
              <div aria-busy={q.isPlaceholderData} style={{ opacity: q.isPlaceholderData ? 0.6 : 1 }}>
                {o ? <DailyChart o={o} /> : <Skeleton h={170} style={{ marginTop: 16 }} />}
              </div>
            </Card>
            <div style={{ flex: '1 1 300px', minWidth: 0 }}>{o ? <BudgetCard o={o} /> : <SkeletonRows rows={3} h={22} />}</div>
          </div>
          <div className="grid-2">
            <Card title={t('overview.articles.title')}>
              {o ? (
                <Ranked
                  rows={o.topArticles.map((a) => ({
                    key: a.slug,
                    label: a.title,
                    value: a.citations,
                    valueText: t('overview.articles.count', { count: a.citations }),
                  }))}
                  caption={t('overview.articles.caption')}
                  head={[t('overview.articles.article'), t('overview.articles.citations')]}
                  empty={t('overview.articles.empty')}
                />
              ) : (
                <SkeletonRows rows={5} h={22} />
              )}
            </Card>
            <Card title={t('overview.screens.title')}>
              {o ? (
                <Ranked
                  rows={o.topScreens.map((s) => ({
                    key: s.screen,
                    label: screenLabel(s.screen),
                    value: s.questions,
                    valueText: t('overview.screens.count', { count: s.questions }),
                  }))}
                  caption={t('overview.screens.caption')}
                  head={[t('overview.screens.screen'), t('overview.screens.questions')]}
                  empty={t('overview.screens.empty')}
                />
              ) : (
                <SkeletonRows rows={5} h={22} />
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
