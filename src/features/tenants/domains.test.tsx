import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { audit, tenants } from '@/mocks/collections';
import { route } from '@/mocks/http';
import { server } from '@/mocks/server';
import { renderApp, signInAs } from '@/test/utils';

// The tenant drawer's Domains section (docs/api/tenants.md → Domains; integration rulings I3–I6).
async function domainsSection() {
  const drawer = await screen.findByRole('dialog', { name: 'Amplify Coaching' });
  const section = within(drawer).getByRole('region', { name: 'Domains' });
  await within(section).findAllByRole('list', { name: 'Addresses of Amplify Coaching' });
  return section;
}

const row = (section: HTMLElement, host: string) =>
  within(section).getByText(host, { selector: '.mono.t-sm' }).closest('li') as HTMLElement;

describe('tenant drawer → Domains', () => {
  it('lists every address with its role, health and status in words, and the recent events', async () => {
    signInAs('Owner');
    renderApp('/tenants/tn_amplify');
    const section = await domainsSection();
    const primary = row(section, 'learn.amplifycoaching.com');
    expect(within(primary).getByText('Primary')).toBeInTheDocument();
    expect(within(primary).getByText('Healthy')).toBeInTheDocument();
    expect(within(primary).getByText(/Custom domain · DNS verified · Certificate active/)).toBeInTheDocument();
    // Registered elsewhere: the per-address RDAP expiry (wave B M5).
    expect(within(primary).getByText(/Registered elsewhere at Example Registrar · expires /)).toBeInTheDocument();
    const pending = row(section, 'www.amplifycoaching.com');
    expect(within(pending).getByText('Alias')).toBeInTheDocument();
    expect(within(pending).getByText('Pending')).toBeInTheDocument();
    expect(within(pending).getByText('To fix: CNAME missing')).toBeInTheDocument();
    // The platform subdomain: no reissue, no remove; the old hard-coded "Verified" label is gone.
    const sub = row(section, 'amplify.coursiva.io');
    expect(within(sub).getByText('Platform subdomain')).toBeInTheDocument();
    expect(within(sub).queryByRole('button', { name: /Reissue|Remove/ })).toBeNull();
    expect(within(section).queryByText('✓ DNS · SSL')).toBeNull();
    // Reissue only on a live custom address.
    expect(within(pending).queryByRole('button', { name: /Reissue/ })).toBeNull();
    expect(within(primary).getByRole('button', { name: 'Reissue SSL: learn.amplifycoaching.com' })).toBeInTheDocument();
    expect(within(section).getByText('2 of 3 custom domains')).toBeInTheDocument();
    expect(within(section).getByRole('list', { name: 'Recent domain events' })).toBeInTheDocument();
  });

  it('runs check now and reissue per address, audited', async () => {
    signInAs('Owner');
    const { user } = renderApp('/tenants/tn_amplify');
    const section = await domainsSection();
    await user.click(within(row(section, 'www.amplifycoaching.com')).getByRole('button', { name: 'Check now: www.amplifycoaching.com' }));
    expect(await screen.findByText('Checked www.amplifycoaching.com: Pending')).toBeInTheDocument();
    await user.click(
      within(row(section, 'learn.amplifycoaching.com')).getByRole('button', {
        name: 'Reissue SSL: learn.amplifycoaching.com',
      }),
    );
    expect(await screen.findByText('SSL certificate reissued for learn.amplifycoaching.com')).toBeInTheDocument();
    const texts = audit
      .all()
      .filter((a) => a.tenantId === 'tn_amplify')
      .map((a) => a.action);
    expect(texts).toContain('Checked domain www.amplifycoaching.com');
    expect(texts).toContain('Reissued SSL certificate for learn.amplifycoaching.com');
  });

  it('removes an address only with a reason, and the primary moves on', async () => {
    signInAs('Owner');
    const { user } = renderApp('/tenants/tn_amplify');
    const section = await domainsSection();
    await user.click(within(row(section, 'learn.amplifycoaching.com')).getByRole('button', { name: 'Remove learn.amplifycoaching.com' }));
    const form = within(section).getByRole('form', { name: 'Remove learn.amplifycoaching.com from this school' });
    await user.click(within(form).getByRole('button', { name: 'Remove address' }));
    expect(await within(form).findByText('Give a reason between 3 and 500 characters.')).toBeInTheDocument();
    await user.type(within(form).getByLabelText('Reason (sent to the Owner)'), 'Phishing report from the registrar');
    await user.click(within(form).getByRole('button', { name: 'Remove address' }));
    expect(await screen.findByText('learn.amplifycoaching.com removed — the Owner has been emailed')).toBeInTheDocument();
    await waitFor(() => expect(within(section).queryByText('learn.amplifycoaching.com', { selector: '.mono.t-sm' })).toBeNull());
    expect(tenants.find('tn_amplify')!.domain).toBe('amplify.coursiva.io');
    expect(
      audit
        .all()
        .some(
          (a) => a.action === 'Removed custom domain learn.amplifycoaching.com for the school. Reason: Phishing report from the registrar',
        ),
    ).toBe(true);
  });

  it('shows the server’s reason error next to the field', async () => {
    server.use(
      http.delete(route('/tenants/:id/domains/addresses/:address'), () =>
        HttpResponse.json(
          { message: 'Bad reason', code: 'validation_failed', errors: { reason: ['The server says no.'] } },
          { status: 422 },
        ),
      ),
    );
    signInAs('Owner');
    const { user } = renderApp('/tenants/tn_amplify');
    const section = await domainsSection();
    await user.click(within(row(section, 'www.amplifycoaching.com')).getByRole('button', { name: 'Remove www.amplifycoaching.com' }));
    const form = within(section).getByRole('form', { name: 'Remove www.amplifycoaching.com from this school' });
    await user.type(within(form).getByLabelText('Reason (sent to the Owner)'), 'Duplicate address');
    await user.click(within(form).getByRole('button', { name: 'Remove address' }));
    expect(await within(form).findByText('The server says no.')).toBeInTheDocument();
  });

  it('opens a domain’s full activity', async () => {
    signInAs('Owner');
    const { user } = renderApp('/tenants/tn_amplify');
    const section = await domainsSection();
    const toggles = within(section).getAllByRole('button', { name: 'View all activity' });
    await user.click(toggles[0]!);
    expect(await within(section).findByRole('list', { name: 'All activity for amplifycoaching.com' })).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Hide activity' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('is read-only without tenants.manage', async () => {
    signInAs('Read-only');
    renderApp('/tenants/tn_amplify');
    const section = await domainsSection();
    expect(within(section).queryByRole('button', { name: /Check|Reissue|Remove/ })).toBeNull();
  });
});
