import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { env } from '@/config/env';
import { api } from '@/lib/api/client';
import { audit, session, tenants, type TenantRow } from '@/mocks/collections';
import { route } from '@/mocks/http';
import { server } from '@/mocks/server';
import { renderApp, signInAs } from '@/test/utils';
import { pickedEnd } from './status';

const DAY = 86_400_000;
const ymd = (d: Date) => `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const trialing = (extra: Partial<TenantRow> = {}) =>
  tenants.update('tn_ledger', { status: 'Trial', trialEndsAt: new Date(Date.now() + 10 * DAY).toISOString(), ...extra });

async function openDialog(user: ReturnType<typeof renderApp>['user']) {
  const drawer = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
  await user.click(await within(drawer).findByRole('button', { name: 'Change trial end' }));
  return { drawer, dialog: await screen.findByRole('dialog', { name: 'Change the trial end' }) };
}

describe('change trial end', () => {
  it('ends a trial now: shows the first charge, warns about the card, and converts the school', async () => {
    signInAs('Owner');
    trialing({ cardVerified: true });
    const { user } = renderApp('/tenants/tn_ledger');
    const { drawer, dialog } = await openDialog(user);
    const price = tenants.find('tn_ledger')!.monthlyPrice;
    expect(within(dialog).getByText(new RegExp(`is charged \\$${String(price)} for the first month`))).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'End now (charge today)' })).toBeChecked();
    expect(within(dialog).getByText('Ending now charges the saved card immediately.')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'End trial now' }));
    expect(await screen.findByText('Ended Ledger Finance Academy’s trial — converting now')).toBeInTheDocument();
    expect(tenants.find('tn_ledger')).toMatchObject({ status: 'Active', trialEndsAt: null });
    expect(
      audit.all().some((a) => a.action === "Ended Ledger Finance Academy's trial early (converts now)" && a.category === 'Billing'),
    ).toBe(true);
    expect(screen.queryByRole('dialog', { name: 'Change the trial end' })).not.toBeInTheDocument();
    await waitFor(() => expect(within(drawer).queryByRole('button', { name: 'Change trial end' })).not.toBeInTheDocument());
  });

  it('warns that a school without a card is paused when its trial ends now', async () => {
    signInAs('Owner');
    trialing({ cardVerified: false });
    const { user } = renderApp('/tenants/tn_ledger');
    const { dialog } = await openDialog(user);
    expect(within(dialog).getByText(/There is no card on file: ending now pauses Ledger Finance Academy/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'End trial now' }));
    await waitFor(() =>
      expect(tenants.find('tn_ledger')).toMatchObject({ status: 'Suspended', suspensionReason: 'payment_method_required' }),
    );
  });

  it('ends a trial tomorrow', async () => {
    signInAs('Owner');
    trialing({ cardVerified: true });
    const { user } = renderApp('/tenants/tn_ledger');
    const { dialog } = await openDialog(user);
    await user.click(within(dialog).getByRole('radio', { name: 'End tomorrow' }));
    expect(within(dialog).getByText('The owners are emailed the new date. The card is charged then.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'End trial tomorrow' }));
    expect(await screen.findByText(/^Ledger Finance Academy’s trial now ends /)).toBeInTheDocument();
    const end = new Date(tenants.find('tn_ledger')!.trialEndsAt!).getTime();
    expect(Math.abs(end - (Date.now() + DAY))).toBeLessThan(60_000);
    expect(audit.all().some((a) => a.action.startsWith("Shortened Ledger Finance Academy's trial to "))).toBe(true);
  });

  it('ends a trial on a picked date, between tomorrow and a day before the current end', async () => {
    signInAs('Owner');
    trialing({ cardVerified: true });
    const { user } = renderApp('/tenants/tn_ledger');
    const { dialog } = await openDialog(user);
    await user.click(within(dialog).getByRole('radio', { name: 'Pick a date' }));
    const date = within(dialog).getByLabelText('New trial end');
    expect(date).toHaveAttribute('min', ymd(new Date(Date.now() + DAY)));
    expect(date).toHaveAttribute('max', ymd(new Date(Date.now() + 9 * DAY)));
    await user.click(within(dialog).getByRole('button', { name: 'End trial on …' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/^Pick a date between /);
    expect(tenants.find('tn_ledger')!.status).toBe('Trial');

    const target = new Date(Date.now() + 3 * DAY);
    await user.type(date, ymd(target));
    await user.click(within(dialog).getByRole('button', { name: /^End trial on (?!…)/ }));
    await waitFor(() => {
      const end = new Date(tenants.find('tn_ledger')!.trialEndsAt!);
      expect(ymd(end)).toBe(ymd(target));
    });
  });

  it('shows the server’s 422 inline', async () => {
    signInAs('Owner');
    trialing({ cardVerified: true });
    const msg = 'Lemon Squeezy can’t end a trial immediately. Shorten it to tomorrow or later instead.';
    server.use(
      http.post(route('/tenants/:id/trial-end'), () =>
        HttpResponse.json(
          { message: 'The given data was invalid.', code: 'validation_failed', errors: { ends_at: [msg] } },
          { status: 422 },
        ),
      ),
    );
    const { user } = renderApp('/tenants/tn_ledger');
    const { dialog } = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'End trial now' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(msg);
    expect(tenants.find('tn_ledger')!.status).toBe('Trial');
  });

  it('asks for the password again, then retries the change', async () => {
    signInAs('Owner');
    trialing({ cardVerified: true });
    session.patch({ passwordConfirmedAt: null });
    const { user } = renderApp('/tenants/tn_ledger');
    const { dialog } = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'End trial now' }));
    const prompt = await screen.findByRole('dialog', { name: 'Confirm your password' });
    expect(tenants.find('tn_ledger')!.status).toBe('Trial');
    await user.type(within(prompt).getByLabelText('Password'), 'password');
    await user.click(within(prompt).getByRole('button', { name: 'Confirm and continue' }));
    await waitFor(() => expect(tenants.find('tn_ledger')!.status).toBe('Active'));
  });

  it('is hidden without tenants.manage and for schools not on a trial', async () => {
    trialing();
    signInAs('Support');
    renderApp('/tenants/tn_ledger');
    const drawer = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    expect(within(drawer).getByText(/^Trial ends /)).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Change trial end' })).not.toBeInTheDocument();
  });

  it('is not offered to a school that isn’t trialing', async () => {
    signInAs('Owner');
    renderApp('/tenants/tn_kodo');
    const drawer = await screen.findByRole('dialog', { name: 'Kodo Design School' });
    expect(within(drawer).getByRole('combobox', { name: 'Plan' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Change trial end' })).not.toBeInTheDocument();
  });

  it('validates on the server and refuses without a recent password (423)', async () => {
    signInAs('Owner');
    trialing();
    await expect(api.post('/tenants/tn_ledger/trial-end', { endsAt: new Date(Date.now() - DAY).toISOString() })).rejects.toMatchObject({
      status: 422,
      fieldErrors: { endsAt: ['The new trial end must be in the future. To end the trial now, send "now".'] },
    });
    await expect(api.post('/tenants/tn_ledger/trial-end', { endsAt: new Date(Date.now() + 20 * DAY).toISOString() })).rejects.toMatchObject(
      { status: 422 },
    );
    await expect(api.post('/tenants/tn_kodo/trial-end', { endsAt: 'now' })).rejects.toMatchObject({
      status: 422,
      fieldErrors: { trial: ['Kodo Design School is not on a trial.'] },
    });
    session.patch({ passwordConfirmedAt: null });
    const res = await fetch(`http://localhost${env.apiPrefix}/tenants/tn_ledger/trial-end`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ends_at: 'now' }),
    });
    expect(res.status).toBe(423);
    expect(((await res.json()) as { code: string }).code).toBe('password_confirmation_required');
    expect(tenants.find('tn_ledger')!.status).toBe('Trial');
  });

  it('keeps the trial end’s time of day for a picked date', () => {
    const end = new Date(2026, 11, 6, 14, 30, 0).toISOString();
    const picked = new Date(pickedEnd('2026-12-03', end));
    expect([picked.getFullYear(), picked.getMonth(), picked.getDate(), picked.getHours(), picked.getMinutes()]).toEqual([
      2026, 11, 3, 14, 30,
    ]);
  });
});
