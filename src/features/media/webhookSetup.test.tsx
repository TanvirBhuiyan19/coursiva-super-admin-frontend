import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MOCK_STRIPE_API_VERSION, MOCK_WEBHOOK_BASE } from '@/mocks/webhooks';
import { renderApp, signInAs } from '@/test/utils';

const MISSING = 'No secret: webhook deliveries are refused';

describe('webhook setup on connection cards', () => {
  it('shows Stripe’s two webhooks separately, with URL, scope, API version and events to copy', async () => {
    signInAs('Owner');
    const { user } = renderApp('/platform/connections');
    const card = await screen.findByRole('region', { name: 'Stripe' });
    const setup = within(card).getByRole('group', { name: 'Stripe webhook setup' });
    expect(within(setup).getByRole('heading', { name: /^Webhook setup · \d endpoints/ })).toBeInTheDocument();
    await user.click(within(setup).getByRole('button', { name: /^Webhook setup · \d endpoints/ }));

    const platform = within(setup).getByRole('group', { name: 'Platform account' });
    const connect = within(setup).getByRole('group', { name: 'Connected accounts (schools’ sales, partner payouts)' });
    expect(within(platform).getByText(`${MOCK_WEBHOOK_BASE}/api/v1/webhooks/stripe`)).toBeInTheDocument();
    expect(within(connect).getByText(`${MOCK_WEBHOOK_BASE}/api/v1/webhooks/stripe-connect`)).toBeInTheDocument();
    expect(within(platform).getByText('Your account')).toBeInTheDocument();
    expect(within(connect).getByText('Connected accounts')).toBeInTheDocument();
    expect(within(connect).getAllByText(MOCK_STRIPE_API_VERSION).length).toBeGreaterThan(0);
    expect(within(connect).getByText('Snapshot')).toBeInTheDocument();
    // Not connected: deliveries are refused, and the card says where each secret goes.
    expect(within(platform).getByText(MISSING)).toBeInTheDocument();
    expect(within(connect).getByText(MISSING)).toBeInTheDocument();
    expect(within(platform).getByText(/Paste the signing secret into “Webhook signing secret”/)).toBeInTheDocument();
    expect(within(connect).getByText(/Paste the signing secret into “Connect webhook signing secret”/)).toBeInTheDocument();
    expect(within(platform).getByRole('link', { name: 'Open the Stripe Platform account webhook page (new tab)' })).toHaveAttribute(
      'href',
      'https://dashboard.stripe.com/webhooks',
    );

    // Copy the URL: the button says Copied, and it is announced.
    const copyUrl = within(platform).getByRole('button', { name: 'Copy the Stripe Platform account webhook URL' });
    await user.click(copyUrl);
    expect(await navigator.clipboard.readText()).toBe(`${MOCK_WEBHOOK_BASE}/api/v1/webhooks/stripe`);
    expect(copyUrl).toHaveTextContent('Copied');
    expect(
      within(platform)
        .getAllByRole('status')
        .map((s) => s.textContent),
    ).toEqual(['Copied', '']);

    // Copy all events, one per line.
    expect(within(connect).getByText('16 events')).toBeInTheDocument();
    await user.click(within(connect).getByRole('button', { name: /Copy all 16 events of the Stripe Connected accounts/ }));
    const events = (await navigator.clipboard.readText()).split('\n');
    expect(events).toContain('account.updated');
    expect(events).toContain('payment_intent.payment_failed');
    expect(events).toHaveLength(16);
  });

  it('keeps the setup closed by default, with the missing-secret warning visible on its row', async () => {
    signInAs('Owner');
    const { user } = renderApp('/platform/connections');
    const card = await screen.findByRole('region', { name: 'Stripe' });
    const setup = within(card).getByRole('group', { name: 'Stripe webhook setup' });
    const toggle = within(setup).getByRole('button', { name: /^Webhook setup · \d endpoints/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // Not connected: the row says deliveries are refused, visibly, while closed.
    expect(toggle).toHaveAccessibleName(new RegExp(`^Webhook setup · \\d endpoints .*${MISSING}`));
    expect(within(toggle).getByText(MISSING)).toBeVisible();
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    expect(panel).not.toBeVisible();
    expect(within(setup).queryByRole('button', { name: 'Copy the Stripe Platform account webhook URL' })).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panel).toBeVisible();
    // The steps are a plain list inside (no disclosure inside the disclosure).
    expect(within(panel).getAllByRole('heading', { name: 'Setup steps' }).length).toBeGreaterThan(1);
    expect(panel.querySelector('details')).toBeNull();
    // Opening one card leaves the others closed.
    const paddle = screen.getByRole('group', { name: 'Paddle webhook setup' });
    expect(within(paddle).getByRole('button', { name: /^Webhook setup/ })).toHaveAttribute('aria-expanded', 'false');

    // Keyboard: Enter and Space toggle it.
    toggle.focus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('says when the secret is set, and that an optional webhook can be skipped', async () => {
    signInAs('Owner');
    renderApp('/platform/connections');
    // Paddle is seeded connected with its webhook secret.
    const paddle = await screen.findByRole('group', { name: 'Paddle webhook setup' });
    expect(within(paddle).getByText('Secret set')).toBeInTheDocument();
    expect(within(paddle).queryByText(MISSING)).not.toBeInTheDocument();
    // The secret itself never reaches the page.
    expect(document.body.innerHTML).not.toContain('pdl_ntfset_01j9x4d2f7h3k6m9p1r4t7w0z3_mock');
  });

  it('marks Mux’s webhook optional on the media screen', async () => {
    signInAs('Owner');
    renderApp('/platform/media?section=drm');
    const mux = await screen.findByRole('group', { name: 'Mux webhook setup' });
    expect(within(mux).getByText('No secret (optional)')).toBeInTheDocument();
    expect(within(mux).getByText(/transcodes still settle by polling/)).toBeInTheDocument();
    expect(within(mux).getByText('video.asset.ready')).toBeInTheDocument();
  });

  it('shows no webhook section on services without one', async () => {
    signInAs('Owner');
    renderApp('/platform/connections?section=cdn');
    const cf = await screen.findByRole('region', { name: 'Cloudflare for SaaS' });
    expect(within(cf).queryByRole('group', { name: /webhook setup/ })).not.toBeInTheDocument();
  });
});
