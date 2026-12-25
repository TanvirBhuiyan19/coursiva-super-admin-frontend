import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { audit, session } from '@/mocks/collections';
import { route } from '@/mocks/http';
import { server } from '@/mocks/server';
import { renderApp, signInAs } from '@/test/utils';
import { imageDelivery } from './mock';

// Video & storage → Storage → Image delivery (docs/api/settings.md → Image delivery): the image CDN for srcsets.
const card = async () => within(await screen.findByRole('region', { name: 'Image delivery' }));

describe('console settings → Storage → Image delivery', () => {
  it('saves the provider, host and switch, and audits it', async () => {
    signInAs('Owner');
    const { user } = renderApp('/platform/media?section=storage');
    const c = await card();
    expect(await c.findByRole('radio', { name: 'Cloudflare' })).toBeChecked();
    const toggle = c.getByRole('switch', { name: 'Resize images through the CDN' });
    expect(toggle).not.toBeChecked();
    expect(c.queryByRole('button', { name: 'Save' })).toBeNull();

    await user.click(c.getByRole('radio', { name: 'Bunny' }));
    await user.type(c.getByRole('textbox', { name: 'Host' }), 'Pull.B-CDN.net');
    await user.click(toggle);
    await user.click(c.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(imageDelivery.get()).toMatchObject({ provider: 'bunny', host: 'pull.b-cdn.net', enabled: true }));
    expect(audit.all().some((a) => a.action === 'Image delivery on (Bunny, pull.b-cdn.net)')).toBe(true);
  });

  it('Bunny: a write-only API key — saved behind "Key saved", replaceable, never displayed', async () => {
    signInAs('Owner');
    const { user } = renderApp('/platform/media?section=storage');
    const c = await card();
    // Cloudflare: no key field.
    await c.findByRole('radio', { name: 'Cloudflare' });
    expect(c.queryByLabelText('Bunny API key', { selector: 'input' })).toBeNull();

    await user.click(c.getByRole('radio', { name: 'Bunny' }));
    const field = c.getByLabelText('Bunny API key', { selector: 'input' });
    expect(field).toHaveAttribute('type', 'password');
    expect(field).toHaveAttribute('autocomplete', 'new-password');
    await user.type(c.getByRole('textbox', { name: 'Host' }), 'pull.b-cdn.net');
    await user.type(field, 'bunny-secret-123');
    await user.click(c.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(imageDelivery.get()).toMatchObject({ provider: 'bunny', bunnyApiKey: 'bunny-secret-123' }));

    // Stored: "Key saved" + Replace, no field, and the key appears nowhere in the card.
    expect(await c.findByText('Key saved')).toBeInTheDocument();
    expect(c.queryByLabelText('Bunny API key', { selector: 'input' })).toBeNull();
    const region = await screen.findByRole('region', { name: 'Image delivery' });
    expect(region.innerHTML).not.toContain('bunny-secret-123');

    // Replace opens an empty field (focused); "Keep saved key" backs out without changing anything.
    await user.click(c.getByRole('button', { name: 'Replace key' }));
    const replace = c.getByLabelText('Bunny API key', { selector: 'input' });
    expect(replace).toHaveValue('');
    expect(replace).toHaveFocus();
    await user.click(c.getByRole('button', { name: 'Keep saved key' }));
    expect(c.getByText('Key saved')).toBeInTheDocument();

    await user.click(c.getByRole('button', { name: 'Replace key' }));
    await user.type(c.getByLabelText('Bunny API key', { selector: 'input' }), 'bunny-secret-456');
    await user.click(c.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(imageDelivery.get().bunnyApiKey).toBe('bunny-secret-456'));
    expect(await c.findByText('Key saved')).toBeInTheDocument();
  });

  it('Bunny key save goes through the password prompt (423) like every change here', async () => {
    signInAs('Owner');
    session.patch({ passwordConfirmedAt: null });
    const { user } = renderApp('/platform/media?section=storage');
    const c = await card();
    await user.click(await c.findByRole('radio', { name: 'Bunny' }));
    await user.type(c.getByRole('textbox', { name: 'Host' }), 'pull.b-cdn.net');
    await user.type(c.getByLabelText('Bunny API key', { selector: 'input' }), 'k-1');
    await user.click(c.getByRole('button', { name: 'Save' }));
    const prompt = await screen.findByRole('dialog', { name: 'Confirm your password' });
    expect(imageDelivery.get().bunnyApiKey ?? null).toBeNull();
    await user.type(within(prompt).getByLabelText('Password'), 'password');
    await user.click(within(prompt).getByRole('button', { name: 'Confirm and continue' }));
    await waitFor(() => expect(imageDelivery.get().bunnyApiKey).toBe('k-1'));
    expect(await c.findByText('Key saved')).toBeInTheDocument();
  });

  it('refuses an IP address or localhost as the host before calling the API', async () => {
    signInAs('Owner');
    const { user } = renderApp('/platform/media?section=storage');
    const c = await card();
    const host = await c.findByRole('textbox', { name: 'Host' });
    for (const bad of ['127.0.0.1', 'localhost', 'https://img.example.com']) {
      await user.clear(host);
      await user.type(host, bad);
      await user.click(c.getByRole('button', { name: 'Verify' }));
      expect(await c.findByText(/Enter a public host name like images\.example\.com/)).toBeInTheDocument();
    }
  });

  it('saves the image quality (60–90, 80 recommended) with the rest of the card', async () => {
    signInAs('Owner');
    const { user } = renderApp('/platform/media?section=storage');
    const c = await card();
    const q = await c.findByRole('combobox', { name: 'Image quality' });
    expect(q).toHaveValue('80');
    await user.selectOptions(q, '70');
    await user.click(c.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(imageDelivery.get().quality).toBe(70));
  });

  it("refuses the bucket's own address (R2 S3 API, r2.dev, S3) and says to use a custom domain", async () => {
    signInAs('Owner');
    const { user } = renderApp('/platform/media?section=storage');
    const c = await card();
    const host = await c.findByRole('textbox', { name: 'Host' });
    for (const bad of ['abc123.r2.cloudflarestorage.com', 'pub-abc.r2.dev', 'bucket.s3.us-east-1.amazonaws.com']) {
      await user.clear(host);
      await user.type(host, bad);
      await user.click(c.getByRole('button', { name: 'Verify' }));
      expect(await c.findByText(/Connect a custom domain to the bucket/)).toBeInTheDocument();
    }
  });

  it('shows the verify result: ok, then the reason when the CDN didn’t resize', async () => {
    signInAs('Owner');
    const { user } = renderApp('/platform/media?section=storage');
    const c = await card();
    const host = await c.findByRole('textbox', { name: 'Host' });
    await user.type(host, 'images.coursiva.io');
    await user.click(c.getByRole('button', { name: 'Verify' }));
    expect(await c.findByText('The CDN resized the test image to WebP. Delivery will work.')).toBeInTheDocument();

    await user.clear(host);
    await user.type(host, 'img.school.example');
    await user.click(c.getByRole('button', { name: 'Verify' }));
    expect(await c.findByText(/Turn on Image Transformations for the zone/)).toBeInTheDocument();
    expect(imageDelivery.get().host).toBeNull(); // Verify never saves
  });

  it('warns when delivery is off in production', async () => {
    server.use(
      http.get(route('/settings/image-delivery'), () =>
        HttpResponse.json({ data: { provider: 'cloudflare', host: null, enabled: false, production: true, probe_url: null } }),
      ),
    );
    signInAs('Owner');
    renderApp('/platform/media?section=storage');
    const c = await card();
    expect(await c.findByRole('alert')).toHaveTextContent(/Image delivery is off in production/);
  });

  it('is read-only without platform.manage', async () => {
    signInAs('Read-only');
    renderApp('/platform/media?section=storage');
    const c = await card();
    expect(await c.findByRole('switch', { name: 'Resize images through the CDN' })).toBeDisabled();
    expect(c.queryByRole('button', { name: 'Verify' })).toBeNull();
    expect(c.getByText(/Changing image delivery needs/)).toBeInTheDocument();
  });
});
