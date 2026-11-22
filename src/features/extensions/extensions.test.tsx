import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { api } from '@/lib/api/client';
import type { Resource } from '@/lib/api/types';
import { money } from '@/lib/format';
import { audit, extensionInclusions, tenants, staff } from '@/mocks/collections';
import { moduleOnForPlan, tenantModules } from '@/mocks/derive';
import { MODULES } from '@/mocks/reference';
import { renderApp, signInAs } from '@/test/utils';
import { extensionStore } from './mock';
import type { ExtensionSettings } from './types';

const table = () => screen.findByRole('table', { name: 'Extension catalogue' });
const row = async (name: RegExp) => within(await table()).findByRole('row', { name });

describe('extension catalogue', () => {
  it('lists extensions with server-computed installs and MRR', async () => {
    signInAs('Owner');
    renderApp('/extensions');
    const rooms = await row(/Built-in live rooms/);
    // 7 installs; Growth + Scale are free, so only the 3 Launch tenants can pay → 3 × $29.
    expect(within(rooms).getByText('3 paying · 4 free')).toBeInTheDocument();
    expect(within(rooms).getByText('$87')).toBeInTheDocument();
    expect(within(rooms).getByText('Free on Growth, Scale')).toBeInTheDocument();
    expect(within(await table()).getAllByRole('row')).toHaveLength(13); // header + 12
    expect(await screen.findByText('Extension MRR')).toBeInTheDocument();
  });

  it('shows staff what Video protection includes, and that DRM is not offered without a Mux DRM configuration', async () => {
    signInAs('Owner');
    renderApp('/extensions');
    const vp = await row(/Video protection/);
    const list = within(vp).getByRole('list', { name: 'What Video protection includes' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'Signed, expiring stream and file links',
      'Dynamic watermark',
      'PDF stamping',
      'Geo restrictions',
      'Concurrent-stream and device limits',
    ]);
    expect(within(vp).queryByText(/Studio-grade DRM/)).not.toBeInTheDocument();
    expect(within(vp).getByRole('note')).toHaveTextContent('DRM: not offered — add a Mux DRM configuration ID to include it.');
  });

  it('saves a price change on blur and audits it', async () => {
    signInAs('Owner');
    const { user } = renderApp('/extensions');
    const price = within(await row(/AI studio/)).getByRole('textbox', { name: 'AI studio price per month' });
    await user.clear(price);
    await user.type(price, '35');
    await user.tab();
    await waitFor(() => expect(extensionStore.get().prices.ai).toBe(35));
    expect(audit.all().some((a) => a.action === 'Changed AI studio price from $29 to $35/mo' && a.category === 'Billing')).toBe(true);
    expect(await screen.findByText(/AI studio is now \$35\/mo/)).toBeInTheDocument();
  });

  it('rejects an invalid price inline', async () => {
    signInAs('Owner');
    const { user } = renderApp('/extensions');
    const price = within(await row(/AI studio/)).getByRole('textbox', { name: 'AI studio price per month' });
    await user.clear(price);
    await user.type(price, '0{Enter}');
    expect(await screen.findByText('Whole dollars, $1–$999')).toBeInTheDocument();
    expect(price).toHaveAttribute('aria-invalid', 'true');
    expect(extensionStore.get().prices.ai).toBeUndefined();
  });

  it('un-including an extension from a plan flips the module entitlement for that plan', async () => {
    signInAs('Owner');
    const { user, unmount } = renderApp('/extensions');
    const liveadmin = MODULES.find((m) => m.id === 'liveadmin')!;
    expect(moduleOnForPlan(liveadmin, 'Growth')).toBe(true);
    const growth = within(await row(/Built-in live rooms/)).getByRole('button', { name: 'Free on Growth: Built-in live rooms' });
    expect(growth).toHaveAttribute('aria-pressed', 'true');
    await user.click(growth);
    await waitFor(() => expect(extensionInclusions.get().rooms).toEqual(['Scale']));
    expect(moduleOnForPlan(liveadmin, 'Growth')).toBe(false);
    expect(tenantModules(tenants.find('tn_amplify')!).find((m) => m.id === 'liveadmin')?.enabled).toBe(false);
    expect(audit.all().some((a) => a.action === 'Built-in live rooms: now charged on Growth')).toBe(true);
    unmount();

    renderApp('/platform/entitlements');
    expect(await screen.findByRole('switch', { name: 'Live classes on Growth' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: 'Live classes on Scale' })).toHaveAttribute('aria-checked', 'true');
  });

  it('toggles a selling rule and hides an extension', async () => {
    signInAs('Owner');
    const { user, router } = renderApp('/extensions');
    await user.click(
      within(await screen.findByRole('navigation', { name: 'Extensions sections' })).getByRole('link', { name: 'Selling rules' }),
    );
    expect(router.state.location.search).toBe('?section=rules');
    await user.click(await screen.findByRole('switch', { name: 'Prorate mid-cycle adds' }));
    await waitFor(() => expect(extensionStore.get().rulesOff).toEqual(['prorate']));
    await user.click(within(screen.getByRole('navigation', { name: 'Extensions sections' })).getByRole('link', { name: 'Catalogue' }));
    expect(router.state.location.search).toBe('');
    await user.click(within(await row(/Proctored exams/)).getByRole('button', { name: 'Hide Proctored exams' }));
    await waitFor(() => expect(extensionStore.get().hidden).toEqual(['exam']));
    expect(await within(await row(/Proctored exams/)).findByText('Hidden')).toBeInTheDocument();
  });

  it('shows the bundle value per plan and warns where the bundle saves nothing', async () => {
    signInAs('Owner');
    const settings = (await api.get<Resource<ExtensionSettings>>('/extensions/settings')).data;
    expect(settings.byPlan.map((v) => v.plan)).toEqual(['Launch', 'Growth', 'Scale']);
    const scale = settings.byPlan.find((v) => v.plan === 'Scale')!;
    const launch = settings.byPlan.find((v) => v.plan === 'Launch')!;
    // Scale includes most extensions: what's left costs less than the bundle.
    expect(scale.saving).toBeLessThan(0);
    expect(scale.savingPct).toBe(0);
    expect(scale.extensions).not.toContain('ai');
    expect(launch.saving).toBeGreaterThan(0);
    expect(settings).not.toHaveProperty('separatePrice');

    renderApp('/extensions?section=bundle');
    const table = await screen.findByRole('table', { name: /What a school on each plan would pay/ });
    const scaleRow = within(table).getByRole('row', { name: /Scale/ });
    expect(within(scaleRow).getByText(`costs ${money(-scale.saving)} more`)).toBeInTheDocument();
    const launchRow = within(table).getByRole('row', { name: /Launch/ });
    expect(within(launchRow).getByText(`saves ${money(launch.saving)} (${launch.savingPct}%)`)).toBeInTheDocument();
    expect(
      screen.getByText(
        `On Scale the bundle costs ${money(-scale.saving)} more than buying every extension; schools on Scale won’t be shown it as a saving.`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^On Launch the bundle/)).not.toBeInTheDocument();
  });

  it('counts only offered extensions the plan does not include in the bundle value', async () => {
    signInAs('Owner');
    extensionStore.patch({ hidden: ['exam'], bundlePrice: 50 });
    const settings = (await api.get<Resource<ExtensionSettings>>('/extensions/settings')).data;
    for (const v of settings.byPlan) {
      expect(v.extensions).not.toContain('exam');
      expect(v.saving).toBe(v.separatePrice - 50);
    }
    renderApp('/extensions?section=bundle');
    await screen.findByRole('table', { name: /What a school on each plan would pay/ });
    expect(screen.queryByText(/the bundle costs .* more than buying every extension/)).not.toBeInTheDocument();
  });

  it('is read-only without billing.manage, in the UI and the API', async () => {
    // The seeded read-only staffer hasn't accepted their invite yet; activate them for this test.
    staff.where((x) => x.role === 'Read-only').forEach((x) => staff.update(x.id, { status: 'Active' }));
    signInAs('Read-only');
    const { user } = renderApp('/extensions');
    const ai = await row(/AI studio/);
    expect(within(ai).getByRole('button', { name: 'Free on Scale: AI studio' })).toBeDisabled();
    expect(within(ai).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(ai).queryByRole('button', { name: /Hide/ })).not.toBeInTheDocument();
    await user.click(within(screen.getByRole('navigation', { name: 'Extensions sections' })).getByRole('link', { name: 'Selling rules' }));
    expect(await screen.findByRole('switch', { name: 'Let tenants self-serve' })).toBeDisabled();
    await expect(api.put('/extensions/ai/plans', { plans: [] })).rejects.toMatchObject({ status: 403 });
    await expect(api.patch('/extensions/ai', { price: 5 })).rejects.toMatchObject({ status: 403 });
    expect(extensionInclusions.get().ai).toBeUndefined();
  });
});
