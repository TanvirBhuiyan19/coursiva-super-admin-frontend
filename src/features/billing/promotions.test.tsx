import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api/client';
import { audit, staff } from '@/mocks/collections';
import { renderApp, signInAs } from '@/test/utils';
import { promoBatches, promoCodes } from './mock';

const PROMOS = '/plans?section=promos';

const signInReadOnly = () => {
  staff.update('st_dana', { status: 'Active' });
  return signInAs('Read-only');
};
const audited = (text: string | RegExp) =>
  audit.all().some((a) => a.category === 'Billing' && (typeof text === 'string' ? a.action === text : text.test(a.action)));

const statusTabs = () => screen.getByRole('radiogroup', { name: 'Promo code status' });
const codesTable = () => screen.findByRole('table', { name: 'Promo codes' });
const rowOf = async (code: string) => within(await codesTable()).findByRole('row', { name: new RegExp(code) });

describe('promotions list', () => {
  it('shows the status tabs with counts, keeps batch codes out and the tab and search in the URL', async () => {
    signInAs('Owner');
    const { user, router } = renderApp(PROMOS);
    const launch = await rowOf('LAUNCH30');
    expect(within(launch).getByText('30% off for 3 months')).toBeInTheDocument();
    expect(within(launch).getByText('Active')).toBeInTheDocument();
    const tabs = statusTabs();
    expect(within(tabs).getByRole('radio', { name: 'Active · 3' })).toBeChecked();
    for (const name of ['Scheduled · 1', 'Paused · 1', 'Expired · 1', 'Archived · 1'])
      expect(within(tabs).getByRole('radio', { name })).toBeInTheDocument();
    // Batch members are listed under Batches, never in the code list.
    expect(within(await codesTable()).queryByText(/^PARTNER/)).not.toBeInTheDocument();

    await user.click(within(tabs).getByRole('radio', { name: 'Scheduled · 1' }));
    expect(await within(await codesTable()).findByRole('link', { name: 'SPRING20' })).toBeInTheDocument();
    expect(within(await codesTable()).queryByRole('link', { name: 'LAUNCH30' })).not.toBeInTheDocument();
    expect(router.state.location.search).toContain('status=scheduled');

    await user.click(within(statusTabs()).getByRole('radio', { name: 'Active · 3' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search promo codes' }), 'fresh');
    await waitFor(() => expect(router.state.location.search).toContain('q=fresh'));
    expect(await within(await codesTable()).findByRole('link', { name: 'FRESH10' })).toBeInTheDocument();
    await waitFor(() => expect(within(statusTabs()).getByRole('radio', { name: 'Active · 1' })).toBeChecked());
    expect(within(await codesTable()).queryByRole('link', { name: 'LAUNCH30' })).not.toBeInTheDocument();
  });

  it('opens a code’s detail with its stats and redemption history', async () => {
    signInAs('Owner');
    await api.patch('/billing/promos/pc_launch30', { note: 'Launch partners' });
    const { user, router } = renderApp(PROMOS);
    await user.click(within(await rowOf('LAUNCH30')).getByRole('link', { name: 'LAUNCH30' }));
    const drawer = await screen.findByRole('dialog', { name: 'Promo code LAUNCH30' });
    expect(router.state.location.search).toContain('drawer=detail');
    expect(router.state.location.search).toContain('id=pc_launch30');
    const history = await within(drawer).findByRole('table', { name: 'Redemptions of LAUNCH30' });
    expect(await within(history).findByText('Amplify Coaching')).toBeInTheDocument();
    expect(within(drawer).getByText('Schools still discounted')).toBeInTheDocument();
    expect(await within(drawer).findByText('Updated promo code LAUNCH30 (note)')).toBeInTheDocument();
  });
});

describe('creating and editing codes', () => {
  it('creates an amount-off code with a live summary: persisted, toasted and audited', async () => {
    signInAs('Owner');
    const { user } = renderApp(PROMOS);
    await codesTable();
    await user.click(screen.getByRole('button', { name: 'New code' }));
    const drawer = await screen.findByRole('dialog', { name: 'New promo code' });
    await user.type(within(drawer).getByLabelText('Code'), 'fall20');
    await user.click(within(drawer).getByRole('radio', { name: 'Amount off' }));
    await user.type(within(drawer).getByLabelText('Amount off (USD)'), '20');
    await user.selectOptions(within(drawer).getByRole('combobox', { name: 'Duration' }), '3 months');
    await user.click(within(drawer).getByRole('checkbox', { name: 'Growth' }));
    await user.click(within(drawer).getByRole('radio', { name: 'Yearly' }));
    expect(within(drawer).getByRole('status')).toHaveTextContent('$20 off / month for 3 months · Growth plan · yearly billing');
    await user.click(within(drawer).getByRole('button', { name: 'Create code' }));

    expect(await screen.findByText('FALL20 is live — $20 off / month for 3 months')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New promo code' })).not.toBeInTheDocument());
    expect(promoCodes.where((p) => p.code === 'FALL20')[0]).toMatchObject({
      amountOff: 20,
      percentOff: null,
      duration: '3 months',
      plans: ['Growth'],
      cycle: 'annual',
    });
    expect(audited('Created promo code FALL20 ($20 off / month for 3 months)')).toBe(true);
    expect(await within(await codesTable()).findByRole('link', { name: 'FALL20' })).toBeInTheDocument();
  });

  it('shows validation errors inline next to their fields', async () => {
    signInAs('Owner');
    const { user } = renderApp(PROMOS);
    await codesTable();
    await user.click(screen.getByRole('button', { name: 'New code' }));
    const drawer = await screen.findByRole('dialog', { name: 'New promo code' });
    await user.click(within(drawer).getByRole('button', { name: 'Create code' }));
    const code = within(drawer).getByLabelText('Code');
    expect(code).toHaveAttribute('aria-invalid', 'true');
    expect(code).toHaveAccessibleDescription('The code field is required.');
    expect(within(drawer).getByLabelText('Percent off')).toHaveAccessibleDescription('Enter a whole percent from 1 to 100.');

    await user.type(code, 'launch30');
    await user.type(within(drawer).getByLabelText('Percent off'), '10');
    await user.type(within(drawer).getByLabelText('Starts'), '2030-02-01T10:00');
    await user.type(within(drawer).getByLabelText('Expires'), '2030-01-01T10:00');
    await user.click(within(drawer).getByRole('button', { name: 'Create code' }));
    expect(within(drawer).getByLabelText('Expires')).toHaveAccessibleDescription('The expiry must be after the start.');

    await user.clear(within(drawer).getByLabelText('Starts'));
    await user.click(within(drawer).getByRole('button', { name: 'Create code' }));
    // The server's answer lands on its field too.
    await waitFor(() => expect(code).toHaveAccessibleDescription('That code already exists.'));
    expect(promoCodes.where((p) => p.code === 'LAUNCH30')).toHaveLength(1);
  });

  it('locks the discount of a redeemed code, saves what can change and duplicates to change terms', async () => {
    signInAs('Owner');
    const { user } = renderApp(PROMOS);
    await user.click(within(await rowOf('LAUNCH30')).getByRole('button', { name: 'Edit LAUNCH30' }));
    const drawer = await screen.findByRole('dialog', { name: 'Edit LAUNCH30' });
    expect(within(drawer).getByLabelText('Percent off')).toBeDisabled();
    expect(within(drawer).getByRole('combobox', { name: 'Duration' })).toBeDisabled();
    expect(within(drawer).getByRole('checkbox', { name: 'Growth' })).toBeDisabled();
    await user.clear(within(drawer).getByLabelText('Internal note'));
    await user.type(within(drawer).getByLabelText('Internal note'), 'Partners only');
    await user.click(within(drawer).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('LAUNCH30 saved')).toBeInTheDocument();
    expect(promoCodes.find('pc_launch30')).toMatchObject({ note: 'Partners only', percentOff: 30 });
    expect(audited('Updated promo code LAUNCH30 (note)')).toBe(true);

    // The API refuses a terms change too (422 terms_locked).
    await expect(api.patch('/billing/promos/pc_launch30', { percentOff: 50 })).rejects.toMatchObject({ status: 422 });

    await user.click(within(await rowOf('LAUNCH30')).getByRole('button', { name: 'Edit LAUNCH30' }));
    const again = await screen.findByRole('dialog', { name: 'Edit LAUNCH30' });
    await user.click(within(again).getByRole('button', { name: 'Duplicate to change terms' }));
    const dup = await screen.findByRole('dialog', { name: 'Duplicate LAUNCH30' });
    expect(within(dup).getByLabelText('Code')).toHaveValue('');
    expect(within(dup).getByLabelText('Percent off')).toBeEnabled();
    expect(within(dup).getByLabelText('Percent off')).toHaveValue('30');
  });
});

describe('code lifecycle', () => {
  it('pauses and resumes a code, and archives only after a second click', async () => {
    signInAs('Owner');
    const { user } = renderApp(PROMOS);
    await user.click(within(await rowOf('ANNUAL15')).getByRole('button', { name: 'Pause ANNUAL15' }));
    expect(await screen.findByText('ANNUAL15 paused — no new redemptions; running discounts continue')).toBeInTheDocument();
    expect(promoCodes.find('pc_annual15')!.pausedAt).not.toBeNull();
    expect(audited('Paused promo code ANNUAL15')).toBe(true);

    await user.click(await within(statusTabs()).findByRole('radio', { name: 'Paused · 2' }));
    await user.click(within(await rowOf('ANNUAL15')).getByRole('button', { name: 'Resume ANNUAL15' }));
    expect(await screen.findByText('ANNUAL15 resumed')).toBeInTheDocument();
    expect(promoCodes.find('pc_annual15')!.pausedAt).toBeNull();

    await user.click(await within(statusTabs()).findByRole('radio', { name: 'Active · 3' }));
    const fresh = await rowOf('FRESH10');
    await user.click(within(fresh).getByRole('button', { name: 'Archive FRESH10' }));
    expect(promoCodes.find('pc_fresh10')!.deactivatedAt).toBeNull();
    await user.click(within(fresh).getByRole('button', { name: 'Confirm archive' }));
    await waitFor(() => expect(promoCodes.find('pc_fresh10')!.deactivatedAt).not.toBeNull());
    expect(await screen.findByText('FRESH10 archived — existing discounts keep running')).toBeInTheDocument();
    expect(audited('Deactivated promo code FRESH10')).toBe(true);
  });
});

describe('batches', () => {
  it('generates a batch of single-use codes and shows its count and CSV link', async () => {
    signInAs('Owner');
    const download = vi.spyOn(api, 'download').mockResolvedValue('promo-codes.csv');
    const { user } = renderApp(PROMOS);
    await codesTable();
    await user.click(within(screen.getByRole('radiogroup', { name: 'Promo view' })).getByRole('radio', { name: 'Batches' }));
    const batches = await screen.findByRole('table', { name: 'Promo code batches' });
    expect(await within(batches).findByText('PARTNER')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Generate codes' }));
    const drawer = await screen.findByRole('dialog', { name: 'Generate single-use codes' });
    await user.type(within(drawer).getByLabelText('Prefix'), 'vip');
    await user.clear(within(drawer).getByLabelText('How many codes'));
    await user.type(within(drawer).getByLabelText('How many codes'), '25');
    await user.type(within(drawer).getByLabelText('Percent off'), '15');
    await user.selectOptions(within(drawer).getByRole('combobox', { name: 'Duration' }), 'Once');
    await user.click(within(drawer).getByRole('button', { name: 'Generate 25 codes' }));

    expect(await screen.findByText('25 single-use codes generated — 15% off once')).toBeInTheDocument();
    const batch = promoBatches.where((b) => b.prefix === 'VIP')[0]!;
    const codes = promoCodes.where((p) => p.batchId === batch.id);
    expect(codes).toHaveLength(25);
    expect(new Set(codes.map((c) => c.code)).size).toBe(25);
    codes.forEach((c) => expect(c.code).toMatch(/^VIP[A-HJKMNP-Z2-9]{8}$/));
    expect(codes.every((c) => c.maxRedemptions === 1)).toBe(true);

    const detail = await screen.findByRole('dialog', { name: 'Batch VIP' });
    expect(within(detail).getByText('0 of 25 used')).toBeInTheDocument();
    await user.click(within(detail).getByRole('button', { name: 'Download CSV' }));
    expect(download).toHaveBeenCalledWith(`/billing/promo-batches/${batch.id}/export`, undefined, 'promo-codes-VIP.csv');
    download.mockRestore();
  });
});

describe('promotions permissions', () => {
  it('shows a billing.view-only role the codes and batches without any write control', async () => {
    signInReadOnly();
    const { user } = renderApp(PROMOS);
    const row = await rowOf('LAUNCH30');
    expect(screen.queryByRole('button', { name: 'New code' })).not.toBeInTheDocument();
    for (const name of [/^Edit /, /^Pause /, /^Resume /, /^Duplicate /, /^Archive /])
      expect(within(row).queryByRole('button', { name })).not.toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Copy LAUNCH30' })).toBeInTheDocument();

    await user.click(within(row).getByRole('link', { name: 'LAUNCH30' }));
    const drawer = await screen.findByRole('dialog', { name: 'Promo code LAUNCH30' });
    await within(drawer).findByRole('table', { name: 'Redemptions of LAUNCH30' });
    expect(within(drawer).queryByRole('button', { name: /^(Edit|Duplicate|Pause|Archive)$/ })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(within(screen.getByRole('radiogroup', { name: 'Promo view' })).getByRole('radio', { name: 'Batches' }));
    await screen.findByRole('table', { name: 'Promo code batches' });
    expect(screen.queryByRole('button', { name: 'Generate codes' })).not.toBeInTheDocument();

    await expect(api.post('/billing/promos', { code: 'NOPE10', percentOff: 10, duration: 'Once' })).rejects.toMatchObject({ status: 403 });
    await expect(api.post('/billing/promos/pc_launch30/pause')).rejects.toMatchObject({ status: 403 });
    expect(promoCodes.find('pc_launch30')!.pausedAt).toBeNull();
  });
});
