// Marketing checkout (Task 18): Create school with a promo code, the trial deposit on tenant detail, and ending a trial
// with the "Refund trial deposit" choice (POST /tenants/{id}/end-trial).
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { env } from '@/config/env';
import { audit, rolePermissions, tenants, type TenantRow } from '@/mocks/collections';
import { route } from '@/mocks/http';
import { server } from '@/mocks/server';
import { renderApp, signInAs } from '@/test/utils';

const DAY = 86_400_000;

const postBodies = (spy: { mock: { calls: [input: RequestInfo | URL, init?: RequestInit][] } }, suffix: string) =>
  spy.mock.calls
    .filter(([input, init]) => String(input instanceof Request ? input.url : input).endsWith(suffix) && init?.method === 'POST')
    .map(([, init]) => JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<string, unknown>);

async function openProvision(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('button', { name: /new tenant/i }));
  const dialog = await screen.findByRole('dialog', { name: 'Provision a new tenant' });
  await user.type(within(dialog).getByLabelText('School name'), 'Harbor Music School');
  await user.type(within(dialog).getByLabelText('Owner email'), 'ana@harbor.com');
  return dialog;
}

const trialing = (extra: Partial<TenantRow> = {}) =>
  tenants.update('tn_ledger', {
    status: 'Trial',
    trialEndsAt: new Date(Date.now() + 10 * DAY).toISOString(),
    cardVerified: true,
    ...extra,
  });

describe('create school with a promo code', () => {
  it('create school sends promo_code and shows a failed promo outcome', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    // The code passed the pre-check but couldn't be applied once the school existed (paused in between): 201 with the
    // outcome inside the resource (`data.promo`).
    server.use(
      http.post(route('/tenants'), () =>
        HttpResponse.json(
          {
            data: {
              ...tenants.find('tn_ledger')!,
              id: 'tn_harbor',
              name: 'Harbor Music School',
              promo: { applied: false, reason: 'promo_paused' },
            },
          },
          { status: 201 },
        ),
      ),
    );
    signInAs('Owner');
    const { user } = renderApp('/tenants');
    const dialog = await openProvision(user);
    const promo = within(dialog).getByLabelText('Promo code (optional)');
    await user.type(promo, 'launch30');
    // Live check against the console's promo codes.
    expect(await within(dialog).findByText(/LAUNCH30 is active · 30% off/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /create tenant/i }));

    expect(postBodies(fetchSpy, '/tenants')).toEqual([expect.objectContaining({ promo_code: 'LAUNCH30' })]);
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Harbor Music School was created, but the promo code LAUNCH30 wasn’t applied: the code is paused.');
    expect(alert).toHaveTextContent('The owner was emailed.');
    await user.click(within(dialog).getByRole('button', { name: 'Open Harbor Music School' }));
    expect(screen.queryByRole('dialog', { name: 'Provision a new tenant' })).not.toBeInTheDocument();
    fetchSpy.mockRestore();
  });

  // Laravel PromoRules::reasonFor / Go promos.ReasonFor: each reason in words; an unknown reason falls back to the
  // server's own `data.promo.message`, then to a generic phrase.
  it.each([
    ['promo_invalid', undefined, 'the code isn’t valid'],
    ['promo_not_started', undefined, 'the code isn’t active yet'],
    ['promo_paused', undefined, 'the code is paused'],
    ['promo_expired', undefined, 'the code has expired'],
    ['promo_plan', 'This code is only for the Scale plan.', 'the code isn’t for this plan'],
    ['promo_cycle', 'This code is only for monthly billing.', 'the code isn’t for this billing cycle'],
    ['promo_new_schools_only', undefined, 'the code is only for new schools'],
    ['promo_used', undefined, 'the code was already used'],
    ['promo_already_applied', undefined, 'a promo code is already applied'],
    ['promo_batch_used', undefined, 'the school already used a code from this offer'],
    ['promo_failed', 'The payment provider refused the discount.', 'The payment provider refused the discount'],
    ['promo_failed', undefined, 'it couldn’t be applied'],
    ['promo_something_new', 'This promo code has run out.', 'This promo code has run out'],
  ])('says why a promo failed: %s', async (reason, message, words) => {
    server.use(
      http.post(route('/tenants'), () =>
        HttpResponse.json(
          {
            data: {
              ...tenants.find('tn_ledger')!,
              id: 'tn_harbor',
              name: 'Harbor Music School',
              promo: { applied: false, reason, ...(message ? { message } : {}) },
            },
          },
          { status: 201 },
        ),
      ),
    );
    signInAs('Owner');
    const { user } = renderApp('/tenants');
    const dialog = await openProvision(user);
    await user.type(within(dialog).getByLabelText('Promo code (optional)'), 'LAUNCH30');
    await user.click(within(dialog).getByRole('button', { name: /create tenant/i }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(`Harbor Music School was created, but the promo code LAUNCH30 wasn’t applied: ${words}.`);
  });

  it('applies a valid code: the mock API redeems it and the school opens', async () => {
    signInAs('Owner');
    const { user } = renderApp('/tenants');
    const dialog = await openProvision(user);
    await user.type(within(dialog).getByLabelText('Promo code (optional)'), 'LAUNCH30');
    await user.click(within(dialog).getByRole('button', { name: /create tenant/i }));
    expect(await screen.findByRole('dialog', { name: 'Harbor Music School' })).toBeInTheDocument();
    expect(await screen.findByText('Tenant provisioned — invite sent to ana@harbor.com · promo LAUNCH30 applied')).toBeInTheDocument();
  });

  it('shows an unknown code inline (422 promo_code) and creates nothing', async () => {
    signInAs('Owner');
    const { user } = renderApp('/tenants');
    const dialog = await openProvision(user);
    await user.type(within(dialog).getByLabelText('Promo code (optional)'), 'NOPE99');
    expect(await within(dialog).findByText('No active promo code NOPE99.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /create tenant/i }));
    expect(await within(dialog).findByText('This promo code isn’t valid.')).toBeInTheDocument();
    expect(tenants.where((t) => t.name === 'Harbor Music School')).toHaveLength(0);
  });

  it('returns the applied outcome as data.promo from the API', async () => {
    signInAs('Owner');
    const res = await fetch(`http://localhost${env.apiPrefix}/tenants`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Promo Shape School', owner_email: 'p@school.com', plan: 'growth', promo_code: 'launch30' }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: { promo?: unknown }; promo?: unknown };
    expect(body.data.promo).toEqual({ applied: true });
    expect(body.promo).toBeUndefined();
  });

  it('shows a 403 on promo_code on the field (permission lost while the modal was open)', async () => {
    const msg = 'You need the Manage billing permission to apply a promo code.';
    server.use(http.post(route('/tenants'), () => HttpResponse.json({ message: msg, errors: { promo_code: [msg] } }, { status: 403 })));
    signInAs('Owner');
    const { user } = renderApp('/tenants');
    const dialog = await openProvision(user);
    const promo = within(dialog).getByLabelText('Promo code (optional)');
    await user.type(promo, 'LAUNCH30');
    await user.click(within(dialog).getByRole('button', { name: /create tenant/i }));
    expect(await within(dialog).findByText(msg)).toBeInTheDocument();
    expect(promo).toHaveAttribute('aria-invalid', 'true');
    // On the field, not in the form-level error banner.
    expect(within(dialog).getAllByText(msg)).toHaveLength(1);
    expect(within(dialog).getByRole('alert')).toHaveClass('field-error');
  });

  it('promo field hidden without billing.manage', async () => {
    // An Admin whose role lost billing.manage still provisions schools (tenants.manage).
    rolePermissions.patch({ Admin: rolePermissions.get().Admin.filter((p) => p !== 'billing.manage') });
    signInAs('Admin');
    const { user } = renderApp('/tenants');
    const dialog = await openProvision(user);
    expect(within(dialog).queryByLabelText('Promo code (optional)')).not.toBeInTheDocument();
    // The API refuses promo_code without billing.manage (403 on promo_code), and creates nothing.
    const res = await fetch(`http://localhost${env.apiPrefix}/tenants`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Sneaky School', owner_email: 's@school.com', plan: 'growth', promo_code: 'LAUNCH30' }),
    });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { errors: Record<string, string[]> }).errors.promo_code).toBeDefined();
    expect(tenants.where((t) => t.name === 'Sneaky School')).toHaveLength(0);
  });
});

describe('trial deposit on tenant detail', () => {
  it('tenant detail shows Deposit $1.00 · credited / refunded on {date}', async () => {
    signInAs('Owner');
    trialing({ trialDeposit: { amount: 100, currency: 'USD', status: 'refunded', refundedAt: '2026-12-20T10:00:00Z' } });
    const first = renderApp('/tenants/tn_ledger');
    const drawer = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    expect(await within(drawer).findByText('Deposit $1.00 · refunded on Dec 20')).toBeInTheDocument();
    first.unmount();

    tenants.update('tn_ledger', {
      status: 'Active',
      trialEndsAt: null,
      trialDeposit: { amount: 100, currency: 'USD', status: 'credited', refundedAt: null },
    });
    renderApp('/tenants/tn_ledger');
    const again = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    expect(await within(again).findByText('Deposit $1.00 · credited')).toBeInTheDocument();
  });

  it('shows a held deposit and nothing when there is none', async () => {
    signInAs('Owner');
    trialing({ trialDeposit: { amount: 150, currency: 'USD', status: 'held', refundedAt: null } });
    const first = renderApp('/tenants/tn_ledger');
    const drawer = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    expect(await within(drawer).findByText('Deposit $1.50 · held, credited to the first payment')).toBeInTheDocument();
    first.unmount();

    trialing({ trialDeposit: null });
    renderApp('/tenants/tn_ledger');
    const again = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    await within(again).findByText(/^Trial ends /);
    expect(within(again).queryByText(/^Deposit /)).not.toBeInTheDocument();
  });
});

describe('trial deposit refund states on tenant detail', () => {
  it('shows a pending refund as on its way', async () => {
    signInAs('Owner');
    trialing({ trialDeposit: { amount: 100, currency: 'USD', status: 'refund_pending', refundedAt: null } });
    renderApp('/tenants/tn_ledger');
    const drawer = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    expect(await within(drawer).findByText('Deposit $1.00 · refund on its way')).toBeInTheDocument();
  });

  it('flags a failed refund for staff to refund by hand', async () => {
    signInAs('Owner');
    trialing({ trialDeposit: { amount: 100, currency: 'USD', status: 'refund_failed', refundedAt: null } });
    renderApp('/tenants/tn_ledger');
    const drawer = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    const line = await within(drawer).findByText('Deposit $1.00 · Refund failed: refund by hand');
    expect(line).toHaveClass('callout--bad');
  });

  it('shows when a pending refund was requested, when the API says', async () => {
    signInAs('Owner');
    trialing({
      trialDeposit: { amount: 100, currency: 'USD', status: 'refund_pending', refundedAt: null, refundRequestedAt: '2026-12-21T10:00:00Z' },
    });
    renderApp('/tenants/tn_ledger');
    const drawer = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    expect(await within(drawer).findByText('Deposit $1.00 · refund on its way (requested Dec 21)')).toBeInTheDocument();
  });

  it('shows no deposit line for a status it doesn’t know (no raw key, no crash)', async () => {
    signInAs('Owner');
    trialing({ trialDeposit: { amount: 100, currency: 'USD', status: 'refund_disputed' as never, refundedAt: null } });
    renderApp('/tenants/tn_ledger');
    const drawer = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    await within(drawer).findByText(/^Trial ends /);
    expect(within(drawer).queryByTestId('tenant-deposit')).not.toBeInTheDocument();
  });

  it.each([
    [
      'refund_failed',
      'A refund of the $1.00 trial deposit was already requested and failed (shown above): refund it in Stripe by hand. Ending the trial doesn’t retry it.',
    ],
    ['refund_pending', 'A refund of the $1.00 trial deposit was already requested and is on its way (shown above).'],
  ] as const)('end-trial dialog says a %s refund was already requested, with no refund box', async (status, text) => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    signInAs('Owner');
    trialing({ trialDeposit: { amount: 100, currency: 'USD', status, refundedAt: null } });
    const { user } = renderApp('/tenants/tn_ledger');
    const drawer = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    await user.click(await within(drawer).findByRole('button', { name: /^End trial$/ }));
    const dialog = await screen.findByRole('dialog', { name: 'End Ledger Finance Academy’s trial?' });
    expect(within(dialog).getByText(text)).toBeInTheDocument();
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('There is no trial deposit to refund.')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'End trial' }));
    await waitFor(() => expect(postBodies(fetchSpy, '/tenants/tn_ledger/end-trial')).toEqual([{ refund_trial_deposit: false }]));
    fetchSpy.mockRestore();
  });
});

describe('trial deposit amount comes from trial_deposit (never hard-coded)', () => {
  it('formats the deposit in its own currency on tenant detail and in the end-trial dialog', async () => {
    signInAs('Owner');
    trialing({ trialDeposit: { amount: 250, currency: 'EUR', status: 'held', refundedAt: null } });
    const { user } = renderApp('/tenants/tn_ledger');
    const drawer = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    expect(await within(drawer).findByText('Deposit €2.50 · held, credited to the first payment')).toBeInTheDocument();
    await user.click(await within(drawer).findByRole('button', { name: 'End trial' }));
    const dialog = await screen.findByRole('dialog', { name: 'End Ledger Finance Academy’s trial?' });
    expect(within(dialog).getByRole('checkbox', { name: 'Refund trial deposit (€2.50)' })).toBeChecked();
  });
});

describe('end trial (cancel the school’s trial)', () => {
  async function openEnd(user: ReturnType<typeof renderApp>['user']) {
    const drawer = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    await user.click(await within(drawer).findByRole('button', { name: 'End trial' }));
    return { drawer, dialog: await screen.findByRole('dialog', { name: 'End Ledger Finance Academy’s trial?' }) };
  }

  it('end trial dialog has Refund trial deposit ticked by default', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    signInAs('Owner');
    trialing({ trialDeposit: { amount: 100, currency: 'USD', status: 'held', refundedAt: null } });
    const { user } = renderApp('/tenants/tn_ledger');
    const { dialog } = await openEnd(user);
    const refund = within(dialog).getByRole('checkbox', { name: 'Refund trial deposit ($1.00)' });
    expect(refund).toBeChecked();
    // Ending a trial sends no email; only an issued deposit refund does (DepositEmail::refunded).
    expect(within(dialog).queryByText(/owners are emailed/i)).not.toBeInTheDocument();
    expect(refund).toHaveAccessibleDescription(/Once the refund goes through, the owners get an email with the refund reference\./);
    await user.click(within(dialog).getByRole('button', { name: 'End trial' }));
    expect(
      await screen.findByText('Ended Ledger Finance Academy’s trial — the school is closed and the $1.00 deposit is being refunded'),
    ).toBeInTheDocument();
    expect(postBodies(fetchSpy, '/tenants/tn_ledger/end-trial')).toEqual([{ refund_trial_deposit: true }]);
    expect(tenants.find('tn_ledger')).toMatchObject({ status: 'Suspended', suspensionReason: 'canceled' });
    expect(tenants.find('tn_ledger')!.trialDeposit).toMatchObject({ status: 'refunded' });
    expect(
      audit.all().some((a) => /^Ended Ledger Finance Academy's trial and refunded the trial deposit \(\$1, CN-\d{6}\)$/.test(a.action)),
    ).toBe(true);
    fetchSpy.mockRestore();
  });

  it('offers to refund only the unused remainder of a partly used deposit (trial_deposit.refundable)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    signInAs('Owner');
    trialing({ trialDeposit: { amount: 100, refundable: 40, currency: 'USD', status: 'held', refundedAt: null } });
    const { user } = renderApp('/tenants/tn_ledger');
    const { dialog } = await openEnd(user);
    expect(within(dialog).getByRole('checkbox', { name: 'Refund trial deposit ($0.40)' })).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'End trial' }));
    expect(
      await screen.findByText('Ended Ledger Finance Academy’s trial — the school is closed and the $0.40 deposit is being refunded'),
    ).toBeInTheDocument();
    expect(tenants.find('tn_ledger')!.trialDeposit).toMatchObject({ status: 'refunded', amount: 40, refundable: 0 });
    fetchSpy.mockRestore();
  });

  it('offers no refund when nothing is refundable', async () => {
    signInAs('Owner');
    trialing({ trialDeposit: { amount: 100, refundable: 0, currency: 'USD', status: 'held', refundedAt: null } });
    const { user } = renderApp('/tenants/tn_ledger');
    const { dialog } = await openEnd(user);
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(dialog).getByText('There is no trial deposit to refund.')).toBeInTheDocument();
  });

  it('keeps the deposit when unticked (abuse)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    signInAs('Owner');
    trialing({ trialDeposit: { amount: 100, currency: 'USD', status: 'held', refundedAt: null } });
    const { user } = renderApp('/tenants/tn_ledger');
    const { dialog } = await openEnd(user);
    await user.click(within(dialog).getByRole('checkbox', { name: 'Refund trial deposit ($1.00)' }));
    await user.click(within(dialog).getByRole('button', { name: 'End trial' }));
    expect(
      await screen.findByText('Ended Ledger Finance Academy’s trial — the school is closed and the deposit is kept'),
    ).toBeInTheDocument();
    expect(postBodies(fetchSpy, '/tenants/tn_ledger/end-trial')).toEqual([{ refund_trial_deposit: false }]);
    expect(audit.all().some((a) => a.action === "Ended Ledger Finance Academy's trial (trial deposit kept)")).toBe(true);
    fetchSpy.mockRestore();
  });

  it('maps the 409 codes to clear messages', async () => {
    signInAs('Owner');
    trialing();
    server.use(
      http.post(route('/tenants/:id/end-trial'), () =>
        HttpResponse.json(
          { message: "Ledger Finance Academy's trial is billed by Paddle. End it there.", code: 'billed_by_provider' },
          { status: 409 },
        ),
      ),
    );
    const { user } = renderApp('/tenants/tn_ledger');
    const { dialog } = await openEnd(user);
    await user.click(within(dialog).getByRole('button', { name: 'End trial' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'A merchant of record (Paddle) bills this trial. End it in their dashboard; nothing changed here.',
    );
    server.use(
      http.post(route('/tenants/:id/end-trial'), () =>
        HttpResponse.json({ message: 'Ledger Finance Academy is not on a trial.', code: 'not_trialing' }, { status: 409 }),
      ),
    );
    await user.click(within(dialog).getByRole('button', { name: 'End trial' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent('This school is no longer on a trial. Refresh to see its current state.'),
    );
    expect(tenants.find('tn_ledger')!.status).toBe('Trial');
  });

  it('is hidden without tenants.manage; the API answers 409 not_trialing for a paying school', async () => {
    trialing();
    signInAs('Support');
    renderApp('/tenants/tn_ledger');
    const drawer = await screen.findByRole('dialog', { name: 'Ledger Finance Academy' });
    await within(drawer).findByText(/^Trial ends /);
    expect(within(drawer).queryByRole('button', { name: 'End trial' })).not.toBeInTheDocument();

    signInAs('Owner');
    const res = await fetch(`http://localhost${env.apiPrefix}/tenants/tn_kodo/end-trial`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ refund_trial_deposit: true }),
    });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { code: string }).code).toBe('not_trialing');
  });
});
