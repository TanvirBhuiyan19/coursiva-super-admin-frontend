import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { Resource } from '@/lib/api/types';
import { audit } from '@/mocks/collections';
import { renderApp, signInAs } from '@/test/utils';
import { proofFacts, proofItems } from './mock';
import type { ProofItem, WebsiteProof } from './types';

const facts = () => screen.findByRole('form', { name: 'Website facts' });
const list = (name: string) => screen.findByRole('list', { name });
const audited = (action: string) => audit.all().some((a) => a.action === action && a.category === 'Website');

async function apiError(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
  }
  throw new Error('expected an API error');
}

describe('website social proof', () => {
  it('shows the facts with the live school count and every entry by position', async () => {
    signInAs('Owner');
    const { unmount } = renderApp('/website/proof');
    const form = await facts();
    expect(within(form).getByLabelText('Founded (year)')).toHaveValue('2022');
    expect(within(form).getByLabelText('Creator earnings (USD)')).toHaveValue('');
    expect(within(form).getByRole('switch', { name: 'Show the live school count' })).toBeChecked();
    expect(within(form).getByLabelText('Review sites')).toHaveValue('G2, Capterra');
    const { data } = await api.get<Resource<WebsiteProof>>('/website/proof');
    expect(form).toHaveTextContent(`${data.live.schools} schools are live right now`);
    expect(screen.getByText(/hides any section with nothing published/)).toBeInTheDocument();
    unmount();

    renderApp('/website/proof?section=results');
    const items = within(await list('Customer results')).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Orthodontics · UK');
    expect(items[0]).toHaveTextContent(/Permission recorded/);
  });

  it('saves the facts, clears the rating and audits it', async () => {
    signInAs('Owner');
    const { user } = renderApp('/website/proof');
    const form = await facts();
    const save = within(form).getByRole('button', { name: 'Save facts' });
    expect(save).toBeDisabled();
    const team = within(form).getByLabelText('Team size');
    await user.clear(team);
    await user.type(team, '30');
    await user.type(within(form).getByLabelText('Creator earnings (USD)'), '2500000');
    await user.click(within(form).getByRole('switch', { name: 'Show an overall rating' }));
    expect(within(form).queryByLabelText('Review sites')).not.toBeInTheDocument();
    await user.click(save);
    expect(await screen.findByText(/Website facts saved/)).toBeInTheDocument();
    expect(proofFacts.get()).toMatchObject({ teamSize: 30, earnedTotal: 2500000, rating: null, foundedYear: 2022 });
    expect(audited('Updated the website facts')).toBe(true);
    await waitFor(() => expect(save).toBeDisabled());
  });

  it('validates the facts before saving', async () => {
    signInAs('Owner');
    const { user } = renderApp('/website/proof');
    const form = await facts();
    const uptime = within(form).getByLabelText('Uptime, last 90 days (%)');
    await user.clear(uptime);
    await user.type(uptime, '101');
    const sources = within(form).getByLabelText('Review sites');
    await user.clear(sources);
    await user.click(within(form).getByRole('button', { name: 'Save facts' }));
    expect(await within(form).findByText('Enter 90–100 with at most 2 decimals.')).toBeInTheDocument();
    expect(within(form).getByText('Name 1–4 review sites, each up to 40 characters.')).toBeInTheDocument();
    expect(proofFacts.get().uptimePct).toBe(99.95);
    expect(audited('Updated the website facts')).toBe(false);
  });

  it('adds a testimonial, recording the customer’s permission only when ticked', async () => {
    signInAs('Owner');
    const { user } = renderApp('/website/proof?section=testimonials');
    await list('Testimonials');
    await user.click(screen.getByRole('button', { name: 'Add testimonial' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a testimonial' });
    await user.type(within(dialog).getByLabelText('Quote'), 'We sold out our first cohort within a week of launch.');
    await user.type(within(dialog).getByLabelText('Name'), 'Sample Customer C');
    await user.type(within(dialog).getByLabelText('Title and organisation'), 'Founder, Example Studio');
    await user.selectOptions(within(dialog).getByLabelText('Language'), 'de');
    // Sample or placeholder entries need no permission: the tick is optional.
    expect(within(dialog).getByLabelText(/written permission/)).not.toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await screen.findByText(/Testimonial added — publish it to show it/)).toBeInTheDocument();
    const row = proofItems.all().find((i) => i.name === 'Sample Customer C')!;
    expect(row).toMatchObject({ kind: 'testimonial', locale: 'de', published: false, position: 3, consentAt: null });
    expect(audited('Added a testimonial: Sample Customer C')).toBe(true);
    await waitFor(async () => expect(within(await list('Testimonials')).getAllByRole('listitem')).toHaveLength(3));
  });

  it('only accepts https links for review badges', async () => {
    signInAs('Owner');
    const { user } = renderApp('/website/proof?section=badges');
    await list('Review badges');
    await user.click(screen.getByRole('button', { name: 'Add review badge' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a review badge' });
    expect(within(dialog).queryByLabelText(/written permission/)).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Review site'), 'Trustpilot');
    await user.type(within(dialog).getByLabelText('Badge'), 'Excellent · 2026');
    await user.type(within(dialog).getByLabelText('Public listing (https)'), 'http://example.com/reviews');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await within(dialog).findByText('Enter a full https:// link (up to 500 characters).')).toBeInTheDocument();
    expect(proofItems.all().some((i) => i.platform === 'Trustpilot')).toBe(false);
  });

  it('publishes, reorders and removes entries', async () => {
    signInAs('Owner');
    const { user } = renderApp('/website/proof?section=results');
    await list('Customer results');
    await user.click(screen.getByRole('switch', { name: 'Publish Fitness coach · US' }));
    await waitFor(() => expect(proofItems.find('mpi_seed_result3')?.published).toBe(true));
    expect(audited('Published a result: Fitness coach · US')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Move Orthodontics · UK down' }));
    await waitFor(() => expect(proofItems.find('mpi_seed_result1')?.position).toBe(2));
    expect(proofItems.find('mpi_seed_result2')?.position).toBe(1);
    expect(audited('Reordered the results')).toBe(true);
    await waitFor(async () =>
      expect(within(await list('Customer results')).getAllByRole('listitem')[0]).toHaveTextContent('Language school · DE'),
    );

    const remove = screen.getByRole('button', { name: 'Remove Fitness coach · US' });
    await user.click(remove);
    await user.click(screen.getByRole('button', { name: 'Confirm remove' }));
    await waitFor(() => expect(proofItems.find('mpi_seed_result3')).toBeUndefined());
    expect(audited('Removed a result: Fitness coach · US')).toBe(true);
  });

  it('enforces the contract rules on the API', async () => {
    signInAs('Owner');
    // The permission tick is optional; a recorded one is kept through edits.
    const before = proofItems.find('mpi_seed_testimonial1')!.consentAt;
    await api.patch('/website/proof/items/mpi_seed_testimonial1', { quote: 'A new quote that is long enough.' });
    await api.patch('/website/proof/items/mpi_seed_testimonial1', { quote: 'Another new quote, long enough too.', consent: true });
    expect(proofItems.find('mpi_seed_testimonial1')!.consentAt).toBe(before);
    await api.patch('/website/proof/items/mpi_seed_testimonial2', { published: true });
    expect(audited('Published a testimonial: Sample Customer B')).toBe(true);

    expect((await apiError(api.patch('/website/proof/items/mpi_seed_badge1', { kind: 'result' }))).field('kind')).toBeDefined();
    expect((await apiError(api.patch('/website/proof/items/mpi_seed_badge1', { quote: 'x' }))).field('quote')).toBeDefined();
    expect((await apiError(api.patch('/website/proof/items/mpi_nope', { published: true }))).status).toBe(404);
    expect((await apiError(api.put('/website/proof/order', { kind: 'badge', ids: ['mpi_seed_badge1'] }))).field('ids')).toBeDefined();
    expect(
      (await apiError(api.put('/website/proof/facts', { ...proofFacts.get(), rating: { value: 4.85, count: 0, sources: [] } })))
        .fieldErrors,
    ).toMatchObject({
      'rating.value': expect.any(Array) as unknown,
      'rating.count': expect.any(Array) as unknown,
      'rating.sources': expect.any(Array) as unknown,
    });
    const sample = (
      await api.post<Resource<ProofItem>>('/website/proof/items', {
        kind: 'result',
        who: 'Clinic · FR',
        amount: 5,
        period: 'year',
        summary: 'teaching',
      })
    ).data;
    expect(sample.consentAt).toBeNull();
    await api.delete(`/website/proof/items/${sample.id}`);

    // At most 50 per kind.
    const now = new Date().toISOString();
    for (let i = 0; i < 48; i++)
      proofItems.insert({
        ...(proofItems.find('mpi_seed_badge1') as ProofItem),
        id: `mpi_fill${i}`,
        position: 10 + i,
        createdAt: now,
        updatedAt: now,
      });
    const full = await apiError(
      api.post('/website/proof/items', { kind: 'badge', platform: 'G2', label: 'Leader', url: 'https://g2.com/x' }),
    );
    expect(full.field('kind')).toBe('You can keep at most 50 badges.');
  });

  it('is read-only without website.manage', async () => {
    signInAs('Read-only');
    const { user } = renderApp('/website/proof');
    const form = await facts();
    expect(within(form).getByLabelText('Team size')).toBeDisabled();
    expect(within(form).queryByRole('button', { name: 'Save facts' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /Customer results/ }));
    const items = within(await list('Customer results')).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Add customer result' })).not.toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: /^Publish / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    expect((await apiError(api.put('/website/proof/facts', proofFacts.get()))).status).toBe(403);
  });

  it('is not available without website.view', async () => {
    signInAs('Finance');
    renderApp('/website/proof');
    expect(await screen.findByRole('heading', { name: 'You don’t have access to this screen' })).toBeInTheDocument();
    expect((await apiError(api.get('/website/proof'))).status).toBe(403);
  });
});
