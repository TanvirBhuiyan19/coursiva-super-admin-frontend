import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { audit, session } from '@/mocks/collections';
import { server } from '@/mocks/server';
import { renderApp, signInAs } from '@/test/utils';
import { logQuery } from './api';
import { foldSeries } from './lib';
import { MOCK_TRACE_ID, monitoringStack, silences } from './mock';
import type { MonitoringSeries } from './types';

const PATH = '/platform/monitoring';
const urls: URL[] = [];
const listen = ({ request }: { request: Request }) => {
  urls.push(new URL(request.url));
};
server.events.on('request:start', listen);
afterEach(() => {
  urls.length = 0;
});
const asked = (path: string) => urls.filter((u) => u.pathname.endsWith(path));

describe('monitoring', () => {
  it('shows SLOs, golden signals, instances, readiness and the alert summary', async () => {
    signInAs('Owner');
    renderApp(PATH);
    const slos = await screen.findByRole('region', { name: 'Service level objectives (30 days)' });
    expect(await within(slos).findByText('Availability')).toBeInTheDocument();
    expect(within(slos).getByText('99.962%')).toBeInTheDocument();
    expect(within(slos).getByText('At risk')).toBeInTheDocument();
    expect(await screen.findByText('coursiva-worker: 1 of 2 up')).toBeInTheDocument();
    const readiness = screen.getByRole('region', { name: 'Readiness checks' });
    expect(within(readiness).getByText('Failing')).toBeInTheDocument();
    expect(await screen.findByText('1 critical')).toBeInTheDocument();
    // Charts: an accessible summary, a legend and the sr-only table per series.
    const traffic = screen.getByRole('region', { name: 'Requests / s by surface' });
    expect(within(traffic).getByRole('img').getAttribute('aria-label')).toMatch(/^Requests \/ s by surface: 5 series\. Latest: learner/);
    expect(within(traffic).getByRole('table', { hidden: true })).toBeInTheDocument();
    // The panels came from the catalogue by id with the range; no query language is ever sent.
    const panelReq = asked('/monitoring/panels');
    expect(panelReq.length).toBeGreaterThan(0);
    for (const u of panelReq) {
      expect(u.searchParams.get('range')).toBe('1h');
      expect(u.searchParams.get('panels')).toMatch(/^[a-z0-9_.,]+$/);
      expect([...u.searchParams.keys()].some((k) => k === 'query' || k === 'expr')).toBe(false);
    }
  });

  it('switches the range for every panel and keeps it in the URL', async () => {
    signInAs('Owner');
    const { user, router } = renderApp(PATH);
    await screen.findByRole('region', { name: 'Requests / s by surface' });
    urls.length = 0;
    await user.click(screen.getByRole('radio', { name: '24h' }));
    expect(router.state.location.search).toContain('range=24h');
    await waitFor(() => expect(asked('/monitoring/panels').every((u) => u.searchParams.get('range') === '24h')).toBe(true));
    expect(asked('/monitoring/panels').length).toBeGreaterThan(0);
  });

  it('shows loading, then "not connected" with a link to Connections', async () => {
    monitoringStack.patch({ prometheus: 'unavailable' });
    signInAs('Owner');
    renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Requests / s by surface' });
    const link = await within(card).findByRole('link', { name: 'Platform → Connections' });
    expect(link).toHaveAttribute('href', '/platform/connections?section=monitoring#conn-monitoring');
    expect(within(card).getByText('Prometheus isn’t connected — set it up in Platform → Connections')).toBeInTheDocument();
    expect(screen.getByText('Prometheus not connected')).toBeInTheDocument();
  });

  it('shows "No data in this range" for empty panels and the source’s message on errors', async () => {
    monitoringStack.patch({ prometheus: 'empty' });
    signInAs('Owner');
    const first = renderApp(PATH);
    const card = await screen.findByRole('region', { name: '5xx ratio by surface' });
    expect(await within(card).findByText('No data in this range')).toBeInTheDocument();
    first.unmount();

    monitoringStack.patch({ prometheus: 'error' });
    renderApp(`${PATH}?section=api`);
    const api = await screen.findByRole('region', { name: 'Requests / s by surface' });
    expect(await within(api).findByText("Prometheus didn't answer. Try again in a moment.")).toBeInTheDocument();
  });

  it('shows a request error with a retry', async () => {
    server.use(http.get('*/monitoring/slos', () => HttpResponse.json({ message: 'Server Error' }, { status: 500 })));
    signInAs('Owner');
    renderApp(PATH);
    const slos = await screen.findByRole('region', { name: 'Service level objectives (30 days)' });
    expect(await within(slos).findByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('sorts routes and opens a route’s drill-down with its route and method', async () => {
    signInAs('Owner');
    const { user, router } = renderApp(`${PATH}?section=api`);
    const table = await screen.findByRole('table', { name: 'Routes' });
    await within(table).findByRole('button', { name: 'Show GET /api/v1/learner/courses' });
    await user.click(within(table).getByRole('button', { name: 'Sort by p95' }));
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('/api/v1/tenant/courses/:id/publish');
    await user.click(within(table).getByRole('button', { name: 'Show POST /api/v1/tenant/courses/:id/publish' }));
    expect(router.state.location.search).toContain('method=POST');
    await screen.findByRole('region', { name: 'POST /api/v1/tenant/courses/:id/publish' });
    await waitFor(() => {
      const drill = asked('/monitoring/panels').find((u) => u.searchParams.get('panels')?.includes('api.route_traffic'));
      expect(drill?.searchParams.get('route')).toBe('/api/v1/tenant/courses/:id/publish');
      expect(drill?.searchParams.get('method')).toBe('POST');
    });
  });

  it('lets a manager silence an alert (after a password check) and expire a silence, both audited', async () => {
    signInAs('Owner');
    const { user } = renderApp(`${PATH}?section=alerts`);
    const alerts = await screen.findByRole('region', { name: 'Alerts' });
    await within(alerts).findByText('ProbeFailed');
    expect(within(alerts).getAllByRole('link', { name: 'Runbook' })[0]).toHaveAttribute('href', expect.stringContaining('ProbeFailed.md'));
    await user.click(within(alerts).getByRole('button', { name: 'Silence ProbeFailed' }));
    const dialog = await screen.findByRole('dialog', { name: 'Silence alerts' });
    // Matchers come from the alert's identifying labels.
    expect(within(dialog).getByLabelText('Value of matcher 1')).toHaveValue('ProbeFailed');
    await user.click(within(dialog).getByRole('button', { name: 'Create silence' }));
    expect(await within(dialog).findByText('Say why in 3–500 characters (it shows in Alertmanager).')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Comment/), 'Console redeploy');
    await user.click(within(dialog).getByRole('button', { name: 'Create silence' }));
    await waitFor(() => expect(silences.all().some((s) => s.comment === 'Console redeploy')).toBe(true));
    const created = silences.all().find((s) => s.comment === 'Console redeploy')!;
    expect(created.matchers.find((m) => m.name === 'alertname')?.value).toBe('ProbeFailed');
    expect(
      audit.all().some((a) => a.action.startsWith('Silenced alerts matching alertname="ProbeFailed"') && a.category === 'Security'),
    ).toBe(true);

    const list = screen.getByRole('list', { name: 'Silences' });
    const row = within(list)
      .getAllByText(/alertname="HostDiskSpaceLow"/)[0]!
      .closest('li')!;
    await user.click(within(row as HTMLElement).getByRole('button', { name: /Expire/ }));
    await user.click(within(row as HTMLElement).getByRole('button', { name: 'Expire now' }));
    await waitFor(() => expect(silences.find('6c1f6e6e-0a0b-4c4c-9d9d-0123456789ab')?.state).toBe('expired'));
    expect(audit.all().some((a) => a.action === 'Expired alert silence 6c1f6e6e-0a0b-4c4c-9d9d-0123456789ab')).toBe(true);
  });

  it('asks for the password again when the confirmation is old', async () => {
    signInAs('Owner');
    session.patch({ passwordConfirmedAt: new Date(Date.now() - 3600_000).toISOString() });
    const { user } = renderApp(`${PATH}?section=alerts`);
    const card = await screen.findByRole('region', { name: 'Silences' });
    await user.click(within(card).getByRole('button', { name: 'New silence' }));
    const dialog = await screen.findByRole('dialog', { name: 'Silence alerts' });
    await user.type(within(dialog).getByLabelText('Value of matcher 1'), 'ProbeFailed');
    await user.type(within(dialog).getByLabelText(/Comment/), 'Testing step-up');
    await user.click(within(dialog).getByRole('button', { name: 'Create silence' }));
    expect(await screen.findByRole('dialog', { name: /confirm/i })).toBeInTheDocument();
    expect(silences.all().some((s) => s.comment === 'Testing step-up')).toBe(false);
  });

  it('hides silencing from a read-only member and the API refuses it', async () => {
    signInAs('Read-only');
    renderApp(`${PATH}?section=alerts`);
    const alerts = await screen.findByRole('region', { name: 'Alerts' });
    await within(alerts).findByText('ProbeFailed');
    expect(within(alerts).queryByRole('button', { name: /^Silence / })).not.toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Silences' });
    expect(within(card).queryByRole('button', { name: 'New silence' })).not.toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: /Expire/ })).not.toBeInTheDocument();
    expect(within(card).getByText('Silencing needs the Manage platform permission.')).toBeInTheDocument();
    const res = await fetch('http://localhost/api/v1/platform/monitoring/silences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ matchers: [{ name: 'alertname', value: 'X' }], duration_minutes: 60, comment: 'nope' }),
    });
    expect(res.status).toBe(403);
  });

  it('builds the log search from the filters, expands a line and links its trace', async () => {
    signInAs('Owner');
    const { user, router } = renderApp(`${PATH}?section=logs`);
    const card = await screen.findByRole('region', { name: 'Logs' });
    await within(card).findAllByRole('button', { name: /Show fields of the line/ });
    await user.selectOptions(within(card).getByLabelText('Level'), 'error');
    await user.type(within(card).getByLabelText('Search text'), 'stripe "sig"');
    await user.type(within(card).getByLabelText('Tenant id'), ' tn_amplify ');
    await user.click(within(card).getByRole('button', { name: 'Search' }));
    await waitFor(() => {
      const u = asked('/monitoring/logs').at(-1)!;
      expect(u.searchParams.get('level')).toBe('error');
      expect(u.searchParams.get('q')).toBe('stripe "sig"');
      expect(u.searchParams.get('tenant_id')).toBe('tn_amplify');
      expect(u.searchParams.get('range')).toBe('1h');
      expect(u.searchParams.has('service')).toBe(false);
    });
    expect(router.state.location.search).toContain('level=error');

    await user.click(within(screen.getByRole('region', { name: 'Logs' })).getByRole('button', { name: 'Clear' }));
    const lines = await within(screen.getByRole('region', { name: 'Logs' })).findAllByRole('button', { name: /Show fields of the line/ });
    await user.click(lines[0]!);
    const traceLink = await screen.findByRole('link', { name: 'Open trace' });
    expect(traceLink).toHaveAttribute('href', `/platform/monitoring?section=traces&trace=${MOCK_TRACE_ID}`);
    expect(screen.getByText('request_id')).toBeInTheDocument();
  });

  it('pages older log lines with the cursor', async () => {
    signInAs('Owner');
    const { user } = renderApp(`${PATH}?section=logs`);
    const card = await screen.findByRole('region', { name: 'Logs' });
    const first = await within(card).findAllByRole('button', { name: /Show fields of the line/ });
    expect(first).toHaveLength(100);
    await user.click(within(card).getByRole('button', { name: 'Load older' }));
    await waitFor(() => expect(within(card).getAllByRole('button', { name: /Show fields of the line/ })).toHaveLength(200));
    expect(asked('/monitoring/logs').at(-1)?.searchParams.get('before')).toMatch(/^\d+$/);
  });

  it('turns the filters into query parameters (trimmed, lower-cased trace id, empty ones left out)', () => {
    expect(
      logQuery(
        { service: 'coursiva-worker', level: '', q: '  boom ', requestId: '', tenantId: '', traceId: ' ABCDEF0123456789 ', range: '6h' },
        '123',
      ),
    ).toEqual({
      service: 'coursiva-worker',
      level: undefined,
      q: 'boom',
      requestId: undefined,
      tenantId: undefined,
      traceId: 'abcdef0123456789',
      range: '6h',
      before: '123',
    });
  });

  it('renders a trace as a waterfall and links to its logs', async () => {
    signInAs('Owner');
    const { user } = renderApp(`${PATH}?section=traces&trace=${MOCK_TRACE_ID}`);
    const wf = await screen.findByRole('region', { name: `Trace ${MOCK_TRACE_ID}` });
    const spans = await within(wf).findAllByRole('button', { name: /starts at/ });
    expect(spans).toHaveLength(4);
    expect(spans[0]).toHaveAccessibleName(/^POST \/api\/v1\/tenant\/courses\/:id\/publish: starts at 0 ms, takes 413 ms$/);
    expect(within(wf).getByText('2 errors')).toBeInTheDocument();
    await user.click(spans[3]!);
    expect(within(wf).getByText('Status: HTTP 503')).toBeInTheDocument();
    expect(within(wf).getByText('server.address')).toBeInTheDocument();
    expect(within(wf).getByRole('link', { name: 'Logs for this trace' })).toHaveAttribute(
      'href',
      `/platform/monitoring?section=logs&traceId=${MOCK_TRACE_ID}`,
    );
    // Slow and error lists open traces too.
    const slow = screen.getByRole('region', { name: 'Recent slow traces' });
    expect(await within(slow).findByRole('button', { name: 'Open trace fedcba9876543210fedcba9876543210' })).toBeInTheDocument();
  });

  it('refuses an invalid trace id before asking the server', async () => {
    signInAs('Owner');
    const { user } = renderApp(`${PATH}?section=traces`);
    const lookup = await screen.findByRole('region', { name: 'Look up a trace' });
    await user.type(within(lookup).getByLabelText('Trace id'), 'not-a-trace');
    await user.click(within(lookup).getByRole('button', { name: 'Open' }));
    expect(await within(lookup).findByText('A trace id is 32 (or 16) hexadecimal characters.')).toBeInTheDocument();
    expect(asked('/monitoring/traces/not-a-trace')).toHaveLength(0);
  });

  it('shows uptime probes with TLS days and the infrastructure exporters', async () => {
    signInAs('Owner');
    renderApp(`${PATH}?section=uptime`);
    const probes = await screen.findByRole('table', { name: 'Probes' });
    expect(await within(probes).findByText('9 days left')).toBeInTheDocument();
    expect(within(probes).getAllByText('Down')).toHaveLength(1);
  });

  it('folds series past seven into "Other" so colours never cycle', () => {
    const mk = (i: number): MonitoringSeries => ({ ref: 'r', name: `s${i}`, unit: 'reqps', labels: [], values: [i, i] });
    const out = foldSeries(
      Array.from({ length: 10 }, (_, i) => mk(i + 1)),
      'reqps',
      'Other',
    );
    expect(out).toHaveLength(8);
    expect(out.at(-1)).toEqual({ name: 'Other', values: [6, 6], color: '--tx4' });
    expect(new Set(out.slice(0, 7).map((s) => s.color)).size).toBe(7);
  });
});
