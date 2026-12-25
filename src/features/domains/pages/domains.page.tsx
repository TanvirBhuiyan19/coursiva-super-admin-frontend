import { lazy, Suspense } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { LoadingRegion, Screen, SkTable } from '@/components/ui';
import { SectionedPage } from '@/components/ui/Sectioned';
import { useT } from '../i18n';

// Each area loads on first visit, so the screen's chunk stays small.
const RegistrationsView = lazy(() => import('../views/RegistrationsView'));
const TasksView = lazy(() => import('../views/TasksView'));
const OrdersView = lazy(() => import('../views/OrdersView'));
const SettingsView = lazy(() => import('../views/SettingsView'));

const AREAS = ['registrations', 'tasks', 'orders', 'settings'] as const;
type Area = (typeof AREAS)[number];
const pathOfArea = (a: Area) => (a === 'registrations' ? '/domains' : `/domains/${a}`);
/** 24×24 icon paths for the section tabs. */
const ICONS: Record<Area, string> = {
  registrations:
    'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z',
  tasks: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  orders: 'M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0',
  settings: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
};

/**
 * Domains: registrations (`/domains`, `/domains/{id}` opens one), registrar tasks, orders and settings — one screen,
 * one nav entry (with the open-task badge), its areas as nested routes shown with the standard section tab bar.
 */
export default function DomainsPage() {
  const t = useT();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const segment = pathname.split('/')[2] ?? '';
  const active: Area = AREAS.find((a) => a !== 'registrations' && a === segment) ?? 'registrations';
  return (
    <Screen max={1250} label={t('areas.label')}>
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
              <SkTable cols={['2fr', '1fr', '1fr', 120]} toolbar />
            </LoadingRegion>
          }
        >
          <Routes>
            <Route path="tasks" element={<TasksView />} />
            <Route path="orders" element={<OrdersView />} />
            <Route path="settings" element={<SettingsView />} />
            <Route path="*" element={<RegistrationsView />} />
          </Routes>
        </Suspense>
      </SectionedPage>
    </Screen>
  );
}
