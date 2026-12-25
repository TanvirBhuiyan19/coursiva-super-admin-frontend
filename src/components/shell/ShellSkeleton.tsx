import { useLocation } from 'react-router-dom';
import { skeletonFor } from '@/app/screens';
import { LoadingRegion, PageSkeleton, Skeleton } from '../ui';

// Same counts as the real nav (3 groups, ~12 visible entries), so the frame holds its size when the session arrives.
const GROUPS = [4, 4, 4];

// The sidebar is dark, so its shapes use the sidebar's own hover tone instead of the page's light grey.
const ON_DARK = { background: 'var(--sbH)' } as const;

/**
 * What a reload shows until the session resolves: the real shell frame (same classes, so every breakpoint — including
 * the off-canvas mobile sidebar — sizes exactly like the app) with a page skeleton in the content area. It knows no
 * session data yet, so it renders no names, permissions or tenants.
 */
export function ShellSkeleton() {
  const { pathname } = useLocation();
  return (
    <LoadingRegion className="shell">
      <aside className="sidebar" aria-hidden="true">
        <div className="sb-brand">
          <Skeleton h={34} w={34} r={8} style={{ ...ON_DARK, flexShrink: 0 }} />
          <Skeleton h={14} w={110} style={ON_DARK} />
        </div>
        <nav className="sb-nav">
          {GROUPS.map((items, g) => (
            <div key={g}>
              <div className="sb-group-label">
                <Skeleton h={10} w={72} style={ON_DARK} />
              </div>
              <ul className="sb-items">
                {Array.from({ length: items }, (_, i) => (
                  <li key={i}>
                    <div className="sb-item">
                      <Skeleton h={16} w={16} r={4} style={{ ...ON_DARK, flexShrink: 0 }} />
                      <Skeleton h={12} w={`${55 + ((g * 4 + i) % 4) * 10}%`} style={ON_DARK} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
      <div className="main">
        {/* Real header classes, so the same media queries apply: the menu button appears and the title shrinks on phones,
            the search pill collapses to an icon, and the new-tenant label drops to a "+"-sized square. */}
        <header className="header" aria-hidden="true">
          <div className="icon-btn menu-btn">
            <Skeleton h={20} w={20} r={4} />
          </div>
          <div className="header-title" style={{ width: 160 }}>
            <Skeleton h={18} />
          </div>
          <div className="spacer" />
          <div className="search-pill" style={{ pointerEvents: 'none' }}>
            <Skeleton h={14} />
          </div>
          <Skeleton h={36} w={36} r={18} style={{ flexShrink: 0 }} />
          <Skeleton h={36} w={36} r={18} style={{ flexShrink: 0 }} />
          <Skeleton h={36} w={36} r={18} style={{ flexShrink: 0 }} />
          <div style={{ display: 'flex', height: 36, flexShrink: 0, borderRadius: 8, overflow: 'hidden' }}>
            <Skeleton h={36} w={36} r={0} />
            <span className="header-new-label">
              <Skeleton h={36} w={74} r={0} />
            </span>
          </div>
        </header>
        <main className="content" id="main">
          <div className="screen">
            <PageSkeleton kind={skeletonFor(pathname)} bare />
          </div>
        </main>
      </div>
    </LoadingRegion>
  );
}

/** The sign-in card's shape, shown while the session resolves on /login. */
export function LoginCardSkeleton() {
  return (
    <div className="auth-page">
      <LoadingRegion className="auth-card card">
        <div className="hstack" style={{ gap: 10, marginBottom: 22 }}>
          <Skeleton h={34} w={34} r={8} style={{ flexShrink: 0 }} />
          <Skeleton h={14} w={110} />
        </div>
        <Skeleton h={22} w="40%" />
        <Skeleton h={12} w="80%" style={{ margin: '10px 0 22px' }} />
        <Skeleton h={12} w={80} />
        <Skeleton h={44} r={8} style={{ margin: '6px 0 16px' }} />
        <Skeleton h={12} w={80} />
        <Skeleton h={44} r={8} style={{ margin: '6px 0 22px' }} />
        <Skeleton h={44} r={8} />
      </LoadingRegion>
    </div>
  );
}
