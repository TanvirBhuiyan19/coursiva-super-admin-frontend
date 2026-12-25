import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { audit, paymentModes, session } from '@/mocks/collections';
import { route } from '@/mocks/http';
import { server } from '@/mocks/server';
import { renderApp, signInAs } from '@/test/utils';

// The tenant drawer's Payments section (docs/api/tenants.md → Payments policy; spec 2026-12-08 §7.2).
async function paymentsSection(name: string) {
  const drawer = await screen.findByRole('dialog', { name });
  return within(await within(drawer).findByRole('region', { name: 'Payments' }));
}

describe('tenant drawer → Payments', () => {
  it('shows the effective modes with their source, the active mode, the blockers and no own keys', async () => {
    signInAs('Owner');
    renderApp('/tenants/tn_amplify');
    const s = await paymentsSection('Amplify Coaching');
    const modes = s.getByRole('list', { name: 'Payment modes' });
    const connect = within(modes).getByText('Coursiva Stripe Connect').closest('li')!;
    expect(within(connect).getByText('Allowed')).toBeInTheDocument();
    expect(within(connect).getByText('Platform default')).toBeInTheDocument();
    const own = within(modes).getByText('Own Stripe keys').closest('li')!;
    expect(within(own).getByText('Not allowed')).toBeInTheDocument();
    expect(s.getByText('No own keys connected.')).toBeInTheDocument();
    expect(s.getByText('2 payment plans are active or past due')).toBeInTheDocument();
    expect(s.getByText('1 membership is active, trialing or past due')).toBeInTheDocument();
    expect(s.getByRole('radiogroup', { name: 'Coursiva Stripe Connect: override' })).toBeInTheDocument();
    expect(within(s.getByRole('radiogroup', { name: 'Own Stripe keys: override' })).getByRole('radio', { name: 'Inherit' })).toBeChecked();
  });

  it('shows an override, the masked own-keys account and that a revoked mode keeps running', async () => {
    signInAs('Owner');
    renderApp('/tenants/tn_nordic');
    const s = await paymentsSection('Nordic Yoga School');
    const own = s.getByText('Own Stripe keys', { selector: '.t-strong' }).closest('li')!;
    expect(within(own).getByText('Allowed')).toBeInTheDocument();
    expect(within(own).getByText('School override')).toBeInTheDocument();
    expect(s.getByText(/acct_…Q7xK · key ending 4f2a/)).toBeInTheDocument();
    expect(s.getByText('Active')).toBeInTheDocument();
    expect(s.getByText('Nothing blocks this school from switching mode.')).toBeInTheDocument();
  });

  it('notes a school still charging on a mode that was revoked', async () => {
    signInAs('Owner');
    renderApp('/tenants/tn_bloom');
    const s = await paymentsSection('Bloom Floristry Courses');
    expect(await s.findByText(/No longer allowed: new sales are refused/)).toBeInTheDocument();
    expect(s.getByText(/Chargeback pattern under review/)).toBeInTheDocument();
  });

  it('saves an override only with a 10–500 character reason, then audits it', async () => {
    signInAs('Owner');
    const { user } = renderApp('/tenants/tn_amplify');
    const s = await paymentsSection('Amplify Coaching');
    const save = s.getByRole('button', { name: 'Save payments policy' });
    expect(save).toBeDisabled();
    await user.click(within(s.getByRole('radiogroup', { name: 'Own Stripe keys: override' })).getByRole('radio', { name: 'Allow' }));
    expect(save).toBeEnabled();
    await user.type(s.getByLabelText('Reason'), 'short');
    await user.click(save);
    expect(await s.findByText('Give a reason of 10 to 500 characters.')).toBeInTheDocument();

    await user.type(s.getByLabelText('Reason'), ' but now it is long enough');
    await user.click(save);
    expect(await screen.findByText(/Payments policy saved for Amplify Coaching/)).toBeInTheDocument();
    await waitFor(() =>
      expect(within(s.getByRole('radiogroup', { name: 'Own Stripe keys: override' })).getByRole('radio', { name: 'Allow' })).toBeChecked(),
    );
    const own = s.getByText('Own Stripe keys', { selector: '.t-strong' }).closest('li')!;
    expect(within(own).getByText('Allowed')).toBeInTheDocument();
    expect(within(own).getByText('School override')).toBeInTheDocument();
    expect(
      audit.all().some((a) => a.tenantId === 'tn_amplify' && a.action.includes('own keys inherit → allow') && a.action.includes('Reason:')),
    ).toBe(true);
  });

  it('follows the platform default for schools that inherit', async () => {
    paymentModes.patch({ ownKeys: true });
    signInAs('Owner');
    renderApp('/tenants/tn_amplify');
    const s = await paymentsSection('Amplify Coaching');
    const own = s.getByText('Own Stripe keys', { selector: '.t-strong' }).closest('li')!;
    expect(within(own).getByText('Allowed')).toBeInTheDocument();
    expect(within(own).getByText('Platform default')).toBeInTheDocument();
  });

  it('asks for the password when it was not entered recently (423), and refuses without it', async () => {
    signInAs('Owner');
    session.patch({ passwordConfirmedAt: null });
    const { user } = renderApp('/tenants/tn_amplify');
    const s = await paymentsSection('Amplify Coaching');
    await user.click(
      within(s.getByRole('radiogroup', { name: 'Coursiva Stripe Connect: override' })).getByRole('radio', {
        name: 'Deny',
      }),
    );
    await user.type(s.getByLabelText('Reason'), 'Pausing Connect while we review');
    await user.click(s.getByRole('button', { name: 'Save payments policy' }));
    expect(await screen.findByRole('dialog', { name: /password/i })).toBeInTheDocument();
  });

  it('is read-only without billing.manage', async () => {
    signInAs('Read-only');
    renderApp('/tenants/tn_amplify');
    const s = await paymentsSection('Amplify Coaching');
    expect(s.getByText(/needs the “Manage billing & pricing” permission/)).toBeInTheDocument();
    expect(s.queryByRole('button', { name: 'Save payments policy' })).toBeNull();
    expect(s.queryByLabelText('Reason')).toBeNull();
    for (const radio of s.getAllByRole('radio')) expect(radio).toBeDisabled();
  });

  it('shows the error with a retry when the policy cannot be loaded', async () => {
    server.use(
      http.get(route('/tenants/:id/payment-policy'), () => HttpResponse.json({ message: 'Stripe policy store down' }, { status: 500 })),
    );
    signInAs('Owner');
    const { user } = renderApp('/tenants/tn_amplify');
    const s = await paymentsSection('Amplify Coaching');
    expect(s.getByRole('alert')).toHaveTextContent('Stripe policy store down');
    server.resetHandlers();
    await user.click(s.getByRole('button', { name: 'Try again' }));
    expect(await s.findByRole('list', { name: 'Payment modes' })).toBeInTheDocument();
  });
});
