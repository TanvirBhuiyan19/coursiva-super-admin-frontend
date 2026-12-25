import { Bar, Drawer, Empty, ErrorState, Kpi, LoadingRegion, Seg, Skeleton, SkChart, SkKpis } from '@/components/ui';
import { formatDay, num } from '@/lib/format';
import { usePost, usePostStats } from '../api';
import { useT } from '../i18n';
import { readTime } from '../rules';
import { BLOG_STATS_DAYS, type BlogPostStats } from '../../types';

type Days = `${(typeof BLOG_STATS_DAYS)[number]}`;
const DAY_OPTIONS = BLOG_STATS_DAYS.map((d) => String(d) as Days);
/** A `YYYY-MM-DD` day as a label (noon UTC, so no time zone moves it to the neighbouring day). */
const dayLabel = (day: string) => formatDay(`${day}T12:00:00Z`);

/** Views (wide column) and reads (inner column) per day; a screen-reader table carries every figure. */
function DailyChart({ s, n }: { s: BlogPostStats; n: number }) {
  const t = useT();
  const peak = Math.max(1, ...s.daily.map((d) => d.views));
  if (!s.daily.some((d) => d.views)) return <Empty>{t('stats.chartEmpty')}</Empty>;
  const ticks = new Set([0, Math.floor((s.daily.length - 1) / 2), s.daily.length - 1]);
  return (
    <figure style={{ margin: 0 }}>
      <div aria-hidden="true">
        <div className="hstack t-xs muted" style={{ gap: 14, marginBottom: 6 }}>
          <span className="hstack" style={{ gap: 5 }}>
            <span className="wb-key wb-key--views" />
            {t('stats.views')}
          </span>
          <span className="hstack" style={{ gap: 5 }}>
            <span className="wb-key wb-key--reads" />
            {t('stats.reads')}
          </span>
          <span className="faint" style={{ marginLeft: 'auto' }}>
            {t('stats.peak', { count: peak })}
          </span>
        </div>
        <div className="wb-chart" style={{ gap: s.daily.length > 45 ? 1 : 3 }}>
          {s.daily.map((d) => (
            <div key={d.day} className="wb-chart-col" title={`${dayLabel(d.day)}: ${num(d.views)} / ${num(d.reads)}`}>
              <div className="wb-chart-views" style={{ height: `${String(Math.round((d.views / peak) * 100))}%` }} />
              <div className="wb-chart-reads" style={{ height: `${String(Math.round((d.reads / peak) * 100))}%` }} />
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', marginTop: 6 }}>
          {s.daily.map((d, i) => (
            <div key={d.day} className="faint" style={{ flex: 1, minWidth: 0, fontSize: 10.5, whiteSpace: 'nowrap' }}>
              {ticks.has(i) ? (
                <span
                  style={{
                    display: 'block',
                    transform: i === s.daily.length - 1 ? 'translateX(-100%)' : i ? 'translateX(-50%)' : undefined,
                  }}
                >
                  {dayLabel(d.day)}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </div>
      <div className="sr-only">
        <table>
          <caption>{t('stats.chart', { n })}</caption>
          <thead>
            <tr>
              <th scope="col">{t('stats.day')}</th>
              <th scope="col">{t('stats.views')}</th>
              <th scope="col">{t('stats.reads')}</th>
            </tr>
          </thead>
          <tbody>
            {s.daily.map((d) => (
              <tr key={d.day}>
                <th scope="row">{d.day}</th>
                <td>{num(d.views)}</td>
                <td>{num(d.reads)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/** Per-post stats: views and reads per day (7/30/90 days), top sources, newsletter subscribers and average read time. */
export function StatsDrawer({
  postId,
  days,
  onDays,
  onClose,
}: {
  postId: string;
  days: string;
  onDays: (d: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const n = (DAY_OPTIONS as readonly string[]).includes(days) ? Number(days) : 30;
  const post = usePost(postId);
  const stats = usePostStats(postId, n);
  const label = t('stats.title', { title: post.data?.title ?? '' });
  return (
    <Drawer onClose={onClose} label={label} width={560}>
      <div className="hstack" style={{ gap: 12, alignItems: 'flex-start' }}>
        <h2 className="display min0" style={{ flex: 1, margin: 0, fontSize: 16, fontWeight: 700, overflowWrap: 'anywhere' }}>
          {post.data ? label : <Skeleton h={20} w="60%" />}
        </h2>
        <button type="button" className="close-x" aria-label={t('stats.close')} onClick={onClose}>
          ×
        </button>
      </div>
      <div className="stack" style={{ gap: 16, marginTop: 14 }}>
        <Seg
          label={t('stats.range')}
          options={DAY_OPTIONS.map((d) => [d, t('stats.days', { n: d })] as const)}
          value={String(n) as Days}
          onChange={onDays}
        />
        {post.data && post.data.status !== 'Published' && (
          <p className="t-sm muted" style={{ margin: 0 }}>
            {t('stats.draft')}
          </p>
        )}
        {post.error ? (
          <ErrorState compact error={post.error} onRetry={() => void post.refetch()} />
        ) : stats.error ? (
          <ErrorState compact error={stats.error} onRetry={() => void stats.refetch()} />
        ) : !stats.data ? (
          <LoadingRegion>
            <div className="stack" style={{ gap: 16 }}>
              <SkKpis count={3} />
              <SkChart h={180} />
            </div>
          </LoadingRegion>
        ) : (
          <div className="stack" style={{ gap: 16 }} aria-busy={stats.isFetching || undefined}>
            <div className="grid-kpi">
              <Kpi label={t('stats.views')} value={num(stats.data.daily.reduce((a, d) => a + d.views, 0))} />
              <Kpi label={t('stats.signups')} value={num(stats.data.signups)} />
              <Kpi
                label={t('stats.readTime')}
                value={stats.data.avgReadSeconds === null ? t('dash') : readTime(stats.data.avgReadSeconds)}
              />
            </div>
            <DailyChart s={stats.data} n={n} />
            <div>
              <h3 className="drawer-section" style={{ marginTop: 0 }}>
                {t('stats.sources')}
              </h3>
              {stats.data.sources.length === 0 ? (
                <p className="t-sm muted" style={{ margin: 0 }}>
                  {t('stats.sourcesEmpty')}
                </p>
              ) : (
                <ul className="plain-list stack" style={{ gap: 10 }} aria-label={t('stats.sources')}>
                  {stats.data.sources.map((x) => {
                    const top = Math.max(1, ...stats.data.sources.map((s) => s.views));
                    return (
                      <li key={x.source}>
                        <div className="hstack t-sm" style={{ justifyContent: 'space-between' }}>
                          <span>{x.source}</span>
                          <span className="muted">{t('stats.sourceViews', { views: num(x.views) })}</span>
                        </div>
                        <Bar value={(x.views / top) * 100} size="thin" label={`${x.source}: ${num(x.views)}`} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </Drawer>
  );
}
