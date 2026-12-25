import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { route } from '@/mocks/http';
import { server } from '@/mocks/server';
import { renderApp } from '@/test/utils';

/** `/auth/me` stays pending until `settle` is called, then answers 401 (a session that expired during boot). */
function pendingSession() {
  let settle!: () => void;
  const gate = new Promise<void>((resolve) => {
    settle = resolve;
  });
  server.use(
    http.get(route('/auth/me'), async () => {
      await gate;
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 });
    }),
  );
  return settle;
}

describe('boot skeleton', () => {
  it('boot: pending shows ShellSkeleton, then signed-out redirects to /login', async () => {
    const settle = pendingSession();
    const { container, router } = renderApp('/tenants');
    // The real frame (same classes as AppShell), one status region, shapes hidden from assistive tech.
    await waitFor(() => expect(container.querySelector('.shell .sidebar')).not.toBeNull());
    expect(container.querySelector('.shell .main header .skeleton')).not.toBeNull();
    expect(container.querySelector('.shell main.content#main .screen')).not.toBeNull();
    expect(screen.getAllByRole('status', { hidden: true })).toHaveLength(1);
    expect(container.querySelectorAll('.shell .sidebar .sb-item')).toHaveLength(12);
    expect(container.querySelectorAll('.shell .sidebar .sb-group-label')).toHaveLength(3);

    settle();
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(container.querySelector('.shell')).toBeNull();
  });

  it('header skeleton reuses the real header classes so the responsive rules apply', async () => {
    pendingSession();
    const { container } = renderApp('/tenants');
    await waitFor(() => expect(container.querySelector('.shell')).not.toBeNull());
    const header = container.querySelector('.shell .main header.header')!;
    expect(header.querySelector('.header-title .skeleton')).not.toBeNull();
    expect(header.querySelector('.menu-btn .skeleton')).not.toBeNull();
    expect(header.querySelector('.search-pill .skeleton')).not.toBeNull();
    expect(header.querySelector('.header-new-label .skeleton')).not.toBeNull();
  });

  it('boot on an unknown path renders the default table skeleton', async () => {
    pendingSession();
    const { container } = renderApp('/nope');
    await waitFor(() => expect(container.querySelector('.shell')).not.toBeNull());
    expect(container.querySelector('.shell .screen .trow--head')).not.toBeNull();
  });

  it('boot skeleton renders no user data', async () => {
    pendingSession();
    const { container } = renderApp('/tenants');
    await waitFor(() => expect(container.querySelector('.shell')).not.toBeNull());
    expect(container.textContent).toBe('');
  });

  it('/login while pending shows the login card skeleton', async () => {
    pendingSession();
    const { container } = renderApp('/login');
    await waitFor(() => expect(container.querySelector('.auth-page .card .skeleton')).not.toBeNull());
    expect(container.querySelector('.shell')).toBeNull();
    expect(screen.getAllByRole('status', { hidden: true })).toHaveLength(1);
  });
});
