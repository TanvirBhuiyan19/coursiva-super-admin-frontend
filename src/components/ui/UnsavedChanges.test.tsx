// A page can hold several guards (cards, rows, a dialog); the router only asks the newest blocker, so a clean
// guard mounted later must not hide a dirty one.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { UnsavedChangesGuard } from './UnsavedChanges';

function page(first: boolean, second: boolean) {
  const router = createMemoryRouter(
    [
      {
        path: '/edit',
        element: (
          <>
            <UnsavedChangesGuard when={first} />
            <UnsavedChangesGuard when={second} />
            <Link to="/elsewhere">Leave</Link>
          </>
        ),
      },
      { path: '/elsewhere', element: <h1>Elsewhere</h1> },
    ],
    { initialEntries: ['/edit'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe('UnsavedChangesGuard', () => {
  it('asks when an earlier guard is dirty and a later one is clean', async () => {
    const router = page(true, false);
    await userEvent.click(screen.getByRole('link', { name: 'Leave' }));
    expect(screen.getByRole('dialog', { name: 'Unsaved changes' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(router.state.location.pathname).toBe('/edit');
    await userEvent.click(screen.getByRole('link', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Discard and leave' }));
    expect(await screen.findByRole('heading', { name: 'Elsewhere' })).toBeInTheDocument();
  });

  it('lets a clean page go without asking', async () => {
    page(false, false);
    await userEvent.click(screen.getByRole('link', { name: 'Leave' }));
    expect(await screen.findByRole('heading', { name: 'Elsewhere' })).toBeInTheDocument();
  });
});
