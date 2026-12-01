import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Card, ErrorState, Kpi, Screen, Skeleton, SkeletonRows } from '@/components/ui';
import { SectionedPage, SectionPanel } from '@/components/ui/Sectioned';
import { SECTION_IDS } from '@/app/deepLinks';
import { num } from '@/lib/format';
import { useSection } from '@/lib/useSection';
import { useBlogSummary } from '../blog/api';
import { PostsSection } from '../blog/components/PostsSection';
import { useT } from '../blog/i18n';
import '../blog/blog.css';

// The editor (Lexical) and the less used sections load on first visit.
const PostEditor = lazy(() => import('../blog/editor/PostEditor'));
const TaxonomySection = lazy(() => import('../blog/components/TaxonomySection'));
const AuthorsSection = lazy(() => import('../blog/components/AuthorsSection'));
const SubscribersSection = lazy(() => import('../blog/components/SubscribersSection'));

const SECTIONS = SECTION_IDS.blog;
const ICONS: Record<(typeof SECTIONS)[number], string> = {
  posts: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z',
  taxonomy: 'M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82zM7 7h.01',
  authors: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  subscribers: 'M4 4h16v16H4zM22 6l-10 7L2 6',
};

/** The blog's KPIs: views (30 days, with change), subscribers, new subscribers, the top post and published posts. */
function BlogKpis() {
  const t = useT();
  const s = useBlogSummary();
  if (s.error) return <ErrorState compact error={s.error} onRetry={() => void s.refetch()} />;
  if (!s.data)
    return (
      <div className="grid-kpi" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="card card--tight">
            <Skeleton h={12} w="50%" />
            <Skeleton h={24} w="60%" style={{ marginTop: 10 }} />
          </div>
        ))}
      </div>
    );
  const d = s.data;
  const change = d.viewsChangePct;
  return (
    <section className="grid-kpi" aria-label={t('kpis.label')}>
      <Kpi
        label={t('kpis.views')}
        value={num(d.views30d)}
        sub={
          change === null ? (
            t('kpis.viewsNoHistory')
          ) : (
            <span style={{ color: change < 0 ? 'var(--rFg)' : 'var(--gFg)', fontWeight: 600 }}>
              {t('kpis.viewsChange', { pct: `${change > 0 ? '+' : ''}${String(change)}` })}
            </span>
          )
        }
      />
      <Kpi label={t('kpis.subscribers')} value={num(d.subscribersActive)} sub={t('kpis.subscribersSub')} />
      <Kpi label={t('kpis.new')} value={num(d.subscribers30d)} sub={t('kpis.newSub')} />
      <Kpi
        label={t('kpis.top')}
        value={
          d.topPost ? (
            <span className="kpi-value--sm ellipsis" style={{ display: 'block' }} title={d.topPost.title}>
              {d.topPost.title}
            </span>
          ) : (
            t('dash')
          )
        }
        sub={d.topPost ? t('kpis.topSub', { count: d.topPost.views }) : t('kpis.topNone')}
      />
      <Kpi label={t('kpis.published')} value={num(d.postsPublished)} sub={t('kpis.publishedSub')} />
    </section>
  );
}

function BlogHome() {
  const t = useT();
  const [section, setSection, sectionHref] = useSection(SECTIONS, 'posts');
  return (
    <Screen label={t('title')}>
      <p className="note" style={{ margin: 0 }}>
        {t('intro')}
      </p>
      <BlogKpis />
      <SectionedPage
        sections={SECTIONS.map((id) => ({ id, label: t(`sections.${id}`), icon: ICONS[id] }))}
        active={section}
        onChange={setSection}
        label={t('sections.nav')}
        href={sectionHref}
      >
        <SectionPanel active={section === 'posts'}>{section === 'posts' && <PostsSection />}</SectionPanel>
        <Suspense
          fallback={
            <Card>
              <SkeletonRows rows={6} />
            </Card>
          }
        >
          <SectionPanel active={section === 'taxonomy'}>{section === 'taxonomy' && <TaxonomySection />}</SectionPanel>
          <SectionPanel active={section === 'authors'}>{section === 'authors' && <AuthorsSection />}</SectionPanel>
          <SectionPanel active={section === 'subscribers'}>{section === 'subscribers' && <SubscribersSection />}</SectionPanel>
        </Suspense>
      </SectionedPage>
    </Screen>
  );
}

/**
 * Website → Blog (backend-golang/docs/marketing-blog-spec.md §5): the posts list, categories & tags, authors and
 * newsletter subscribers at `/website/blog?section=…`; the full-page editor at `/website/blog/posts/new` and `/{id}`.
 */
export default function BlogPage() {
  return (
    <Routes>
      <Route
        path="posts/:id"
        element={
          <Suspense fallback={<SkeletonRows rows={10} h={22} />}>
            <PostEditor />
          </Suspense>
        }
      />
      <Route path="*" element={<BlogHome />} />
    </Routes>
  );
}
