import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { audit, paymentModes } from '@/mocks/collections';
import { route } from '@/mocks/http';
import { server } from '@/mocks/server';
import { renderApp, signInAs } from '@/test/utils';

// Settings → Payments (docs/api/settings.md → Payments): the platform default of which payment modes schools may use.
const card = async () => within(await screen.findByRole('region', { name: 'How schools take payments' }));

describe('console settings → Payments', () => {
  it('shows a loading region first, then the two switches with their explanations', async () => {
    signInAs('Owner');
    renderApp('/settings?section=payments');
    expect(await screen.findByRole('status', { name: 'Loading payment modes' })).toBeInTheDocument();
    const c = await card();
    expect(await c.findByRole('switch', { name: 'Coursiva Stripe Connect' })).toBeChecked();
    expect(c.getByRole('switch', { name: 'Schools’ own Stripe keys' })).not.toBeChecked();
    expect(c.getByText(/Learners pay through Coursiva’s Stripe platform account/)).toBeInTheDocument();
    expect(c.getByText(/Money goes straight to them/)).toBeInTheDocument();
    expect(c.queryByRole('button', { name: 'Save…' })).toBeNull();
  });

  it('saves only with a reason of 10–500 characters, then persists and audits', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=payments');
    const c = await card();
    await user.click(await c.findByRole('switch', { name: 'Schools’ own Stripe keys' }));
    await user.click(c.getByRole('button', { name: 'Save…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Why are you changing this?' });
    await user.type(within(dialog).getByLabelText('Reason'), 'too short');
    await user.click(within(dialog).getByRole('button', { name: 'Save payment modes' }));
    expect(await within(dialog).findByText('Give a reason of 10 to 500 characters.')).toBeInTheDocument();
    expect(paymentModes.get().ownKeys).toBe(false);

    await user.type(within(dialog).getByLabelText('Reason'), ' — now long enough');
    await user.click(within(dialog).getByRole('button', { name: 'Save payment modes' }));
    expect(await screen.findByText(/Payment modes saved/)).toBeInTheDocument();
    await waitFor(() => expect(paymentModes.get()).toEqual({ connect: true, ownKeys: true }));
    expect(screen.queryByRole('dialog', { name: 'Why are you changing this?' })).toBeNull();
    expect(
      audit
        .all()
        .some((a) => a.action.startsWith("Updated school payment modes: schools' own Stripe keys on") && a.action.includes('Reason:')),
    ).toBe(true);
  });

  it('warns when both modes are off', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=payments');
    const c = await card();
    await user.click(await c.findByRole('switch', { name: 'Coursiva Stripe Connect' }));
    expect(c.getByRole('status')).toHaveTextContent(/Both modes are off/);
  });

  it('is read-only without the settings permission', async () => {
    signInAs('Read-only');
    renderApp('/settings?section=payments');
    const c = await card();
    expect(await c.findByRole('switch', { name: 'Coursiva Stripe Connect' })).toBeDisabled();
    expect(c.getByRole('switch', { name: 'Schools’ own Stripe keys' })).toBeDisabled();
    expect(c.getByText(/Changing them needs the “Manage platform settings” permission/)).toBeInTheDocument();
  });

  it('shows the error with a retry when loading fails', async () => {
    server.use(http.get(route('/settings/payments'), () => HttpResponse.json({ message: 'Down for maintenance' }, { status: 500 })));
    signInAs('Owner');
    const { user } = renderApp('/settings?section=payments');
    expect(await screen.findByRole('alert')).toHaveTextContent('Down for maintenance');
    server.resetHandlers();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('switch', { name: 'Coursiva Stripe Connect' })).toBeInTheDocument();
  });
});
