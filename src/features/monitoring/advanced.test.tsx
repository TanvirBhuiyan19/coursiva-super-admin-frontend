import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { audit } from '@/mocks/collections';
import { renderApp, signInAs } from '@/test/utils';
import {
  alertEvents,
  maintenanceWindows,
  monitoringChannels,
  monitoringRules,
  monitoringRuntime,
  monitoringTargets,
  uptimeChecks,
} from './mock';

const PATH = '/platform/monitoring?section=settings';
const audited = (prefix: string) => audit.all().some((a) => a.action.startsWith(prefix) && a.category === 'Security');

describe('monitoring settings: advanced', () => {
  it('saves only what changed, shows the server’s bounds inline and needs escalation channels', async () => {
    signInAs('Owner');
    const { user } = renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Advanced' });
    const save = await within(card).findByRole('button', { name: 'Save advanced settings' });
    expect(save).toBeDisabled();
    expect(within(card).getByText('Recommended')).toBeInTheDocument(); // 0.1 by default
    const ratio = within(card).getByLabelText('Trace sample ratio');
    await user.clear(ratio);
    await user.type(ratio, '0.5');
    expect(within(card).queryByText('Recommended')).toBeNull();
    await user.clear(ratio);
    await user.type(ratio, '0.05');
    expect(within(card).getByText('Recommended')).toBeInTheDocument();
    expect(within(card).getAllByText('In effect').length).toBe(5);

    const collector = within(card).getByLabelText('Collector interval');
    await user.clear(collector);
    await user.type(collector, '5');
    const escalate = within(card).getByLabelText('Escalate unacknowledged critical alerts after');
    await user.clear(escalate);
    await user.type(escalate, '15');
    await user.click(within(card).getByRole('switch', { name: 'Tracing' }));
    await user.click(save);
    expect(await within(card).findByText('Enter a whole number between 10 and 600.')).toBeInTheDocument();
    expect(within(card).getByText('Choose the channels to escalate to, or set the escalation delay to 0.')).toBeInTheDocument();
    expect(monitoringRuntime.get().settings.tracing).toBe(true);

    await user.clear(collector);
    await user.type(collector, '60');
    await user.click(within(card).getByRole('button', { name: 'Ops Slack' }));
    await user.click(save);
    await waitFor(() => expect(monitoringRuntime.get().settings.collectorSeconds).toBe(60));
    const s = monitoringRuntime.get().settings;
    expect(s).toMatchObject({
      tracing: false,
      sampleRatio: 0.05,
      escalationMinutes: 15,
      escalationChannelIds: ['mch_01jq0w3e5d7d2v4k8m9n0p1q2r'],
    });
    expect(s.logMaxLines).toBe(200); // untouched
    expect(
      audit
        .all()
        .some(
          (a) =>
            a.action ===
            'Updated monitoring settings: collector_seconds 30 → 60, escalation_channel_ids [] → [mch_01jq0w3e5d7d2v4k8m9n0p1q2r], escalation_minutes 0 → 15, sample_ratio 0.1 → 0.05, tracing true → false',
        ),
    ).toBe(true);
    // Tracing is now off, so it no longer applies.
    expect(await within(card).findAllByText('Not in effect')).toHaveLength(2); // tracing and exemplars
  });
});

describe('monitoring settings: Telegram and WhatsApp channels', () => {
  it('adds a Telegram channel after fixing the token and chat id', async () => {
    signInAs('Owner');
    const { user } = renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Alert channels' });
    await within(card).findAllByText('Ops Slack');
    await user.click(within(card).getByRole('button', { name: 'Add channel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add alert channel' });
    await user.selectOptions(within(dialog).getByLabelText('Type'), 'telegram');
    await user.type(within(dialog).getByLabelText('Name'), 'Ops Telegram');
    await user.type(within(dialog).getByLabelText('Bot token'), 'not-a-token');
    await user.type(within(dialog).getByLabelText('Chat id'), 'ops channel');
    await user.click(within(dialog).getByRole('button', { name: 'Save channel' }));
    expect(await within(dialog).findByText(/Paste the bot token from @BotFather/)).toBeInTheDocument();
    expect(within(dialog).getByText('The chat id is a number (e.g. -1001234567890) or @channelname.')).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('Bot token'));
    await user.type(within(dialog).getByLabelText('Bot token'), '123456789:AAEhBP0av28PXgZJKa1aB2cD3eF4gH5iJ6k');
    await user.clear(within(dialog).getByLabelText('Chat id'));
    await user.type(within(dialog).getByLabelText('Chat id'), '-1001234567890');
    await user.type(within(dialog).getByLabelText('Topic id (optional)'), '42');
    await user.clear(within(dialog).getByLabelText('Max per hour'));
    await user.type(within(dialog).getByLabelText('Max per hour'), '12');
    await user.click(within(dialog).getByRole('button', { name: 'Save channel' }));
    await waitFor(() => expect(monitoringChannels.all().some((c) => c.name === 'Ops Telegram')).toBe(true));
    const c = monitoringChannels.all().find((x) => x.name === 'Ops Telegram')!;
    expect(c).toMatchObject({ kind: 'telegram', chatId: '-1001234567890', messageThreadId: 42, maxPerHour: 12 });
    expect(c.secrets.bot_token).toBe('123456789:AAEhBP0av28PXgZJKa1aB2cD3eF4gH5iJ6k');
    expect(audited('Added alert channel Ops Telegram (telegram)')).toBe(true);
    expect(await within(card).findByText('-1001234567890 · topic 42')).toBeInTheDocument();
    expect(within(card).getByText('Max 12 an hour')).toBeInTheDocument();
  });

  it('adds a WhatsApp channel: per-provider fields, E.164 recipients and an ordered parameter mapping', async () => {
    signInAs('Owner');
    const { user } = renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Alert channels' });
    await within(card).findAllByText('Ops Slack');
    await user.click(within(card).getByRole('button', { name: 'Add channel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add alert channel' });
    await user.selectOptions(within(dialog).getByLabelText('Type'), 'whatsapp');
    expect(within(dialog).getByText('The template to submit')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Name'), 'On-call WhatsApp');
    await user.type(within(dialog).getByLabelText('Phone number id'), '12');
    await user.type(within(dialog).getByLabelText('Recipients'), '07700 900123');
    await user.click(within(dialog).getByRole('button', { name: 'Save channel' }));
    expect(await within(dialog).findByText(/The phone number id is the 5–20 digit id/)).toBeInTheDocument();
    expect(within(dialog).getByText('Paste a Cloud API access token (a permanent system user token).')).toBeInTheDocument();
    expect(within(dialog).getByText('Enter a number in international format, e.g. +447700900123.')).toBeInTheDocument();

    await user.selectOptions(within(dialog).getByLabelText('Provider'), 'twilio');
    await user.type(within(dialog).getByLabelText('Account SID'), `AC${'0a'.repeat(16)}`);
    await user.type(within(dialog).getByLabelText('Auth token'), 'f'.repeat(32));
    await user.type(within(dialog).getByLabelText('Sender'), 'whatsapp:+14155238886');
    await user.type(within(dialog).getByLabelText('Content SID'), `HX${'1b'.repeat(16)}`);
    await user.clear(within(dialog).getByLabelText('Recipients'));
    await user.type(within(dialog).getByLabelText('Recipients'), '+447700900123{enter}+14155550100');
    // status, alertname, severity, summary, link → drop link, then put alertname first.
    await user.click(within(dialog).getByRole('button', { name: 'Remove parameter 5' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move parameter 2 up' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save channel' }));
    await waitFor(() => expect(monitoringChannels.all().some((c) => c.name === 'On-call WhatsApp')).toBe(true));
    const c = monitoringChannels.all().find((x) => x.name === 'On-call WhatsApp')!;
    expect(c).toMatchObject({
      kind: 'whatsapp',
      provider: 'twilio',
      from: 'whatsapp:+14155238886',
      recipients: ['+447700900123', '+14155550100'],
      parameters: ['alertname', 'status', 'severity', 'summary'],
    });
    expect(c.secrets).toEqual({ auth_token: 'f'.repeat(32) });
    expect(audited('Added alert channel On-call WhatsApp (whatsapp)')).toBe(true);
  });
});

describe('monitoring settings: acknowledging alerts', () => {
  it('acknowledges a firing alert and shows acknowledgement, escalation and the new delivery statuses', async () => {
    signInAs('Owner');
    const { user } = renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Alert history' });
    const list = await within(card).findByRole('list', { name: 'Alert history' });
    expect(within(list).getByText(/^Acknowledged by Sam Rivera/)).toBeInTheDocument();
    expect(within(list).getByText(/^Escalated /)).toBeInTheDocument();
    expect(within(list).getByText('Ops Slack: Grouped (group wait)')).toBeInTheDocument();
    expect(within(list).getByText('On-call email: Over the hourly limit (digest)')).toBeInTheDocument();
    // Already acknowledged and resolved events have no button.
    expect(within(list).queryByRole('button', { name: 'Acknowledge QueueBacklogHigh' })).toBeNull();
    expect(within(list).getAllByRole('button', { name: 'Acknowledge ProbeFailed' })).toHaveLength(1);

    await user.click(within(list).getByRole('button', { name: 'Acknowledge ProbeFailed' }));
    await waitFor(() => expect(alertEvents.find('ev1')?.ackedAt).toBeTruthy());
    expect(alertEvents.find('ev2')?.ackedAt ?? null).toBeNull();
    expect(audited('Acknowledged alert ProbeFailed (critical)')).toBe(true);
    await waitFor(() => expect(within(list).queryByRole('button', { name: 'Acknowledge ProbeFailed' })).toBeNull());
    expect(within(list).getAllByText(/^Acknowledged by /)).toHaveLength(2);
  });
});

describe('monitoring settings: recurring maintenance', () => {
  it('schedules a weekly window and lists its recurrence and next run', async () => {
    signInAs('Owner');
    const { user } = renderApp(PATH);
    const mw = await screen.findByRole('region', { name: 'Maintenance windows' });
    expect(await within(mw).findByText(/Every Sun at 03:00 for 60 min \(Europe\/London\)/)).toBeInTheDocument();
    await user.click(within(mw).getByRole('button', { name: 'Schedule maintenance' }));
    const form = await screen.findByRole('dialog', { name: 'Schedule maintenance' });
    await user.click(within(form).getByRole('switch', { name: 'Repeats weekly' }));
    expect(within(form).queryByLabelText('Starts')).toBeNull();
    await user.type(within(form).getByLabelText('What’s happening'), 'Nightly reindex');
    await user.click(within(form).getByRole('button', { name: 'Schedule' }));
    expect(await within(form).findByText('Choose the days it repeats on (1 = Monday … 7 = Sunday).')).toBeInTheDocument();

    await user.click(within(form).getByRole('button', { name: 'Mon' }));
    await user.click(within(form).getByRole('button', { name: 'Wed' }));
    await user.clear(within(form).getByLabelText('Duration (minutes)'));
    await user.type(within(form).getByLabelText('Duration (minutes)'), '90');
    await user.selectOptions(within(form).getByLabelText('Time zone'), 'Europe/London');
    await user.click(within(form).getByRole('button', { name: 'Schedule' }));
    await waitFor(() => expect(maintenanceWindows.all().some((w) => w.comment === 'Nightly reindex')).toBe(true));
    const w = maintenanceWindows.all().find((x) => x.comment === 'Nightly reindex')!;
    expect(w.recurrence).toEqual({ days: [1, 3], start: '02:00', durationMinutes: 90, timezone: 'Europe/London' });
    expect(audited('Scheduled recurring maintenance Mon, Wed 02:00 for 90 min (Europe/London) (all): Nightly reindex')).toBe(true);
    const item = (await within(mw).findAllByText('Nightly reindex'))[0]!.closest('li')!;
    expect(within(item).getByText(/Every Mon, Wed at 02:00 for 90 min \(Europe\/London\) · Next: /)).toBeInTheDocument();
    expect(within(item).getByText('Weekly')).toBeInTheDocument();
  });
});

describe('monitoring settings: export and import', () => {
  const file = (body: unknown, name = 'monitoring.json') => new File([JSON.stringify(body)], name, { type: 'application/json' });

  it('lists validation errors, previews a dry run, then applies it', async () => {
    signInAs('Owner');
    const { user } = renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Export & import' });
    expect(within(card).getByRole('button', { name: 'Export settings' })).toBeInTheDocument();
    const input = within(card).getByLabelText('Settings file to import');

    await user.upload(input, file({ data: { version: 2 } }));
    expect(await within(card).findByText('This isn’t a Coursiva monitoring settings export (version 1).')).toBeInTheDocument();
    expect(within(card).getByText('The file can’t be imported:')).toBeInTheDocument();

    await user.upload(
      input,
      file({
        data: {
          version: 1,
          targets: { queue_backlog: 800 },
          runtime: { sample_ratio: 0.05, escalation_minutes: 15, escalation_channels: ['Ops Slack'] },
          channels: [
            {
              name: 'Ops Telegram',
              kind: 'telegram',
              enabled: true,
              config: { chat_id: '-1001234567890' },
              secrets: { bot_token: 're-enter' },
            },
          ],
          rules: [{ name: 'Critical to Telegram', severities: ['critical'], channels: ['Ops Telegram'] }],
          uptime_checks: [{ name: 'docs-site', url: 'https://docs.example.com/', module: 'http_2xx' }],
          maintenance: [
            { scope: 'all', comment: 'Weekly patching', recurrence: { days: [2], start: '04:00', duration_minutes: 30, timezone: 'UTC' } },
          ],
        },
      }),
    );
    const preview = await within(card).findByRole('region', { name: 'What importing monitoring.json changes' });
    expect(within(preview).getByText('queue_backlog: 500 → 800')).toBeInTheDocument();
    expect(within(preview).getByText('sample_ratio: 0.1 → 0.05')).toBeInTheDocument();
    expect(within(preview).getByText('Ops Telegram (telegram)')).toBeInTheDocument();
    expect(within(preview).getByText('Critical to Telegram')).toBeInTheDocument();
    expect(within(preview).getByText('docs-site')).toBeInTheDocument();
    expect(within(preview).getByText('Weekly patching (Tue 04:00 for 30 min (UTC))')).toBeInTheDocument();
    expect(
      within(preview).getByText('Channel Ops Telegram (telegram) needs its secrets re-entered; it is imported disabled.'),
    ).toBeInTheDocument();
    // A dry run writes nothing.
    expect(monitoringChannels.all().some((c) => c.name === 'Ops Telegram')).toBe(false);
    expect(monitoringTargets.get().queue_backlog).toBe(500);

    await user.click(within(card).getByRole('button', { name: 'Apply import' }));
    await waitFor(() => expect(monitoringChannels.all().some((c) => c.name === 'Ops Telegram')).toBe(true));
    const ch = monitoringChannels.all().find((c) => c.name === 'Ops Telegram')!;
    expect(ch.enabled).toBe(false);
    expect(monitoringRules.all().find((r) => r.name === 'Critical to Telegram')?.channelIds).toEqual([ch.id]);
    expect(uptimeChecks.all().some((c) => c.name === 'docs-site')).toBe(true);
    expect(maintenanceWindows.all().find((w) => w.comment === 'Weekly patching')?.recurrence?.days).toEqual([2]);
    expect(monitoringTargets.get().queue_backlog).toBe(800);
    expect(monitoringRuntime.get().settings).toMatchObject({ sampleRatio: 0.05, escalationMinutes: 15 });
    expect(audited('Imported monitoring settings: channels +1 ~0, rules +1 ~0, uptime checks +1 ~0, recurring maintenance +1')).toBe(true);
    await waitFor(() => expect(within(card).queryByRole('region', { name: /What importing/ })).toBeNull());
  });
});

describe('monitoring settings: health', () => {
  it('shows the stack, tokens, deliveries, the switch and each process', async () => {
    signInAs('Owner');
    renderApp(PATH);
    const card = await screen.findByRole('region', { name: 'Monitoring health' });
    const table = await within(card).findByRole('table', { name: 'Stack components' });
    expect(within(table).getByText('Prometheus')).toBeInTheDocument();
    expect(within(table).getByText('Grafana')).toBeInTheDocument();
    expect(within(table).getByText('Linked from the console; not pinged.')).toBeInTheDocument();
    expect(within(card).getByText('Set')).toBeInTheDocument();
    expect(within(card).getByText('Not set')).toBeInTheDocument();
    expect(within(card).getByText('1 uptime target served now')).toBeInTheDocument();
    expect(within(card).getByText(/^Last alert received /)).toBeInTheDocument();
    expect(within(card).getByText(/Master switch/)).toHaveTextContent('On, settings version 1');
    const procs = within(card).getByRole('table', { name: 'App processes' });
    expect(within(procs).getByText('api-dev-1')).toBeInTheDocument();
    expect(within(procs).getAllByText('Current')).toHaveLength(2);
    expect(within(within(card).getByRole('list', { name: 'Last delivery per channel' })).getByText(/HTTP 410/)).toBeInTheDocument();
  });
});

describe('monitoring off', () => {
  const off = () =>
    monitoringRuntime.set({ ...monitoringRuntime.get(), settings: { ...monitoringRuntime.get().settings, enabled: false } });

  it('shows a callout on the other sections, linking managers to Settings', async () => {
    off();
    signInAs('Owner');
    renderApp('/platform/monitoring');
    expect(await screen.findByText(/these figures may be stale or empty/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Turn it on in Settings' })).toHaveAttribute(
      'href',
      '/platform/monitoring?section=settings#mon-settings-switch',
    );
  });

  it('has no link for read-only staff and no callout on Settings itself', async () => {
    off();
    signInAs('Read-only');
    const { unmount } = renderApp('/platform/monitoring?section=alerts');
    expect(await screen.findByText(/these figures may be stale or empty/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Turn it on in Settings' })).toBeNull();
    unmount();
    renderApp(PATH);
    await screen.findByRole('region', { name: 'Monitoring on/off' });
    expect(screen.queryByText(/these figures may be stale or empty/)).toBeNull();
  });
});

describe('monitoring settings: read-only staff', () => {
  it('see the new cards without any write control', async () => {
    signInAs('Read-only');
    renderApp(PATH);
    const adv = await screen.findByRole('region', { name: 'Advanced' });
    expect(await within(adv).findByRole('switch', { name: 'Tracing' })).toBeDisabled();
    expect(within(adv).getByLabelText('Trace sample ratio')).toBeDisabled();
    expect(within(adv).queryByRole('button', { name: 'Save advanced settings' })).toBeNull();
    const history = screen.getByRole('region', { name: 'Alert history' });
    await within(history).findAllByText('ProbeFailed');
    expect(within(history).queryByRole('button', { name: /^Acknowledge/ })).toBeNull();
    const transfer = screen.getByRole('region', { name: 'Export & import' });
    expect(within(transfer).getByText('Exporting and importing needs the Manage platform settings permission.')).toBeInTheDocument();
    expect(within(transfer).queryByRole('button', { name: 'Export settings' })).toBeNull();
    expect(within(transfer).queryByLabelText('Settings file to import')).toBeNull();
    expect(await screen.findByRole('region', { name: 'Monitoring health' })).toBeInTheDocument();
  });
});
