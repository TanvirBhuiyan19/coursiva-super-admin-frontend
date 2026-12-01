import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { audit } from '@/mocks/collections';
import { renderApp, signInAs } from '@/test/utils';
import {
  maintenanceWindows,
  MOCK_REFUSING_HOST,
  monitoringChannels,
  monitoringRuntime,
  monitoringRules,
  monitoringTargets,
  silences,
  uptimeChecks,
} from './mock';

const PATH = '/platform/monitoring?section=settings';
const audited = (prefix: string) => audit.all().some((a) => a.action.startsWith(prefix) && a.category === 'Security');

describe('monitoring settings', () => {
  it('shows the general facts read-only with a link to Connections', async () => {
    signInAs('Owner');
    renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'General' });
    expect(await within(card).findByText('production')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Edit in Connections' })).toHaveAttribute(
      'href',
      '/platform/connections?section=monitoring#conn-monitoring',
    );
    expect(within(card).getByText('/api/ops/monitoring/alerts')).toBeInTheDocument();
    expect(within(card).getByText('No token, so it’s off')).toBeInTheDocument();
    expect(within(card).getByRole('table', { name: 'Data retention' })).toBeInTheDocument();
  });

  it('edits a threshold and an SLO target, validates bounds and audits the change', async () => {
    signInAs('Owner');
    const { user } = renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'SLO targets & alert thresholds' });
    const backlog = await within(card).findByLabelText('Queue backlog above');
    const save = within(card).getByRole('button', { name: 'Save targets' });
    expect(save).toBeDisabled();
    await user.clear(backlog);
    await user.type(backlog, '5');
    await user.click(save);
    expect(await within(card).findByText('Enter a value between 10 and 100000.')).toBeInTheDocument();
    await user.clear(backlog);
    await user.type(backlog, '900');
    await user.selectOptions(within(card).getByLabelText('Latency threshold'), '0.5');
    await user.click(save);
    await waitFor(() => expect(monitoringTargets.get().queue_backlog).toBe(900));
    expect(monitoringTargets.get().slo_latency_threshold).toBe(0.5);
    expect(audit.all().some((a) => a.action === 'Updated monitoring targets: slo_latency_threshold 1 → 0.5, queue_backlog 500 → 900')).toBe(
      true,
    );
  });

  it('adds a webhook channel (secret never shown again), sends a test and shows a failed delivery', async () => {
    signInAs('Owner');
    const { user } = renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Alert channels' });
    await within(card).findAllByText('Ops Slack');
    await user.click(within(card).getByRole('button', { name: 'Add channel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add alert channel' });
    await user.selectOptions(within(dialog).getByLabelText('Type'), 'webhook');
    await user.type(within(dialog).getByLabelText('Name'), 'Status sink');
    await user.type(within(dialog).getByLabelText('Webhook URL'), `https://${MOCK_REFUSING_HOST}/alerts`);
    await user.type(within(dialog).getByLabelText('Signing secret'), 'short');
    await user.click(within(dialog).getByRole('button', { name: 'Save channel' }));
    expect(await within(dialog).findByText(/at least 16 characters/)).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Signing secret'));
    await user.type(within(dialog).getByLabelText('Signing secret'), 'sink-secret-0123456789');
    await user.click(within(dialog).getByRole('button', { name: 'Save channel' }));
    await waitFor(() => expect(monitoringChannels.all().some((c) => c.name === 'Status sink')).toBe(true));
    expect(audited('Added alert channel Status sink (webhook)')).toBe(true);

    await user.click(await within(card).findByRole('button', { name: 'Send a test alert to Status sink' }));
    expect(await within(card).findByText(/Failed .*: the receiver answered HTTP 403/)).toBeInTheDocument();
    // Editing shows the stored secret's last 4 only.
    await user.click(within(card).getByRole('button', { name: 'Edit channel Status sink' }));
    const edit = await screen.findByRole('dialog', { name: 'Edit Status sink' });
    expect(within(edit).getByText('Saved. Leave it as is to keep it, or type a new one to replace it.')).toBeInTheDocument();
    expect(within(edit).getByPlaceholderText('••••••••••••6789')).toHaveValue('');
    expect(within(edit).getByLabelText('Signing secret')).toHaveValue('');
  });

  it('switches a channel on and off in one click and limits it to the alerts chosen, audited', async () => {
    signInAs('Owner');
    const { user } = renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Alert channels' });
    const sw = await within(card).findByRole('switch', { name: 'Alert channel Ops Slack: on or off' });
    const slack = () => monitoringChannels.all().find((c) => c.name === 'Ops Slack')!;
    expect(sw).toHaveAttribute('aria-checked', 'true');
    await user.click(sw);
    await waitFor(() => expect(slack().enabled).toBe(false));
    expect(within(card).getByRole('switch', { name: 'Alert channel Ops Slack: on or off' })).toHaveAttribute('aria-checked', 'false');
    expect(audited('Turned off alert channel Ops Slack')).toBe(true);
    await user.click(within(card).getByRole('switch', { name: 'Alert channel Ops Slack: on or off' }));
    await waitFor(() => expect(slack().enabled).toBe(true));
    expect(audited('Turned on alert channel Ops Slack')).toBe(true);

    // Which alerts it gets: one click, saved at once.
    const group = within(card).getByRole('radiogroup', { name: 'Alerts channel Ops Slack gets' });
    await user.click(within(group).getByRole('radio', { name: 'Critical only' }));
    await waitFor(() => expect(slack().severities).toEqual(['critical']));
    expect(within(group).getByRole('radio', { name: 'Critical only' })).toHaveAttribute('aria-checked', 'true');
    expect(audited('Alert channel Ops Slack now receives critical alerts')).toBe(true);
    await user.click(within(group).getByRole('radio', { name: 'Critical + warning' }));
    await waitFor(() => expect(slack().severities).toEqual(['critical', 'warning']));
  });

  it('shows read-only staff which alerts each channel gets, without the controls', async () => {
    signInAs('Read-only');
    renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Alert channels' });
    await within(card).findAllByText('Ops Slack');
    expect(within(card).queryByRole('switch')).not.toBeInTheDocument();
    expect(within(card).queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(within(card).getAllByText('All').length).toBeGreaterThan(0);
  });

  it('adds a notification rule with quiet hours and a label matcher', async () => {
    signInAs('Owner');
    const { user } = renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Notification rules' });
    await within(card).findAllByText('Everything to Slack');
    await user.click(within(card).getByRole('button', { name: 'Add rule' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add notification rule' });
    await user.type(within(dialog).getByLabelText('Name'), 'Warnings by email');
    await user.click(within(dialog).getByRole('button', { name: 'Critical' }));
    await user.click(within(dialog).getByRole('button', { name: 'On-call email' }));
    await user.click(within(dialog).getByRole('button', { name: 'Add label' }));
    await user.type(within(dialog).getByLabelText('Label value 1'), 'api');
    await user.type(within(dialog).getByLabelText('From'), '22:00');
    await user.type(within(dialog).getByLabelText('Until'), '07:00');
    await user.click(within(dialog).getByRole('button', { name: 'Save rule' }));
    await waitFor(() => expect(monitoringRules.all().some((r) => r.name === 'Warnings by email')).toBe(true));
    const rule = monitoringRules.all().find((r) => r.name === 'Warnings by email')!;
    expect(rule.severities).toEqual(['warning']);
    expect(rule.channelIds).toEqual(['mch_01jq0w3e5d7d2v4k8m9n0p1q2r', 'mch_01jq0w3e5d7d2v4k8m9n0p1q2s']);
    expect(rule.matchers).toEqual([{ name: 'component', value: 'api', isRegex: false }]);
    expect(rule.quietStart).toBe('22:00');
    expect(audited('Added notification rule Warnings by email')).toBe(true);
  });

  it('lists alert history with per-channel deliveries and filters it in the URL', async () => {
    signInAs('Owner');
    const { user, router } = renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Alert history' });
    const list = await within(card).findByRole('list', { name: 'Alert history' });
    expect(within(list).getAllByText('ProbeFailed')).toHaveLength(2);
    expect(within(list).getByText('Ops Slack: Failed')).toBeInTheDocument();
    expect(within(list).getByText('the receiver answered HTTP 404')).toBeInTheDocument();
    await user.click(within(card).getByRole('radio', { name: 'Resolved' }));
    expect(router.state.location.search).toContain('hStatus=resolved');
    await waitFor(() => expect(within(card).getAllByText('ProbeFailed')).toHaveLength(1));
    expect(within(card).getByText('Ops Slack: Sent')).toBeInTheDocument();
  });

  it('manages uptime checks with live status, and schedules and cancels maintenance', async () => {
    signInAs('Owner');
    const { user } = renderApp(PATH);
    const checks = await screen.findByRole('region', { name: 'Uptime checks' });
    expect((await within(checks).findAllByText('www-example'))[0]).toBeInTheDocument();
    expect(within(checks).getByText('Up')).toBeInTheDocument();
    await user.click(within(checks).getByRole('button', { name: 'Add check' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add uptime check' });
    await user.type(within(dialog).getByLabelText('Name'), 'Bad Name');
    await user.clear(within(dialog).getByLabelText('Address'));
    await user.type(within(dialog).getByLabelText('Address'), 'http://169.254.169.254/latest');
    await user.click(within(dialog).getByRole('button', { name: 'Save check' }));
    expect(await within(dialog).findByText(/lower-case letters, digits and hyphens \(it becomes/)).toBeInTheDocument();
    expect(within(dialog).getByText('That address is a cloud metadata or link-local address.')).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), 'closed-port');
    await user.clear(within(dialog).getByLabelText('Address'));
    await user.type(within(dialog).getByLabelText('Address'), 'http://127.0.0.1:1/');
    await user.click(within(dialog).getByRole('button', { name: 'Save check' }));
    await waitFor(() => expect(uptimeChecks.all().some((c) => c.name === 'closed-port')).toBe(true));
    expect(await within(checks).findByText('Down')).toBeInTheDocument();
    expect(audited('Added uptime check closed-port (http://127.0.0.1:1/)')).toBe(true);

    const mw = screen.getByRole('region', { name: 'Maintenance windows' });
    await user.click(within(mw).getByRole('button', { name: 'Schedule maintenance' }));
    const form = await screen.findByRole('dialog', { name: 'Schedule maintenance' });
    await user.selectOptions(within(form).getByLabelText('Covers'), 'checks');
    await user.click(within(form).getByRole('button', { name: 'closed-port' }));
    await user.type(within(form).getByLabelText('What’s happening'), 'Port test');
    await user.click(within(form).getByRole('button', { name: 'Schedule' }));
    await waitFor(() => expect(maintenanceWindows.all().some((w) => w.comment === 'Port test')).toBe(true));
    const w = maintenanceWindows.all().find((x) => x.comment === 'Port test')!;
    expect(w.state).toBe('upcoming');
    expect(silences.find(w.silenceIds[0]!)?.state).toBe('pending');
    const item = (await within(mw).findAllByText('Port test'))[0]!.closest('li')!;
    await user.click(within(item as HTMLElement).getByRole('button', { name: /Cancel window/ }));
    await user.click(within(item as HTMLElement).getByRole('button', { name: 'Confirm cancel' }));
    await waitFor(() => expect(maintenanceWindows.find(w.id)?.state).toBe('cancelled'));
    expect(silences.find(w.silenceIds[0]!)?.state).toBe('expired');
    expect(audited('Cancelled maintenance: Port test')).toBe(true);
  });

  it('lets read-only staff view settings but not change them', async () => {
    signInAs('Read-only');
    renderApp(PATH);
    expect(await screen.findByText(/changing them needs the Manage platform settings permission/)).toBeInTheDocument();
    const channels = await screen.findByRole('region', { name: 'Alert channels' });
    await within(channels).findAllByText('Ops Slack');
    expect(within(channels).queryByRole('button', { name: 'Add channel' })).toBeNull();
    expect(within(channels).queryByRole('button', { name: /Send a test alert/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save targets' })).toBeNull();
    expect(await screen.findByLabelText('Queue backlog above')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Schedule maintenance' })).toBeNull();
  });
});

describe('monitoring master switch', () => {
  it('is the first settings card; turning it off asks for confirmation, is audited and shows the header badge', async () => {
    signInAs('Owner');
    const { user } = renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Monitoring on/off' });
    expect(screen.getAllByRole('region')[0]).toBe(card);
    expect(await within(card).findByText('Monitoring is on')).toBeInTheDocument();
    expect(within(card).getByText('Never changed: on by default.')).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Turn monitoring off' }));
    const dialog = await screen.findByRole('dialog', { name: 'Turn monitoring off?' });
    await user.click(within(dialog).getByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(monitoringRuntime.get().settings.enabled).toBe(false));
    expect(audit.all().some((a) => a.action === 'Updated monitoring settings: enabled true → false' && a.category === 'Security')).toBe(
      true,
    );
    expect(await within(card).findByText('Monitoring is off')).toBeInTheDocument();
    expect(within(card).getByText(/Last changed by/)).toBeInTheDocument();
    expect(screen.getAllByText('Monitoring is off').length).toBeGreaterThan(1); // the header badge too
  });

  it('shows an environment override as forced, without the switch', async () => {
    monitoringRuntime.set({ ...monitoringRuntime.get(), forced: true });
    signInAs('Owner');
    renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Monitoring on/off' });
    expect(await within(card).findByText('Forced off by the server')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: /Turn monitoring/ })).toBeNull();
    expect(screen.getByText('Monitoring forced off')).toBeInTheDocument();
  });

  it('hides the switch from read-only staff', async () => {
    signInAs('Read-only');
    renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Monitoring on/off' });
    await within(card).findByText('Monitoring is on');
    expect(within(card).queryByRole('button', { name: /Turn monitoring/ })).toBeNull();
  });
});
