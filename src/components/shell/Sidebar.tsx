import { Suspense, useEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { preloadScreen } from '@/app/pages';
import { NAV, navScreenOf, pathOf, screenById, type ScreenDef, type ScreenId } from '@/app/screens';
import { useSession } from '@/features/auth/api';
import { useCan } from '@/features/auth/useCan';
import { DomainTasksBadge } from '@/features/domains';
import { useNavBadges } from '@/features/shell/api';
import { useT } from '@/features/shell/i18n';
import { avatarColor, initials } from '@/lib/format';
import { cx } from '@/lib/cx';
import { useUi } from '@/store/ui';
import { Icon } from '../ui/Icon';
import { Avatar } from '../ui/Misc';
import { BrandMark } from './BrandMark';
import { useBrand } from './useBrand';

const CHEVRON = '▶';

/**
 * Scrolls the nav (never the page) so the active entry is in view — centred when it was out of sight. Returns false
 * while the active entry is a group whose sub-items haven't rendered yet (a deep link expands it on the next render).
 */
function revealActive(nav: HTMLElement): boolean {
  const el = nav.querySelector<HTMLElement>('.sb-sub.is-active') ?? nav.querySelector<HTMLElement>('.sb-item.is-active');
  if (!el) return false;
  if (el.getAttribute('aria-expanded') === 'false') return false;
  const box = nav.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  if (r.top >= box.top + 8 && r.bottom <= box.bottom - 8) return true;
  nav.scrollTop += r.top - box.top - (box.height - r.height) / 2;
  return true;
}

export default function Sidebar({ screen: current }: { screen: ScreenDef | undefined }) {
  const t = useT();
  // A screen without an entry of its own (the legal editor) highlights its parent's entry.
  const screen = navScreenOf(current, useLocation().pathname);
  const can = useCan();
  const { data: user } = useSession();
  const { data: badges } = useNavBadges({ enabled: can('support.view') });
  // The sidebar is dark in both themes, so it prefers the logo for dark backgrounds.
  const brand = useBrand(t('brand'), 'dark');
  const navOpen = useUi((s) => s.navOpen);
  const toggleNavGroup = useUi((s) => s.toggleNavGroup);
  const closeMobile = () => useUi.getState().set({ mobileNav: false });

  // Deep links (e.g. /platform/media) expand the group that owns the screen.
  useEffect(() => {
    const parent = NAV.flatMap((g) => g.items).find((it) => it.subs?.some((x) => x.screen === screen?.id));
    if (parent) toggleNavGroup(parent.id, true);
  }, [screen?.id, toggleNavGroup]);

  // The selected entry is always in view: on first load and after every navigation, once its group has expanded.
  const navRef = useRef<HTMLElement>(null);
  const pendingReveal = useRef(true);
  useEffect(() => {
    pendingReveal.current = true;
  }, [screen?.id]);
  useEffect(() => {
    const nav = navRef.current;
    if (!pendingReveal.current || !nav || !revealActive(nav)) return undefined;
    pendingReveal.current = false;
    // Late layout (fonts, badges, entries gated on data) can push the entry back out: follow it briefly, and stop as
    // soon as the user scrolls the nav themselves.
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      revealActive(nav);
    });
    ro.observe(nav);
    for (const child of Array.from(nav.children)) ro.observe(child);
    const stop = () => {
      ro.disconnect();
    };
    const timer = setTimeout(stop, 1500);
    const opts = { once: true, passive: true } as const;
    nav.addEventListener('wheel', stop, opts);
    nav.addEventListener('touchstart', stop, opts);
    nav.addEventListener('keydown', stop, opts);
    return () => {
      stop();
      clearTimeout(timer);
      nav.removeEventListener('wheel', stop);
      nav.removeEventListener('touchstart', stop);
      nav.removeEventListener('keydown', stop);
    };
  }, [screen?.id, navOpen]);

  // Brighten the (always visible) thin scrollbar while the nav is scrolling.
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      el.setAttribute('data-scrolling', '');
      clearTimeout(timer);
      timer = setTimeout(() => el.removeAttribute('data-scrolling'), 700);
    };
    el.addEventListener('scroll', onScroll, true);
    return () => {
      el.removeEventListener('scroll', onScroll, true);
      clearTimeout(timer);
    };
  }, []);

  const visible = (id: Parameters<typeof pathOf>[0]) => can(screenById[id].permission);
  // Hover/focus is a strong signal the user is about to navigate: fetch the page's code + data now.
  const intent = (id: ScreenId) => ({ onMouseEnter: () => preloadScreen(id), onFocus: () => preloadScreen(id) });
  return (
    <aside className="sidebar" ref={ref} aria-label={t('sidebar.label')}>
      <Link to="/" className="sb-brand" onClick={closeMobile} aria-label={t('sidebar.homeLabel', { name: brand.name })}>
        <BrandMark logo={brand.logo} logoImage={brand.logoImage} name={brand.name} />
        <div className="min0">
          {!brand.logo && <div className="sb-name">{brand.name}</div>}
          <div className="sb-tag">{t('sidebar.tagline')}</div>
        </div>
      </Link>
      <nav className="sb-nav" ref={navRef}>
        {NAV.map((grp) => {
          const items = grp.items
            .map((it) => ({ ...it, subs: it.subs?.filter((s) => visible(s.screen)) }))
            .filter((it) => (it.screen ? visible(it.screen) : (it.subs?.length ?? 0) > 0));
          if (!items.length) return null;
          return (
            <div key={grp.id}>
              <div className="sb-group-label" id={`nav-${grp.id}`}>
                {grp.label}
              </div>
              <ul className="sb-items" aria-labelledby={`nav-${grp.id}`}>
                {items.map((it) => {
                  if (it.screen) {
                    return (
                      <li key={it.id}>
                        <NavLink
                          {...intent(it.screen)}
                          to={pathOf(it.screen)}
                          end={it.screen === 'overview'}
                          onClick={closeMobile}
                          className={({ isActive }) => cx('sb-item', isActive && 'is-active')}
                        >
                          <Icon d={it.icon} />
                          <span className="sb-item-label">{it.label}</span>
                          {it.id === 'domains' && (
                            // Open registrar tasks; loads after the shell (its code is off the critical path).
                            <Suspense fallback={null}>
                              <DomainTasksBadge />
                            </Suspense>
                          )}
                        </NavLink>
                      </li>
                    );
                  }
                  const subs = it.subs ?? [];
                  const active = subs.some((s) => s.screen === screen?.id);
                  const open = navOpen.includes(it.id);
                  // Open tickets: on the Tickets sub-item, and on the Support group while it is collapsed.
                  const tickets = it.id === 'support' ? (badges?.support ?? 0) : 0;
                  return (
                    <li key={it.id}>
                      <button
                        type="button"
                        className={cx('sb-item', active && 'is-active')}
                        aria-expanded={open}
                        aria-controls={`nav-sub-${it.id}`}
                        onClick={() => toggleNavGroup(it.id)}
                      >
                        <Icon d={it.icon} />
                        <span className="sb-item-label">{it.label}</span>
                        {!open && tickets > 0 && (
                          <span className="sb-badge" aria-label={t('sidebar.openTickets', { count: tickets })}>
                            {tickets}
                          </span>
                        )}
                        <span className={cx('sb-chev', open && 'is-open')} aria-hidden="true">
                          {CHEVRON}
                        </span>
                      </button>
                      {open && (
                        <ul className="sb-subs" id={`nav-sub-${it.id}`}>
                          {subs.map((s) => (
                            <li key={s.screen}>
                              <NavLink
                                {...intent(s.screen)}
                                to={pathOf(s.screen)}
                                // Tickets (/support) must not stay active on its sibling AI assistant (/support/assistant).
                                end={subs.some((o) => o !== s && pathOf(o.screen).startsWith(`${pathOf(s.screen)}/`))}
                                onClick={closeMobile}
                                className={({ isActive }) => cx('sb-sub', (isActive || s.screen === screen?.id) && 'is-active')}
                              >
                                <i aria-hidden="true" />
                                {s.label}
                                {s.screen === 'support' && tickets > 0 && (
                                  <span className="sb-badge" aria-label={t('sidebar.openTickets', { count: tickets })}>
                                    {tickets}
                                  </span>
                                )}
                              </NavLink>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      {user && (
        <div className="sb-user">
          <Avatar text={initials(user.name)} color={avatarColor(user.id)} size={30} round fontSize={12} />
          <div className="min0">
            <div className="sb-user-name ellipsis">{user.name}</div>
            <div className="sb-user-role">{user.role === 'Owner' ? t('sidebar.platformOwner') : user.role}</div>
          </div>
        </div>
      )}
    </aside>
  );
}
