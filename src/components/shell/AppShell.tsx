import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { screenForPath, skeletonFor } from '@/app/screens';
import { useSession } from '@/features/auth/api';
import { IdleLock } from '@/features/auth/IdleLock';
import { isIdleLocked } from '@/features/auth/useIdleLock';
import { PasswordConfirmPrompt } from '@/features/auth/PasswordConfirmPrompt';
import { useT } from '@/features/shell/i18n';
import { ProvisionTenantModal } from '@/features/tenants';
import { lazyWithPreload, whenIdle } from '@/lib/lazy';
import { configureSounds, installClickSounds } from '@/lib/sounds';
import { useUi } from '@/store/ui';
import { PageSkeleton } from '../ui';
import Header from './Header';
import Sidebar from './Sidebar';
import Toasts from './Toasts';
import { RouteErrorBoundary } from './RouteErrorBoundary';

// Overlays are lazy (off the critical path) and preloaded when the browser is idle, so they still open instantly.
const CommandPalette = lazyWithPreload(() => import('./CommandPalette'));

export default function AppShell() {
  const t = useT();
  const { pathname } = useLocation();
  const screen = screenForPath(pathname);
  const cmdOpen = useUi((s) => s.cmdOpen);
  const provisionOpen = useUi((s) => s.provisionOpen);
  const mobileNav = useUi((s) => s.mobileNav);
  const setUi = useUi((s) => s.set);
  const content = useRef<HTMLElement>(null);
  const [locked, setLocked] = useState(isIdleLocked);
  // A tab that loads already locked (a reload while locked) renders no shell at all — no navigation, operator or
  // screen data, and no screen requests — until it is unlocked. A lock that engages mid-session keeps the shell
  // mounted (inert, covered by the lock screen) so unsaved work survives the unlock.
  const [shellReady, setShellReady] = useState(() => !isIdleLocked());
  const onLockedChange = useCallback((value: boolean) => {
    setLocked(value);
    if (!value) setShellReady(true);
  }, []);

  // UI sound effects (backend-golang/docs/ui-sounds.md): the platform's choice for the console, from the session user;
  // one delegated click listener for the whole shell. Signing out (unmount) silences them again.
  const sounds = useSession().data?.uiSounds;
  const soundsOn = sounds?.enabled === true;
  const soundsVolume = sounds?.volume;
  useEffect(() => {
    configureSounds({ enabled: soundsOn, volume: soundsVolume });
  }, [soundsOn, soundsVolume]);
  useEffect(() => {
    const uninstall = installClickSounds();
    return () => {
      uninstall();
      configureSounds(null);
    };
  }, []);

  useEffect(() => {
    whenIdle(() => {
      void CommandPalette.preload();
      void ProvisionTenantModal.preload();
    });
  }, []);

  // ⌘K / Ctrl+K toggles the command palette from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        useUi.setState((s) => ({ cmdOpen: !s.cmdOpen }));
      } else if (e.key === 'Escape') {
        useUi.setState({ mobileNav: false });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Document title follows the screen; a new screen starts at the top.
  useEffect(() => {
    document.title = screen ? t('documentTitle', { screen: screen.title }) : t('documentTitleFallback');
    content.current?.scrollTo(0, 0);
  }, [screen, t]);

  // Client-side navigation is silent for assistive tech: when the screen changes (not on first load, and not for
  // in-screen routes like a tenant drawer), move focus to the content and announce the new screen.
  const [announcement, setAnnouncement] = useState('');
  const previousScreen = useRef(screen?.id);
  useEffect(() => {
    if (!screen || screen.id === previousScreen.current) return;
    previousScreen.current = screen.id;
    content.current?.focus({ preventScroll: true });
    setAnnouncement(t('routeAnnouncement', { screen: screen.title }));
  }, [screen, t]);

  if (!shellReady)
    return (
      <>
        {/* The lock screen's own backdrop, shown until its card (needs the session) is ready. */}
        <div className="lock-screen" aria-hidden="true" />
        <IdleLock onLockedChange={onLockedChange} />
      </>
    );

  return (
    // While idle-locked the whole app is inert (no focus, clicks or screen-reader access) behind the lock screen.
    <div className={'shell' + (mobileNav ? ' nav-open' : '')} inert={locked}>
      <a href="#main" className="skip-link">
        {t('skipToContent')}
      </a>
      <Sidebar screen={screen} />
      <div className="sb-backdrop" onClick={() => setUi({ mobileNav: false })} aria-hidden="true" />
      <div className="main">
        <Header screen={screen} />
        <main className="content" id="main" ref={content} tabIndex={-1}>
          <RouteErrorBoundary resetKey={pathname}>
            <Suspense
              fallback={
                <div className="screen">
                  <PageSkeleton kind={skeletonFor(pathname)} />
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </RouteErrorBoundary>
        </main>
      </div>
      <Suspense fallback={null}>
        {cmdOpen && <CommandPalette />}
        {provisionOpen && <ProvisionTenantModal />}
      </Suspense>
      <Toasts />
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      <IdleLock onLockedChange={onLockedChange} />
      <PasswordConfirmPrompt />
    </div>
  );
}
