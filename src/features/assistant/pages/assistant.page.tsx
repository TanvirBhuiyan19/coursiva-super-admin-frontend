import { lazy, Suspense } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Screen, LoadingRegion, SkTable } from '@/components/ui';
import { SectionedPage } from '@/components/ui/Sectioned';
import { useT } from '../i18n';

// Each area loads on first visit, so the screen's chunk stays small.
const OverviewView = lazy(() => import('../views/OverviewView'));
const GapsView = lazy(() => import('../views/GapsView'));
const ArticlesView = lazy(() => import('../views/ArticlesView'));
const ArticleEditor = lazy(() => import('../views/ArticleEditor'));
const SettingsView = lazy(() => import('../views/SettingsView'));

const BASE = '/support/assistant';
const AREAS = ['overview', 'gaps', 'articles', 'settings'] as const;
type Area = (typeof AREAS)[number];
const pathOfArea = (a: Area) => (a === 'overview' ? BASE : `${BASE}/${a}`);
/** 24×24 icon paths for the section tabs. */
const ICONS: Record<Area, string> = {
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  gaps: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01',
  articles: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z',
  settings: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
};

/**
 * The Coursiva Assistant (AI support chat in school dashboards), a tab of Support: usage overview (`/support/assistant`),
 * content gaps, the guide articles it answers from (`/articles`, `/articles/new`, `/articles/{id}`) and its settings.
 */
export default function AssistantPage() {
  const t = useT();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const segment = pathname.split('/')[3] ?? '';
  const active: Area = AREAS.find((a) => a !== 'overview' && a === segment) ?? 'overview';
  return (
    <Screen max={1250} label={t('title')}>
      {/* Tickets and AI assistant are separate items under Support in the sidebar; here only this screen's sections. */}
      <SectionedPage
        sections={AREAS.map((id) => ({ id, label: t(`areas.${id}`), icon: ICONS[id] }))}
        active={active}
        onChange={(a) => void navigate(pathOfArea(a))}
        label={t('areas.label')}
        href={pathOfArea}
      >
        <Suspense
          fallback={
            <LoadingRegion>
              <SkTable cols={['2fr', '1fr', '1fr', 90]} rows={6} />
            </LoadingRegion>
          }
        >
          <Routes>
            <Route path="gaps" element={<GapsView />} />
            <Route path="articles" element={<ArticlesView />} />
            <Route path="articles/new" element={<ArticleEditor />} />
            <Route path="articles/:articleId" element={<ArticleEditor />} />
            <Route path="settings" element={<SettingsView />} />
            <Route path="*" element={<OverviewView />} />
          </Routes>
        </Suspense>
      </SectionedPage>
    </Screen>
  );
}
