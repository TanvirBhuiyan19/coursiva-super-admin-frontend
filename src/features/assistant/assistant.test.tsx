import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { connectionStore } from '@/features/platform/mock';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { Resource } from '@/lib/api/types';
import { audit, staff } from '@/mocks/collections';
import { renderApp, signInAs } from '@/test/utils';
import { articles, assistantSettings, conversations, messages, type MessageRow } from './mock';
import type { AssistantOverview } from './types';

const audited = (action: string) => audit.all().some((a) => a.action === action && a.category === 'Assistant');

async function apiError(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
  }
  throw new Error('expected an API error');
}

const readOnly = () => {
  staff.update('st_dana', { status: 'Active' });
  return signInAs('Read-only');
};

/** A conversation newer than the seeded history, so it heads the gap list. */
function seedGap() {
  const at = (s: number) => new Date(Date.now() - 60_000 + s * 1000).toISOString();
  conversations.insert({
    id: 'acv_test',
    tenantId: 'tn_bloom',
    userId: 'usr_bloom_1',
    memberName: 'Elif Kaya',
    title: 'Can I pay out to PayPal?',
    screen: 'payments',
    status: 'open',
    ticketId: null,
    ticketNumber: null,
    createdAt: at(0),
    lastMessageAt: at(4),
  });
  const base: Omit<MessageRow, 'id' | 'role' | 'text' | 'createdAt'> = {
    conversationId: 'acv_test',
    screen: 'payments',
    sources: [],
    links: [],
    tools: [],
    model: null,
    feedback: null,
    feedbackReason: null,
    feedbackNote: null,
    answered: true,
    costMicros: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
  };
  messages.insert({ ...base, id: 'amg_tq', role: 'user', text: 'Can I pay out to PayPal?', createdAt: at(0) });
  messages.insert({
    ...base,
    id: 'amg_ta',
    role: 'assistant',
    text: 'The Coursiva guide doesn’t cover **PayPal payouts**. Contact support.',
    tools: [{ name: 'search_guide', ok: true }],
    model: 'claude-haiku-5-5',
    answered: false,
    feedback: 'down',
    feedbackReason: 'incomplete',
    feedbackNote: 'I need PayPal.',
    costMicros: 420,
    createdAt: at(4),
  });
}

describe('assistant overview', () => {
  it('shows the KPIs, the daily chart, top articles and screens, and keeps the range in the URL', async () => {
    signInAs('Owner');
    const { user, router } = renderApp('/support/assistant');
    expect(await screen.findByRole('link', { name: 'AI assistant', current: 'page' })).toBeInTheDocument();
    expect(await screen.findByText('Deflection rate')).toBeInTheDocument();
    const { data } = await api.get<Resource<AssistantOverview>>('/assistant/overview');
    expect(data.daily).toHaveLength(30);
    expect(data.totals.questions).toBeGreaterThan(0);
    expect((await screen.findAllByText(data.totals.questions.toLocaleString('en-US'))).length).toBeGreaterThan(0);
    expect(screen.getByRole('table', { name: /Questions, unanswered questions and model cost per day/ })).toBeInTheDocument();
    const top = screen.getByRole('region', { name: 'Most cited articles' });
    expect(within(top).getAllByText(data.topArticles[0]!.title).length).toBeGreaterThan(0);
    expect(screen.getByRole('region', { name: 'Asked from' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: /Monthly budget used/ })).toBeInTheDocument();
    // Without an Anthropic connection the overview says what schools see instead.
    expect(screen.getByText(/Anthropic isn’t connected/)).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Last 7 days' }));
    await waitFor(() => expect(router.state.location.search).toMatch(/from=\d{4}-\d{2}-\d{2}/));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Last 7 days' })).toHaveAttribute('aria-checked', 'true'));
    await waitFor(() => expect(within(screen.getByRole('table', { name: /per day/ })).getAllByRole('row')).toHaveLength(8));
  });

  it('rejects an inverted range at the API', async () => {
    signInAs('Owner');
    const err = await apiError(api.get('/assistant/overview', { query: { from: '2026-11-20', to: '2026-11-01' } }));
    expect(err.status).toBe(422);
    expect(err.fieldErrors.from).toBeDefined();
  });
});

describe('assistant settings', () => {
  it('saves the settings, audits them and shows the connection state', async () => {
    connectionStore.patch({
      credentials: [
        ...connectionStore.get().credentials,
        { connection: 'anthropic', values: { api_key: 'sk-ant-xxxxxxxxxxxxxxxxxxxxxxxx' }, verifiedAt: new Date().toISOString() },
      ],
    });
    signInAs('Owner');
    const { user } = renderApp('/support/assistant/settings');
    const form = await screen.findByRole('form', { name: 'Assistant settings' });
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage the Anthropic connection' })).toHaveAttribute(
      'href',
      '/platform/connections?section=ai#conn-anthropic',
    );
    const save = within(form).getByRole('button', { name: 'Save settings' });
    expect(save).toBeDisabled();

    await user.click(within(form).getByRole('radio', { name: /Balanced/ }));
    const budget = within(form).getByLabelText('Monthly budget (USD)');
    await user.clear(budget);
    await user.type(budget, '80');
    const retention = within(form).getByLabelText('Keep conversations for (days)');
    await user.clear(retention);
    await user.type(retention, '30');
    await user.click(save);
    expect(await screen.findByText(/Assistant settings saved/)).toBeInTheDocument();
    expect(assistantSettings.get()).toMatchObject({
      modelTier: 'balanced',
      monthlyBudgetUsd: 80,
      retentionDays: 30,
      memberHourlyLimit: 20,
    });
    expect(audited('Updated AI assistant settings: model tier fastest → balanced, monthly budget $50 → $80, retention 90 → 30 days')).toBe(
      true,
    );
    await waitFor(() => expect(save).toBeDisabled());
  });

  it('validates the fields in the form and at the API', async () => {
    signInAs('Owner');
    const { user } = renderApp('/support/assistant/settings');
    const form = await screen.findByRole('form', { name: 'Assistant settings' });
    expect(screen.getByText('Not connected')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Connect Anthropic' })).toHaveAttribute(
      'href',
      '/platform/connections?section=ai#conn-anthropic',
    );
    const limit = within(form).getByLabelText('Questions per member per hour');
    await user.clear(limit);
    await user.type(limit, '0');
    const retention = within(form).getByLabelText('Keep conversations for (days)');
    await user.clear(retention);
    await user.type(retention, '400');
    await user.click(within(form).getByRole('button', { name: 'Save settings' }));
    expect(await within(form).findByText('Enter a whole number between 1 and 1,000.')).toBeInTheDocument();
    expect(within(form).getByText('Enter a whole number of days between 7 and 365.')).toBeInTheDocument();
    expect(assistantSettings.get().memberHourlyLimit).toBe(20);

    const err = await apiError(
      api.put('/assistant/settings', {
        enabled: true,
        modelTier: 'best',
        monthlyBudgetUsd: 100_001,
        memberHourlyLimit: 20,
        workspaceDailyLimit: 150,
        retentionDays: 6,
      }),
    );
    expect(err.status).toBe(422);
    expect(Object.keys(err.fieldErrors).sort()).toEqual(['modelTier', 'monthlyBudgetUsd', 'retentionDays']);
  });

  it('is read-only without support.manage, in the UI and at the API', async () => {
    readOnly();
    renderApp('/support/assistant/settings');
    const form = await screen.findByRole('form', { name: 'Assistant settings' });
    expect(within(form).getByLabelText('Monthly budget (USD)')).toBeDisabled();
    expect(within(form).queryByRole('button', { name: 'Save settings' })).not.toBeInTheDocument();
    expect(screen.getByText(/read-only access/)).toBeInTheDocument();
    const err = await apiError(api.put('/assistant/settings', { ...assistantSettings.get() }));
    expect(err.status).toBe(403);
  });
});

describe('assistant content gaps', () => {
  it('filters by kind in the URL and opens an audited transcript drawer', async () => {
    seedGap();
    signInAs('Owner');
    const { user, router } = renderApp('/support/assistant/gaps');
    const table = await screen.findByRole('table', { name: 'Content gaps' });
    const first = within(table).getAllByRole('row')[1]!;
    expect(first).toHaveTextContent('Can I pay out to PayPal?');
    expect(first).toHaveTextContent('Incomplete: “I need PayPal.”');
    expect(first).toHaveTextContent('Bloom Floristry Courses');

    await user.click(screen.getByRole('radio', { name: 'Rated 👎' }));
    await waitFor(() => expect(router.state.location.search).toContain('kind=down'));
    // `no_answer` wins over 👎, so the unanswered PayPal question leaves the 👎 list.
    await waitFor(() => expect(screen.queryByText('Can I pay out to PayPal?')).not.toBeInTheDocument());
    await user.click(screen.getByRole('radio', { name: 'No answer' }));
    await waitFor(() => expect(router.state.location.search).toContain('kind=no_answer'));

    expect(audited('Viewed assistant conversation acv_test (Bloom Floristry Courses)')).toBe(false);
    await user.click(await screen.findByRole('button', { name: 'Open the transcript of “Can I pay out to PayPal?”' }));
    const drawer = await screen.findByRole('dialog', { name: 'Assistant conversation' });
    expect(router.state.location.search).toContain('conversation=acv_test');
    expect(await within(drawer).findByRole('heading', { name: 'Can I pay out to PayPal?' })).toBeInTheDocument();
    const thread = within(drawer).getByRole('list', { name: 'Messages' });
    expect(within(thread).getAllByRole('listitem')).toHaveLength(2);
    expect(within(thread).getByText('PayPal payouts')).toBeInTheDocument();
    expect(within(drawer).getByText('Rated 👎')).toBeInTheDocument();
    expect(audited('Viewed assistant conversation acv_test (Bloom Floristry Courses)')).toBe(true);

    await user.click(within(drawer).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(router.state.location.search).not.toContain('conversation='));
  });
});

describe('assistant articles', () => {
  it('lists, filters by status and searches with both in the URL', async () => {
    signInAs('Owner');
    const { user, router } = renderApp('/support/assistant/articles');
    const table = await screen.findByRole('table', { name: 'Guide articles' });
    expect(within(table).getByRole('link', { name: 'Refund an order (full or partial)' })).toHaveAttribute(
      'href',
      '/support/assistant/articles/aar_refundanorder',
    );
    expect(within(table).getAllByRole('row')).toHaveLength(8);

    await user.click(screen.getByRole('radio', { name: 'Draft' }));
    await waitFor(() => expect(router.state.location.search).toContain('status=draft'));
    await waitFor(() => expect(within(screen.getByRole('table', { name: 'Guide articles' })).getAllByRole('row')).toHaveLength(2));

    await user.click(screen.getByRole('radio', { name: 'Live & drafts' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search articles' }), 'chargeback');
    await waitFor(() => expect(router.state.location.search).toContain('q=chargeback'));
    await waitFor(() => expect(within(screen.getByRole('table', { name: 'Guide articles' })).getAllByRole('row')).toHaveLength(2));
  });

  it('creates an article, validating it first, and audits it', async () => {
    signInAs('Owner');
    const { user, router } = renderApp('/support/assistant/articles');
    await user.click(await screen.findByRole('link', { name: 'New article' }));
    const form = await screen.findByRole('form', { name: 'Guide article' });
    await user.type(within(form).getByLabelText('Slug'), 'Issue A Certificate');
    await user.click(within(form).getByRole('button', { name: 'Create article' }));
    expect(await within(form).findByText('Use lowercase letters, numbers and single hyphens, up to 80 characters.')).toBeInTheDocument();
    expect(within(form).getByText('Pick at least one dashboard screen.')).toBeInTheDocument();
    expect(within(form).getByText('Write the article body.')).toBeInTheDocument();

    const slug = within(form).getByLabelText('Slug');
    await user.clear(slug);
    await user.type(slug, 'refund-an-order');
    await user.type(within(form).getByLabelText('Title'), 'Issue a certificate by hand');
    await user.type(within(form).getByLabelText('Summary'), 'Award a certificate without the course being finished.');
    await user.click(within(form).getByRole('checkbox', { name: 'Certificates' }));
    await user.selectOptions(within(form).getByLabelText('Permission needed'), 'courses.manage');
    await user.type(within(form).getByLabelText('Keywords'), 'certificate, award');
    await user.selectOptions(within(form).getByLabelText('Status'), 'published');
    await user.type(within(form).getByLabelText('Body (Markdown)'), 'Open **Certificates** and choose **Issue**.');

    await user.click(within(form).getByRole('radio', { name: 'Preview' }));
    const preview = within(form).getByRole('region', { name: 'Preview of the article body' });
    expect(within(preview).getByText('Certificates').tagName).toBe('STRONG');
    await user.click(within(form).getByRole('radio', { name: 'Write' }));

    // The slug is taken: the server's 422 lands on the field.
    await user.click(within(form).getByRole('button', { name: 'Create article' }));
    expect(await within(form).findByText('Another article already uses this slug.')).toBeInTheDocument();
    await user.clear(slug);
    await user.type(slug, 'issue-a-certificate');
    await user.click(within(form).getByRole('button', { name: 'Create article' }));

    expect(await screen.findByText(/Created “Issue a certificate by hand” — the assistant can cite it now/)).toBeInTheDocument();
    const row = articles.all().find((a) => a.slug === 'issue-a-certificate')!;
    expect(row).toMatchObject({
      status: 'published',
      screens: ['certs'],
      permission: 'courses.manage',
      plan: null,
      keywords: ['certificate', 'award'],
      updatedBy: { name: 'Sam Ortega' },
    });
    await waitFor(() => expect(router.state.location.pathname).toBe(`/support/assistant/articles/${row.id}`));
    expect(audited('Created assistant article “issue-a-certificate” (published)')).toBe(true);
  });

  it('edits an article, guards unsaved changes and archives it', async () => {
    signInAs('Owner');
    const { user, router } = renderApp('/support/assistant/articles/aar_refundanorder');
    const form = await screen.findByRole('form', { name: 'Guide article' });
    expect(within(form).getByLabelText('Slug')).toHaveValue('refund-an-order');
    expect(within(form).getByRole('checkbox', { name: 'Orders & payouts' })).toBeChecked();
    const save = within(form).getByRole('button', { name: 'Save article' });
    expect(save).toBeDisabled();

    const summary = within(form).getByLabelText('Summary');
    await user.clear(summary);
    await user.type(summary, 'Refund all or part of an order.');
    // Leaving with unsaved edits asks first.
    await user.click(screen.getByRole('link', { name: 'Content gaps' }));
    const guard = await screen.findByRole('dialog', { name: 'Unsaved changes' });
    await user.click(within(guard).getByRole('button', { name: 'Keep editing' }));
    expect(router.state.location.pathname).toBe('/support/assistant/articles/aar_refundanorder');

    await user.click(save);
    expect(await screen.findByText(/Saved “Refund an order \(full or partial\)”/)).toBeInTheDocument();
    expect(articles.find('aar_refundanorder')).toMatchObject({
      summary: 'Refund all or part of an order.',
      updatedBy: { name: 'Sam Ortega' },
    });
    expect(audited('Updated assistant article “refund-an-order”')).toBe(true);
    await waitFor(() => expect(save).toBeDisabled());

    await user.click(within(form).getByRole('button', { name: 'Archive' }));
    await user.click(within(form).getByRole('button', { name: 'Confirm archive' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/support/assistant/articles'));
    expect(articles.find('aar_refundanorder')!.status).toBe('archived');
    expect(audited('Archived assistant article “refund-an-order”')).toBe(true);
  });

  it('validates the body length and unknown screens at the API', async () => {
    signInAs('Owner');
    const err = await apiError(
      api.post('/assistant/articles', {
        slug: 'x-y',
        title: 'Long one',
        summary: 'Too long body',
        screens: ['nope'],
        permission: 'orders.delete',
        plan: null,
        extension: null,
        keywords: [],
        status: 'draft',
        body: 'a'.repeat(20_001),
      }),
    );
    expect(err.status).toBe(422);
    expect(Object.keys(err.fieldErrors).sort()).toEqual(['body', 'permission', 'screens']);
  });

  it('hides editing from a read-only role and refuses writes at the API', async () => {
    readOnly();
    const list = renderApp('/support/assistant/articles');
    await screen.findByRole('table', { name: 'Guide articles' });
    expect(screen.queryByRole('link', { name: 'New article' })).not.toBeInTheDocument();
    const err = await apiError(api.delete('/assistant/articles/aar_refundanorder'));
    expect(err.status).toBe(403);
    expect(articles.find('aar_refundanorder')!.status).toBe('published');

    list.unmount();
    renderApp('/support/assistant/articles/aar_refundanorder');
    const form = await screen.findByRole('form', { name: 'Guide article' });
    expect(within(form).getByLabelText('Slug')).toBeDisabled();
    expect(within(form).queryByRole('button', { name: 'Save article' })).not.toBeInTheDocument();
    expect(within(form).queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
  });
});

describe('support areas', () => {
  it('lists Tickets and AI assistant under Support in the sidebar, and the assistant sections as tabs', async () => {
    signInAs('Owner');
    const { user, router } = renderApp('/support');
    // Opening /support expands its sidebar group (the open-ticket badge sits on Tickets).
    await user.click(await screen.findByRole('link', { name: /^AI assistant/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/support/assistant'));
    await screen.findByText('Deflection rate');
    // Sections are links in the section tab bar.
    await user.click(screen.getByRole('link', { name: 'Guide articles' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/support/assistant/articles'));
    await user.click(screen.getByRole('link', { name: /^Tickets/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/support'));
  });
});
