import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api/client';
import { audit, platformSettings, rolePermissions } from '@/mocks/collections';
import { useUi } from '@/store/ui';
import { renderApp, signInAs } from '@/test/utils';
import { settingsTables } from './mock';

const form = (name: string) => screen.findByRole('form', { name });
const nav = () => screen.findByRole('navigation', { name: 'Settings sections' });

describe('console settings — sections', () => {
  it('lists the sections, marks the active one and keeps it in the URL', async () => {
    signInAs('Owner');
    const { user, router } = renderApp('/settings');
    const n = await nav();
    const links = within(n).getAllByRole('link');
    expect(links.map((l) => l.textContent.replace(/\d+.*$/, ''))).toEqual([
      'Platform',
      'Signup & provisioning',
      'Branding',
      'Legal',
      'Email',
      'Security',
      'Billing & dunning',
      'Tax & invoicing',
      'Payments',
      'Notifications',
      'Sound effects',
      'Integrations',
      'Maintenance',
      'Appearance',
    ]);
    expect(within(n).getByRole('link', { name: /^Platform/ })).toHaveAttribute('aria-current', 'page');
    await form('Platform');

    await user.click(within(n).getByRole('link', { name: /^Security/ }));
    expect(router.state.location.search).toBe('?section=security');
    expect(await form('Security')).toBeInTheDocument();
    expect(within(n).getByRole('link', { name: /^Security/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('form', { name: 'Platform' })).not.toBeInTheDocument();
  });

  it('opens the section named in the URL, with where each value is read', async () => {
    signInAs('Owner');
    renderApp('/settings?section=maintenance');
    const f = await form('Maintenance');
    expect(within(f).getByRole('switch', { name: 'Maintenance mode' })).toBeInTheDocument();
    const where = (await screen.findByText('Where these values are read')).closest('details')!;
    expect(within(where).getAllByText('Tenant dashboards and school sites (503 while on)')).toHaveLength(3);
  });

  it('warns before switching sections with unsaved changes', async () => {
    signInAs('Owner');
    const { user, router } = renderApp('/settings');
    const f = await form('Platform');
    await user.clear(within(f).getByLabelText('Platform name'));
    await user.type(within(f).getByLabelText('Platform name'), 'Coursiva Learning');
    await user.click(within(await nav()).getByRole('link', { name: /^Email/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Unsaved changes' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    expect(within(f).getByLabelText('Platform name')).toHaveValue('Coursiva Learning');
    expect(router.state.location.search).toBe('');

    await user.click(within(await nav()).getByRole('link', { name: /^Email/ }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Unsaved changes' })).getByRole('button', { name: 'Discard and switch' }),
    );
    expect(await form('Email')).toBeInTheDocument();
    expect(platformSettings.get().platformName).toBe('Coursiva');
  });

  it('keeps personal appearance on the client', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=appearance');
    const before = { ...platformSettings.get() };
    await user.click(await screen.findByRole('button', { name: 'Emerald' }));
    expect(useUi.getState().brand).toBe('Emerald');
    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(useUi.getState().uiMode).toBe('Dark');
    expect(platformSettings.get()).toEqual(before);
    expect(screen.getByText('Only you · this device')).toBeInTheDocument();
    useUi.getState().setUiMode('Light');
  });
});

describe('console settings — saving', () => {
  it('saves only the changed fields, audits them and updates the changed-from-default counts', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=signup');
    const f = await form('Signup & provisioning');
    // The seed already reserves two extra subdomains (default: none).
    expect(within(f).getByText('1 changed from default')).toBeInTheDocument();
    const trial = within(f).getByLabelText('Trial length (days)');
    await user.clear(trial);
    await user.type(trial, '21');
    await user.click(within(f).getByRole('switch', { name: 'Public sign-up' }));
    expect(within(f).getByText('2 unsaved changes')).toBeInTheDocument();
    await user.click(within(f).getByRole('button', { name: 'Save signup & provisioning' }));
    await waitFor(() => expect(platformSettings.get()).toMatchObject({ trialDays: 21, publicSignup: false }));
    expect(await within(f).findByText('3 changed from default')).toBeInTheDocument();
    expect(
      within(await nav()).getByRole('link', { name: /Signup & provisioning.*3 settings changed from their defaults/ }),
    ).toBeInTheDocument();
    expect(
      audit.all().some((a) => a.action === 'Updated platform settings: public sign-up, trial length' && a.category === 'Security'),
    ).toBe(true);
    expect(within(f).getByRole('button', { name: 'Save signup & provisioning' })).toBeDisabled();
  });

  it('trial deposit setting label: $0, or $0.50–$100.00', async () => {
    signInAs('Owner');
    renderApp('/settings?section=signup');
    const f = await form('Signup & provisioning');
    const deposit = within(f).getByLabelText('Trial deposit');
    // Default $1 (100 minor units).
    expect(deposit).toHaveValue(1);
    expect(deposit).toHaveAttribute('min', '0');
    expect(deposit).toHaveAttribute('max', '100');
    expect(within(f).getByText('$0.00, or $0.50–$100.00 (USD)')).toBeInTheDocument();
    expect(within(f).getByText(/\$0 = no deposit: the card is checked, not charged/)).toBeInTheDocument();
    expect(within(f).getByText(/credited to the school’s first payment/)).toBeInTheDocument();
    expect(within(f).getByText(/refunded if the trial is cancelled/)).toBeInTheDocument();
    expect(within(f).queryByLabelText('Card check amount')).not.toBeInTheDocument();
  });

  it('saves card-first trial settings: 0–90 trial days, the card requirement and the trial deposit in dollars', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=signup');
    const f = await form('Signup & provisioning');
    expect(within(f).getByText(/0 = no free trial, schools pay at sign-up/)).toBeInTheDocument();
    const trial = within(f).getByLabelText('Trial length (days)');
    const check = within(f).getByLabelText('Trial deposit');
    expect(check).toHaveValue(1);
    // Shown in the read-only platform billing currency.
    expect(within(f).getByText('$0.00, or $0.50–$100.00 (USD)')).toBeInTheDocument();
    expect(within(f).getByRole('switch', { name: 'Require a card to start a trial' })).toBeChecked();

    // Client-side ranges: 0–90 days; $0, or $0.50–$100.00.
    await user.clear(trial);
    await user.type(trial, '91');
    await user.clear(check);
    await user.type(check, '0.4');
    await user.click(within(f).getByRole('button', { name: 'Save signup & provisioning' }));
    expect(await within(f).findByText('The trial length must be between 0 and 90 days.')).toBeInTheDocument();
    expect(within(f).getByText('Use $0 for no deposit, or at least $0.50.')).toBeInTheDocument();
    await user.clear(check);
    await user.type(check, '100.01');
    await user.click(within(f).getByRole('button', { name: 'Save signup & provisioning' }));
    expect(await within(f).findByText('The trial deposit can be $0, or from $0.50 to $100.00.')).toBeInTheDocument();

    await user.clear(trial);
    await user.type(trial, '0');
    await user.clear(check);
    await user.type(check, '1.25');
    await user.click(within(f).getByRole('switch', { name: 'Require a card to start a trial' }));
    await user.click(within(f).getByRole('button', { name: 'Save signup & provisioning' }));
    await waitFor(() => expect(platformSettings.get()).toMatchObject({ trialDays: 0, cardCheckAmount: 125, trialRequiresCard: false }));
    expect(
      audit.all().some((a) => a.action === 'Updated platform settings: trial length, card requirement for trials, card check amount'),
    ).toBe(true);
    // The same trial length is the price book's.
    expect((await api.get<{ data: { trialDays: number } }>('/billing/pricing')).data.trialDays).toBe(0);
  });

  it('saves a $0 trial deposit (the card is checked, not charged)', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=signup');
    const f = await form('Signup & provisioning');
    const check = within(f).getByLabelText('Trial deposit');
    await user.clear(check);
    await user.type(check, '0');
    await user.click(within(f).getByRole('button', { name: 'Save signup & provisioning' }));
    await waitFor(() => expect(platformSettings.get()).toMatchObject({ cardCheckAmount: 0 }));
  });

  it('formats the card check in the platform billing currency', async () => {
    signInAs('Owner');
    platformSettings.patch({ billingCurrency: 'EUR' });
    renderApp('/settings?section=signup');
    const f = await form('Signup & provisioning');
    expect(within(f).getByText('€0.00, or €0.50–€100.00 (EUR)')).toBeInTheDocument();
  });

  it('validates the card-first trial settings on the server', async () => {
    signInAs('Owner');
    await expect(api.patch('/settings', { trialDays: 91 })).rejects.toMatchObject({
      status: 422,
      fieldErrors: { trialDays: ['The trial length must be between 0 and 90 days.'] },
    });
    await expect(api.patch('/settings', { cardCheckAmount: 49 })).rejects.toMatchObject({
      status: 422,
      fieldErrors: { cardCheckAmount: ['Use $0 for no deposit, or at least $0.50.'] },
    });
    await expect(api.patch('/settings', { cardCheckAmount: 10001 })).rejects.toMatchObject({
      status: 422,
      fieldErrors: { cardCheckAmount: ['The trial deposit can be $0, or from $0.50 to $100.00.'] },
    });
    for (const amount of [0, 50, 100, 10000]) {
      await api.patch('/settings', { cardCheckAmount: amount });
      expect(platformSettings.get().cardCheckAmount).toBe(amount);
    }
    await expect(api.patch('/settings', { trialRequiresCard: 'yes' })).rejects.toMatchObject({ status: 422 });
    // billing_currency is read-only: PATCH ignores it.
    await api.patch('/settings', { trialDays: 90, cardCheckAmount: 500, billingCurrency: 'EUR' });
    expect(platformSettings.get()).toMatchObject({ trialDays: 90, cardCheckAmount: 500, billingCurrency: 'USD' });
  });

  it('shows Enforce SSO as unavailable (no staff identity provider) and the API refuses it', async () => {
    signInAs('Owner');
    renderApp('/settings?section=security');
    const f = await form('Security');
    expect(within(f).getByRole('switch', { name: 'Enforce SSO' })).toBeDisabled();
    expect(within(f).getByRole('switch', { name: 'Require 2FA for platform staff' })).toBeEnabled();
    await expect(api.patch('/settings', { enforceSso: true })).rejects.toMatchObject({ status: 422 });
    expect(platformSettings.get().enforceSso).toBe(false);
  });

  it('sends list settings one per line and shows the server’s answer', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=security');
    const f = await form('Security');
    const allow = within(f).getByLabelText('Console IP allowlist');
    await user.type(allow, '10.0.0.300');
    await user.click(within(f).getByRole('button', { name: 'Save security' }));
    expect(await within(f).findByText('“10.0.0.300” isn’t an IP address or CIDR range.')).toBeInTheDocument();
    expect(allow).toHaveAttribute('aria-invalid', 'true');

    // Valid, but it doesn't include the operator's own address: refused by the server.
    await user.clear(allow);
    await user.type(allow, '198.51.100.0/24');
    await user.click(within(f).getByRole('button', { name: 'Save security' }));
    expect(await within(f).findByText(/Your own address \(203\.0\.113\.10\) isn’t on the list/)).toBeInTheDocument();
    expect(platformSettings.get().consoleIpAllowlist).toEqual([]);

    await user.type(allow, '{Enter}203.0.113.10{Enter}198.51.100.0/24');
    await user.click(within(f).getByRole('button', { name: 'Save security' }));
    await waitFor(() => expect(platformSettings.get().consoleIpAllowlist).toEqual(['198.51.100.0/24', '203.0.113.10']));
  });

  it('lists Google One Tap school hosts and shows the origins to register with Google', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=security');
    const f = await form('Security');
    const card = await screen.findByRole('region', { name: 'Google One Tap setup' });
    // Google isn't connected in the seed: nobody sees One Tap. One Tap is for school sites only (the marketing site has
    // no sign-in), so with no school hosts there is no origin to register.
    expect(await within(card).findByText(/The Google OAuth app isn’t connected/)).toBeInTheDocument();
    expect(within(card).queryByText('https://coursiva.com')).not.toBeInTheDocument();
    expect(within(card).queryByText(/Marketing site/)).not.toBeInTheDocument();
    // One empty state only (under School hosts), not a second one under the origins.
    expect(within(card).queryByText(/No origins yet/)).not.toBeInTheDocument();
    expect(within(card).getByText('https://api.coursiva.io/api/v1/oauth/callback')).toBeInTheDocument();
    expect(within(card).getByText('No school hosts listed — no site offers One Tap yet.')).toBeInTheDocument();

    const hosts = within(f).getByLabelText('One Tap school hosts');
    await user.type(hosts, 'https://learn.amplifycoaching.com');
    await user.click(within(f).getByRole('button', { name: 'Save security' }));
    expect(await within(f).findByText(/“https:\/\/learn\.amplifycoaching\.com” isn’t a host name/)).toBeInTheDocument();

    await user.clear(hosts);
    await user.type(hosts, 'Learn.AmplifyCoaching.com{Enter}learn.example.com');
    await user.click(within(f).getByRole('switch', { name: 'Google One Tap on school sites' }));
    await user.click(within(f).getByRole('button', { name: 'Save security' }));
    await waitFor(() => expect(platformSettings.get().googleOneTapHosts).toEqual(['learn.amplifycoaching.com', 'learn.example.com']));
    expect(platformSettings.get().googleOneTapSchools).toBe(true);
    expect(audit.all().some((a) => a.action === 'Updated platform settings: Google One Tap on school sites, One Tap school hosts')).toBe(
      true,
    );

    // The card follows the saved hosts: each origin can be copied, and a host no school uses is flagged.
    expect(await within(card).findByText('https://learn.example.com')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Copy all 2 JavaScript origins' })).toBeInTheDocument();
    expect(within(card).queryByText(/Marketing site/)).not.toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Copy origin https://learn.amplifycoaching.com' })).toBeInTheDocument();
    expect(within(card).getByText('Amplify Coaching')).toBeInTheDocument();
    expect(within(card).getByText('No school uses this host — One Tap won’t show here.')).toBeInTheDocument();
  });

  it('validates One Tap hosts on the server and serves the setup to read-only staff', async () => {
    signInAs('Owner');
    await expect(api.patch('/settings', { googleOneTapHosts: ['learn.example.com', '*.example.com'] })).rejects.toMatchObject({
      status: 422,
      fieldErrors: { 'googleOneTapHosts.1': ['Add up to 200 school hosts, like learn.example.com (no https://, path or wildcard).'] },
    });
    await expect(api.patch('/settings', { googleOneTapSchools: 'yes' })).rejects.toMatchObject({ status: 422 });
    await api.patch('/settings', { googleOneTapSchools: true, googleOneTapHosts: ['learn.amplifycoaching.com'] });

    signInAs('Read-only');
    const setup = await api.get<{ data: { offeredToLearners: boolean; marketingOrigin: string | null; javascriptOrigins: string[] } }>(
      '/settings/google-one-tap',
    );
    // School sites only: the marketing origin is never listed (the key stays, always null).
    expect(setup.data.javascriptOrigins).toEqual(['https://learn.amplifycoaching.com']);
    expect(setup.data.marketingOrigin).toBeNull();
    // The platform Google client isn't connected, so learners aren't offered One Tap yet.
    expect(setup.data.offeredToLearners).toBe(false);
  });

  it('requires a message to turn maintenance on', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=maintenance');
    const f = await form('Maintenance');
    await user.click(within(f).getByRole('switch', { name: 'Maintenance mode' }));
    await user.click(within(f).getByRole('button', { name: 'Save maintenance' }));
    expect(await within(f).findByText('Tell tenants what’s happening before turning maintenance on.')).toBeInTheDocument();
    expect(platformSettings.get().maintenanceMode).toBe(false);

    await user.type(within(f).getByLabelText('Maintenance message'), 'Upgrading the database — back by 06:00 UTC.');
    // Exempt schools are added through a server-side search (any school, not just the first page).
    await user.type(within(f).getByRole('combobox', { name: 'Add a tenant…' }), 'Kodo');
    await user.click(await within(f).findByRole('option', { name: /Kodo Design School/ }));
    expect(await within(f).findByRole('button', { name: 'Remove Kodo Design School' })).toBeInTheDocument();
    await user.click(within(f).getByRole('button', { name: 'Save maintenance' }));
    // Nothing goes offline until the operator types the confirmation; the dialog names the reach and the exemption.
    const dialog = await screen.findByRole('dialog', { name: 'Turn maintenance mode on?' });
    expect(await within(dialog).findByText(/schools? go(es)? offline right away/)).toBeInTheDocument();
    expect(dialog).toHaveTextContent('1 exempt school stays online.');
    expect(platformSettings.get().maintenanceMode).toBe(false);
    await user.type(within(dialog).getByLabelText('Type MAINTENANCE to confirm'), 'maintenance');
    await user.click(within(dialog).getByRole('button', { name: 'Turn maintenance on' }));
    await waitFor(() => expect(platformSettings.get()).toMatchObject({ maintenanceMode: true, maintenanceExemptTenants: ['tn_kodo'] }));
    expect(audit.all().some((a) => a.action === 'Turned maintenance mode on — tenant dashboards and school sites answer 503')).toBe(true);
    expect(await screen.findByText(/Maintenance mode is on/)).toBeInTheDocument();
  });

  it('shows client and server validation inline', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings');
    const f = await form('Platform');
    const domain = within(f).getByLabelText('Primary domain');
    await user.clear(domain);
    await user.type(domain, 'coursiva.dev');
    const help = within(f).getByLabelText('Help centre URL');
    await user.clear(help);
    await user.type(help, 'http://help.example.com');
    await user.click(within(f).getByRole('button', { name: 'Save platform' }));
    expect(await within(f).findByText('Enter an https:// URL, or leave it blank.')).toBeInTheDocument();
    await user.clear(help);
    await user.click(within(f).getByRole('button', { name: 'Save platform' }));
    expect(await within(f).findByText(/coursiva\.dev isn’t a verified platform domain/)).toBeInTheDocument();
    expect(platformSettings.get()).toMatchObject({ primaryDomain: 'coursiva.io', helpCentreUrl: 'https://help.coursiva.io' });
  });

  it('discards unsaved edits', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings');
    const f = await form('Platform');
    const email = within(f).getByLabelText('Support email');
    await user.clear(email);
    await user.type(email, 'help@coursiva.com');
    await user.click(within(f).getByRole('button', { name: 'Discard' }));
    expect(email).toHaveValue('support@coursiva.com');
    expect(within(f).getByRole('button', { name: 'Save platform' })).toBeDisabled();
  });

  it('restores a section’s defaults after confirming', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=signup');
    const f = await form('Signup & provisioning');
    await user.click(within(f).getByRole('button', { name: 'Restore defaults' }));
    expect(platformSettings.get().reservedSubdomains).toEqual(['careers', 'press']);
    await user.click(within(f).getByRole('button', { name: 'Confirm restore defaults' }));
    await waitFor(() => expect(platformSettings.get().reservedSubdomains).toEqual([]));
    expect(within(f).getByLabelText('Reserved subdomains')).toHaveValue('');
    expect(audit.all().some((a) => a.action === 'Restored the default signup settings (reserved subdomains)')).toBe(true);
    expect(within(f).queryByRole('button', { name: 'Restore defaults' })).not.toBeInTheDocument();
  });

  it('billing provider select offers Stripe and Paddle only, then saves the connected one', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=billing');
    const f = await form('Billing & dunning');
    const group = within(f).getByRole('radiogroup', { name: 'Billing provider' });
    expect(within(f).getAllByRole('radiogroup')[0]).toBe(group); // first field of the section
    expect(within(group).getByRole('radio', { name: 'Stripe' })).toHaveAttribute('aria-checked', 'true');
    expect(
      within(group)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['Stripe', 'Paddle']);
    expect(within(f).queryByText(/Lemon Squeezy/)).not.toBeInTheDocument();
    // The seed connects Paddle, so nothing asks to connect it first.
    expect(within(f).queryByRole('link', { name: 'Platform → Connections.' })).not.toBeInTheDocument();

    await user.click(within(group).getByRole('radio', { name: 'Paddle' }));
    await user.click(within(f).getByRole('button', { name: 'Save billing & dunning' }));
    await waitFor(() => expect(platformSettings.get().billingProvider).toBe('paddle'));
    expect(audit.all().some((a) => a.action === 'Updated platform settings: billing provider' && a.category === 'Security')).toBe(true);
    // Not resettable: it never counts as changed from default.
    expect(within(f).queryByText(/changed from default/)).not.toBeInTheDocument();
  });

  it('leaves the billing provider alone when restoring the billing defaults', async () => {
    platformSettings.patch({ billingProvider: 'paddle', dunningRetries: 5 });
    signInAs('Owner');
    const { user } = renderApp('/settings?section=billing');
    const f = await form('Billing & dunning');
    expect(within(f).getByText('1 changed from default')).toBeInTheDocument();
    await user.click(within(f).getByRole('button', { name: 'Restore defaults' }));
    await user.click(within(f).getByRole('button', { name: 'Confirm restore defaults' }));
    await waitFor(() => expect(platformSettings.get().dunningRetries).toBe(3));
    expect(platformSettings.get().billingProvider).toBe('paddle');
    expect(within(f).getByRole('radio', { name: 'Paddle' })).toHaveAttribute('aria-checked', 'true');
    expect(audit.all().some((a) => a.action === 'Restored the default billing settings (payment retries)')).toBe(true);
    const meta = await api.get<{ data: { fields: { key: string; default: unknown }[] } }>('/settings/meta');
    // Like Laravel, `key` is a snake_case value on the wire (the client only camelises object keys; useSettingsMeta maps it).
    expect(meta.data.fields.find((m) => m.key === 'billing_provider')?.default).toBeNull();
    expect(meta.data.fields.some((m) => m.key === 'billingProvider')).toBe(false);
  });

  it('sends a test email to the signed-in staff member', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=email');
    const f = await form('Email');
    await user.click(within(f).getByRole('button', { name: 'Send a test email' }));
    expect(await screen.findByText('Test email sent to sam@coursiva.io')).toBeInTheDocument();
    expect(audit.all().some((a) => a.action === 'Sent a test platform email to sam@coursiva.io')).toBe(true);
  });
});

/** A stand-in Web Audio context that records the master gain of each sound played. */
function fakeAudio() {
  const gains: number[] = [];
  const param = () => ({ value: 0, setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined });
  const node = <T extends object>(extra: T) => ({ ...extra, connect: (n: unknown) => n });
  class FakeAudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    createGain() {
      const gain = param();
      const g = node({ gain });
      // The master gain's value is set right after creation; record it on the next microtask.
      queueMicrotask(() => {
        if (gain.value > 0) gains.push(gain.value);
      });
      return g;
    }
    createBiquadFilter() {
      return node({ type: '', frequency: param() });
    }
    createOscillator() {
      return node({ type: '', frequency: param(), start: () => undefined, stop: () => undefined });
    }
    resume() {
      return Promise.resolve();
    }
  }
  vi.stubGlobal('AudioContext', FakeAudioContext);
  return gains;
}

describe('console settings — sound effects', () => {
  it('saves where sounds play and the volume, and audits them', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=sounds');
    const f = await form('Sound effects');
    expect(within(f).getByRole('switch', { name: 'Console' })).toHaveAttribute('aria-checked', 'true');
    expect(within(f).getByRole('switch', { name: 'Marketing site' })).toHaveAttribute('aria-checked', 'false');
    expect(within(f).getByText(/Each school still chooses in Site builder → Settings/)).toBeInTheDocument();
    const volume = within(f).getByRole('slider', { name: 'Volume' });
    expect(volume).toHaveValue('40');
    fireEvent.change(volume, { target: { value: '65' } });
    expect(within(f).getByText('65%')).toBeInTheDocument();
    await user.click(within(f).getByRole('switch', { name: 'Marketing site' }));
    await user.click(within(f).getByRole('button', { name: 'Save sound effects' }));
    await waitFor(() => expect(platformSettings.get()).toMatchObject({ soundsVolume: 65, soundsMarketingSite: true }));
    expect(
      audit.all().some((a) => a.action === 'Updated platform settings: marketing site sounds, sound volume' && a.category === 'Security'),
    ).toBe(true);
    const me = await api.get<{ data: { uiSounds: { enabled: boolean; volume: number } } }>('/auth/me');
    expect(me.data.uiSounds).toEqual({ enabled: true, volume: 65 });
  });

  it('previews the chosen, unsaved volume even while console sounds are off', async () => {
    const gains = fakeAudio();
    platformSettings.patch({ soundsConsole: false });
    signInAs('Owner');
    const { user } = renderApp('/settings?section=sounds');
    const f = await form('Sound effects');
    fireEvent.change(within(f).getByRole('slider', { name: 'Volume' }), { target: { value: '100' } });
    await user.click(within(f).getByRole('button', { name: 'Preview sound' }));
    await waitFor(() => expect(gains).toContain(0.6));
    expect(platformSettings.get().soundsVolume).toBe(40);
    vi.unstubAllGlobals();
  });

  it('validates the volume and the switches on the server', async () => {
    signInAs('Owner');
    await expect(api.patch('/settings', { soundsVolume: 4 })).rejects.toMatchObject({
      status: 422,
      fieldErrors: { soundsVolume: ['Volume must be between 5 and 100.'] },
    });
    await expect(api.patch('/settings', { soundsVolume: 101 })).rejects.toMatchObject({ status: 422 });
    await expect(api.patch('/settings', { soundsConsole: 'yes' })).rejects.toMatchObject({
      status: 422,
      fieldErrors: { soundsConsole: ['Must be on or off.'] },
    });
  });

  it('restores the shipped sound defaults', async () => {
    signInAs('Owner');
    platformSettings.patch({ soundsVolume: 90, soundsSchoolSites: false });
    await api.post('/settings/sections/sounds/reset');
    expect(platformSettings.get()).toMatchObject({
      soundsConsole: true,
      soundsDashboard: true,
      soundsSchoolSites: true,
      soundsMarketingSite: false,
      soundsVolume: 40,
    });
  });
});

describe('console settings — billing documents', () => {
  it('saves the issuer details documents print, validating the tax ID', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=legal');
    const f = await form('Legal');
    const taxId = within(f).getByLabelText('Tax ID');
    await user.type(taxId, '<VAT>');
    await user.click(within(f).getByRole('button', { name: 'Save legal' }));
    expect(await within(f).findByText('Use 2–40 letters, numbers, spaces and . - / characters.')).toBeInTheDocument();
    await user.clear(taxId);
    await user.type(taxId, 'GB 123 456 789');
    await user.type(within(f).getByLabelText('Tax ID label'), 'VAT');
    await user.type(within(f).getByLabelText('Website'), 'https://coursiva.io');
    await user.click(within(f).getByRole('button', { name: 'Save legal' }));
    await waitFor(() =>
      expect(platformSettings.get()).toMatchObject({
        legalTaxId: 'GB 123 456 789',
        legalTaxIdLabel: 'VAT',
        legalWebsite: 'https://coursiva.io',
      }),
    );
    // The API refuses what the form would have caught.
    const err = await api.patch('/settings', { legal_tax_id: '<script>' }).catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 422 });
  });

  it('sets the paper size, footer note and payment terms, and previews both documents', async () => {
    signInAs('Owner');
    const download = vi.spyOn(api, 'download').mockResolvedValue('invoice-preview.pdf');
    const { user } = renderApp('/settings?section=billing');
    const f = await form('Billing & dunning');
    await user.click(within(f).getByRole('radio', { name: 'Letter' }));
    await user.type(within(f).getByLabelText('Payment terms'), 'Payment is due on receipt.');
    await user.type(within(f).getByLabelText('Document footer note'), 'Thank you.');
    await user.click(within(f).getByRole('button', { name: 'Save billing & dunning' }));
    await waitFor(() =>
      expect(platformSettings.get()).toMatchObject({
        invoicePaperSize: 'letter',
        invoicePaymentTerms: 'Payment is due on receipt.',
        invoiceFooterNote: 'Thank you.',
      }),
    );
    const card = await screen.findByRole('region', { name: 'Billing documents' });
    await user.click(within(card).getByRole('button', { name: 'Preview invoice PDF' }));
    expect(download).toHaveBeenCalledWith('/settings/documents/preview', { kind: 'invoice' }, 'invoice-preview.pdf');
    await user.click(within(card).getByRole('button', { name: 'Preview credit note PDF' }));
    expect(download).toHaveBeenCalledWith('/settings/documents/preview', { kind: 'credit_note' }, 'credit-note-preview.pdf');
    download.mockRestore();
  });

  it('offers the preview under Branding with the document colour', async () => {
    signInAs('Owner');
    renderApp('/settings?section=branding');
    const f = await form('Branding');
    expect(within(f).getByLabelText('Document colour')).toHaveValue('#4F46E5');
    expect(await screen.findByRole('button', { name: 'Preview credit note PDF' })).toBeEnabled();
  });
});

describe('console settings — marketing site brand', () => {
  it('chooses what the marketing site shows: logo, name or both (Auto by default), and audits it', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=branding');
    const f = await form('Branding');
    const group = within(f).getByRole('radiogroup', { name: 'Marketing site brand' });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['Auto (recommended)', 'Logo', 'Name', 'Logo and name']);
    expect(within(group).getByRole('radio', { name: 'Auto (recommended)' })).toHaveAttribute('aria-checked', 'true');
    expect(within(f).getByText(/Shows your logo when you have one, otherwise your platform name/)).toBeInTheDocument();

    await user.click(within(group).getByRole('radio', { name: 'Logo and name' }));
    await user.click(within(f).getByRole('button', { name: 'Save branding' }));
    await waitFor(() => expect(platformSettings.get().marketingBrand).toBe('logo_name'));
    expect(audit.all().some((a) => a.action === 'Updated platform settings: marketing site brand' && a.category === 'Security')).toBe(true);
    expect(within(f).getByText('1 changed from default')).toBeInTheDocument();
  });

  it('refuses any other brand choice on the server and restores Auto with the branding defaults', async () => {
    signInAs('Owner');
    await expect(api.patch('/settings', { marketingBrand: 'both' })).rejects.toMatchObject({
      status: 422,
      fieldErrors: { marketingBrand: ['Choose Auto, Logo, Name or Logo and name.'] },
    });
    await api.patch('/settings', { marketingBrand: 'name' });
    expect(platformSettings.get().marketingBrand).toBe('name');
    await api.post('/settings/sections/branding/reset');
    expect(platformSettings.get().marketingBrand).toBe('auto');
  });
});

describe('console settings — brand assets', () => {
  it('refuses SVG and uploads a PNG with a preview', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=branding');
    const input = await screen.findByLabelText('Upload Platform logo');
    // The input is hidden behind its button, and its `accept` hides SVG; a forced file still reaches the server, which refuses it.
    fireEvent.change(input, {
      target: { files: [new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'logo.svg', { type: 'image/svg+xml' })] },
    });
    expect(await screen.findByText('Upload a PNG, JPEG or WebP image. SVG isn’t accepted: it can carry script.')).toBeInTheDocument();
    expect(platformSettings.get().brandAssets.find((a) => a.slot === 'logo')?.url).toBeNull();

    fireEvent.change(input, { target: { files: [new File([new Uint8Array([137, 80, 78, 71])], 'logo.png', { type: 'image/png' })] } });
    await waitFor(() => expect(platformSettings.get().brandAssets.find((a) => a.slot === 'logo')?.url).toBeTruthy());
    expect(await screen.findByRole('img', { name: 'Platform logo preview' })).toHaveAttribute('src', 'data:image/png;base64,iVBORw==');
    expect(platformSettings.get().brandAssets.find((a) => a.slot === 'logo')?.url).toBe('data:image/png;base64,iVBORw==');
    expect(audit.all().some((a) => a.action === 'Uploaded the platform logo')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Remove Platform logo' }));
    await user.click(screen.getByRole('button', { name: 'Confirm remove Platform logo' }));
    await waitFor(() => expect(platformSettings.get().brandAssets.find((a) => a.slot === 'logo')?.url).toBeNull());
  });
});

describe('console settings — other sections', () => {
  it('points integration policies at Feature availability (the old policy switches are gone)', async () => {
    signInAs('Owner');
    renderApp('/settings?section=integrations');
    expect(await screen.findByRole('link', { name: 'Feature availability.' })).toHaveAttribute(
      'href',
      '/platform/availability#avail-integrations',
    );
    expect(screen.queryByRole('switch', { name: 'Let tenants use their own processor' })).not.toBeInTheDocument();
  });

  it('removes tax regions after confirming and rejects numbering that goes backwards', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=tax');
    const regions = await screen.findByRole('list', { name: 'Stripe tax registrations' });
    await user.click(within(regions).getByRole('button', { name: 'End GB' }));
    expect(settingsTables.regions.find('taxreg_gb')).toBeDefined();
    await user.click(within(regions).getByRole('button', { name: 'Confirm end GB' }));
    await waitFor(() => expect(settingsTables.regions.find('taxreg_gb')).toBeUndefined());

    const numbering = await form('Invoice numbering');
    const next = within(numbering).getByLabelText('Next number');
    await user.clear(next);
    await user.type(next, '100');
    await user.click(within(numbering).getByRole('button', { name: 'Save numbering' }));
    expect(await within(numbering).findByText(/must be at least 20261/)).toBeInTheDocument();
    expect(settingsTables.tax.get().nextInvoiceNumber).toBe(20261);
  });

  it('turns tax off for every school purchase in plain words, and says Paddle always collects tax (F8)', async () => {
    signInAs('Owner');
    const { user } = renderApp('/settings?section=tax');
    const toggle = await screen.findByRole('switch', { name: 'Charge tax on school purchases' });
    expect(toggle).toBeChecked();
    expect(
      screen.getByText(
        'When off, schools pay no tax on any Coursiva purchase (plans, add-ons, domains). Uses Stripe Tax and each school’s billing address.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Doesn’t apply while Paddle is the billing provider: Paddle is the merchant of record and always collects tax itself.',
      ),
    ).toBeInTheDocument();
    await user.click(toggle);
    await waitFor(() => expect(settingsTables.tax.get().stripeTax).toBe(false));
    expect(await screen.findByText('Tax off — schools pay no tax on any Coursiva purchase')).toBeInTheDocument();
  });

  it('locks the tax switch while Paddle bills schools (F8)', async () => {
    signInAs('Owner');
    platformSettings.patch({ billingProvider: 'paddle' });
    renderApp('/settings?section=tax');
    expect(await screen.findByRole('switch', { name: 'Charge tax on school purchases' })).toBeDisabled();
    expect(
      screen.getByText(
        'Paddle is the merchant of record and always collects tax itself, so these settings don’t apply while it bills schools.',
      ),
    ).toBeInTheDocument();
  });

  // W6 e2e: the preview padded the number (INV-001002) while both backends issue INV-1002.
  it('previews the next invoice number the way invoices are numbered', async () => {
    signInAs('Owner');
    renderApp('/settings?section=tax');
    const numbering = await form('Invoice numbering');
    const prefix = settingsTables.tax.get().invoicePrefix.toUpperCase();
    expect(within(numbering).getByText(`${prefix}20261`)).toBeInTheDocument();
    expect(within(numbering).queryByText(`${prefix}020261`)).not.toBeInTheDocument();
  });
});

describe('console settings — permissions', () => {
  it('is read-only without platform.manage', async () => {
    signInAs('Support');
    const { user } = renderApp('/settings?section=signup');
    const f = await form('Signup & provisioning');
    expect(within(f).getByLabelText('Trial length (days)')).toBeDisabled();
    expect(within(f).getByRole('switch', { name: 'Public sign-up' })).toBeDisabled();
    expect(within(f).queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();
    expect(within(f).queryByRole('button', { name: 'Restore defaults' })).not.toBeInTheDocument();
    expect(screen.getByText(/Changing them needs the “Manage platform settings” permission/)).toBeInTheDocument();

    await user.click(within(await nav()).getByRole('link', { name: /^Branding/ }));
    await form('Branding');
    expect(screen.queryByLabelText('Upload Platform logo')).not.toBeInTheDocument();

    // Personal appearance stays available to everyone.
    await user.click(within(await nav()).getByRole('link', { name: /^Appearance/ }));
    expect(await screen.findByRole('button', { name: 'Emerald' })).toBeEnabled();
  });

  it('needs billing.manage to change the billing provider', async () => {
    rolePermissions.patch({ Admin: rolePermissions.get().Admin.filter((p) => p !== 'billing.manage') });
    signInAs('Admin');
    renderApp('/settings?section=billing');
    const f = await form('Billing & dunning');
    expect(within(f).getByRole('radio', { name: 'Paddle' })).toBeDisabled();
    expect(within(f).getByText(/Changing the billing provider needs the “Manage billing & pricing” permission/)).toBeInTheDocument();
    expect(within(f).getByLabelText('Payment retries before suspension')).toBeEnabled();
    await expect(api.patch('/settings', { billingProvider: 'paddle' })).rejects.toMatchObject({
      status: 403,
      message: 'Changing the billing provider needs the billing.manage permission.',
    });
    expect(platformSettings.get().billingProvider).toBe('stripe');
  });
});
