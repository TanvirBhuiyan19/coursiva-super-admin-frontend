import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { Paginated, Resource } from '@/lib/api/types';
import type {
  LogFilter,
  MonitoringAlertEvent,
  MonitoringChannel,
  MonitoringChannelInput,
  MonitoringChannelPatch,
  MonitoringChannelTest,
  MonitoringMaintenance,
  MonitoringMaintenanceInput,
  MonitoringHealth,
  MonitoringImportResult,
  MonitoringNotificationRule,
  MonitoringNotificationRuleInput,
  MonitoringRuntime,
  MonitoringRuntimeInput,
  MonitoringSettingsGeneral,
  MonitoringTarget,
  MonitoringTargetsInput,
  MonitoringUptimeCheck,
  MonitoringUptimeCheckInput,
  MonitoringUptimeChecks,
  MonitoringAlerts,
  MonitoringLogs,
  MonitoringPanels,
  MonitoringRoutes,
  MonitoringRules,
  MonitoringSilences,
  MonitoringSlos,
  MonitoringSources,
  MonitoringTrace,
  MonitoringTraces,
  RangeKey,
  Silence,
  SilenceInput,
} from './types';

export const monitoringKeys = {
  all: ['monitoring'] as const,
  sources: ['monitoring', 'sources'] as const,
  panels: (ids: readonly string[], range: string, params: string) => ['monitoring', 'panels', ids.join(','), range, params] as const,
  slos: ['monitoring', 'slos'] as const,
  routes: (range: string) => ['monitoring', 'routes', range] as const,
  alerts: ['monitoring', 'alerts'] as const,
  rules: ['monitoring', 'rules'] as const,
  silences: ['monitoring', 'silences'] as const,
  logs: (f: LogFilter) => ['monitoring', 'logs', f] as const,
  traces: (kind: string, range: string, minMs: number) => ['monitoring', 'traces', kind, range, minMs] as const,
  trace: (id: string) => ['monitoring', 'trace', id] as const,
  settings: ['monitoring', 'settings'] as const,
  general: ['monitoring', 'settings', 'general'] as const,
  runtime: ['monitoring', 'runtime'] as const,
  targets: ['monitoring', 'settings', 'targets'] as const,
  channels: ['monitoring', 'settings', 'channels'] as const,
  notificationRules: ['monitoring', 'settings', 'rules'] as const,
  history: (status: string, severity: string, page: number) => ['monitoring', 'settings', 'history', status, severity, page] as const,
  checks: ['monitoring', 'settings', 'checks'] as const,
  maintenance: ['monitoring', 'settings', 'maintenance'] as const,
  health: ['monitoring', 'settings', 'health'] as const,
};

/** Auto-refresh period: every query re-reads at most this often while the tab is visible (never in the background). */
export const REFRESH_MS = 30_000;

const get = <T>(path: string, signal: AbortSignal, query?: Record<string, string | number | undefined>) =>
  api.get<Resource<T>>(path, { signal, query }).then((r) => r.data);

const live = (auto: boolean) => ({
  refetchInterval: auto ? REFRESH_MS : (false as const),
  refetchIntervalInBackground: false,
  staleTime: 15_000,
});

export const useSources = (auto = false) =>
  useQuery({
    queryKey: monitoringKeys.sources,
    queryFn: ({ signal }) => get<MonitoringSources>('/monitoring/sources', signal),
    ...live(auto),
  });

/** Catalogue panels by id (the server holds every query). `route` and `method` only for the drill-down panels. */
export const usePanels = (
  ids: readonly string[],
  range: RangeKey,
  { auto = false, route, method, enabled = true }: { auto?: boolean; route?: string; method?: string; enabled?: boolean } = {},
) =>
  useQuery<MonitoringPanels>({
    queryKey: monitoringKeys.panels(ids, range, `${method ?? ''} ${route ?? ''}`),
    queryFn: ({ signal }) => get<MonitoringPanels>('/monitoring/panels', signal, { panels: ids.join(','), range, route, method }),
    placeholderData: keepPreviousData,
    enabled: enabled && ids.length > 0,
    ...live(auto),
  });

export const useSlos = (auto = false) =>
  useQuery({ queryKey: monitoringKeys.slos, queryFn: ({ signal }) => get<MonitoringSlos>('/monitoring/slos', signal), ...live(auto) });

export const useRoutes = (range: RangeKey, auto = false) =>
  useQuery<MonitoringRoutes>({
    queryKey: monitoringKeys.routes(range),
    queryFn: ({ signal }) => get<MonitoringRoutes>('/monitoring/routes', signal, { range }),
    placeholderData: keepPreviousData,
    ...live(auto),
  });

export const useAlerts = (auto = false) =>
  useQuery({
    queryKey: monitoringKeys.alerts,
    queryFn: ({ signal }) => get<MonitoringAlerts>('/monitoring/alerts', signal),
    ...live(auto),
  });

export const useRules = (auto = false) =>
  useQuery({ queryKey: monitoringKeys.rules, queryFn: ({ signal }) => get<MonitoringRules>('/monitoring/rules', signal), ...live(auto) });

export const useSilences = (auto = false) =>
  useQuery({
    queryKey: monitoringKeys.silences,
    queryFn: ({ signal }) => get<MonitoringSilences>('/monitoring/silences', signal),
    ...live(auto),
  });

/** The query string the logs endpoint takes (snake_case is added by the client). */
export function logQuery(f: LogFilter, before?: string) {
  return {
    service: f.service || undefined,
    level: f.level || undefined,
    q: f.q.trim() || undefined,
    requestId: f.requestId.trim() || undefined,
    tenantId: f.tenantId.trim() || undefined,
    traceId: f.traceId.trim().toLowerCase() || undefined,
    range: f.range,
    before,
  };
}

/** One page of logs, newest first; `before` (the oldest line's ts) loads the next older page. */
export const fetchLogs = (f: LogFilter, before: string | undefined, signal?: AbortSignal) =>
  api.get<Resource<MonitoringLogs>>('/monitoring/logs', { signal, query: logQuery(f, before) }).then((r) => r.data);

export const useLogs = (f: LogFilter, enabled = true) =>
  useQuery<MonitoringLogs>({
    queryKey: monitoringKeys.logs(f),
    queryFn: ({ signal }) => fetchLogs(f, undefined, signal),
    placeholderData: keepPreviousData,
    enabled,
    staleTime: 15_000,
  });

export const useTraces = (kind: 'slow' | 'errors', range: RangeKey, minMs: number, auto = false) =>
  useQuery<MonitoringTraces>({
    queryKey: monitoringKeys.traces(kind, range, minMs),
    queryFn: ({ signal }) =>
      get<MonitoringTraces>('/monitoring/traces', signal, { kind, range, minMs: kind === 'slow' ? minMs : undefined, limit: 20 }),
    placeholderData: keepPreviousData,
    ...live(auto),
  });

export const useTrace = (id: string) =>
  useQuery({
    queryKey: monitoringKeys.trace(id),
    queryFn: ({ signal }) => get<MonitoringTrace>(`/monitoring/traces/${encodeURIComponent(id)}`, signal),
    enabled: id !== '',
    staleTime: 5 * 60_000,
  });

export function useCreateSilence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SilenceInput) => api.post<Resource<Silence>>('/monitoring/silences', input).then((r) => r.data),
    meta: { errorToast: false },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: monitoringKeys.silences });
      void qc.invalidateQueries({ queryKey: monitoringKeys.alerts });
      void qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export function useExpireSilence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/monitoring/silences/${encodeURIComponent(id)}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: monitoringKeys.silences });
      void qc.invalidateQueries({ queryKey: monitoringKeys.alerts });
      void qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

// ---------- Settings ----------

export const useMonitoringGeneral = () =>
  useQuery({ queryKey: monitoringKeys.general, queryFn: ({ signal }) => get<MonitoringSettingsGeneral>('/monitoring/settings', signal) });

export const useTargets = () =>
  useQuery({ queryKey: monitoringKeys.targets, queryFn: ({ signal }) => get<MonitoringTarget[]>('/monitoring/settings/targets', signal) });

/** Every settings write is audited server-side; the SLO/threshold changes also move the Overview's SLO cards. */
function useSettingsMutation<I, O>(fn: (input: I) => Promise<O>, keys: readonly (readonly unknown[])[], inline = false) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    ...(inline ? { meta: { errorToast: false } } : {}),
    onSuccess: () => {
      for (const k of keys) void qc.invalidateQueries({ queryKey: k });
      void qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export const useSaveTargets = () =>
  useSettingsMutation(
    (input: MonitoringTargetsInput) => api.put<Resource<MonitoringTarget[]>>('/monitoring/settings/targets', input).then((r) => r.data),
    [monitoringKeys.targets, monitoringKeys.slos, ['monitoring', 'panels']],
    true,
  );

export const useChannels = () =>
  useQuery({ queryKey: monitoringKeys.channels, queryFn: ({ signal }) => get<MonitoringChannel[]>('/monitoring/channels', signal) });

export const useSaveChannel = () =>
  useSettingsMutation(
    ({ id, input }: { id: string | null; input: MonitoringChannelInput }) =>
      (id
        ? api.put<Resource<MonitoringChannel>>(`/monitoring/channels/${encodeURIComponent(id)}`, input)
        : api.post<Resource<MonitoringChannel>>('/monitoring/channels', input)
      ).then((r) => r.data),
    [monitoringKeys.channels],
    true,
  );

/**
 * The channel list's quick controls (on/off, which alerts it gets): applied to the list at once, rolled back if the API
 * refuses.
 */
export function usePatchChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: MonitoringChannelPatch }) =>
      api.patch<Resource<MonitoringChannel>>(`/monitoring/channels/${encodeURIComponent(id)}`, patch).then((r) => r.data),
    meta: { errorToast: false },
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: monitoringKeys.channels });
      const prev = qc.getQueryData<MonitoringChannel[]>(monitoringKeys.channels);
      qc.setQueryData<MonitoringChannel[]>(monitoringKeys.channels, (list) => list?.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(monitoringKeys.channels, ctx.prev);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: monitoringKeys.channels });
      void qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export const useDeleteChannel = () =>
  useSettingsMutation(
    (id: string) => api.delete(`/monitoring/channels/${encodeURIComponent(id)}`),
    [monitoringKeys.channels, monitoringKeys.notificationRules],
  );

export const useTestChannel = () =>
  useSettingsMutation(
    (id: string) => api.post<Resource<MonitoringChannelTest>>(`/monitoring/channels/${encodeURIComponent(id)}/test`).then((r) => r.data),
    [monitoringKeys.channels],
  );

export const useNotificationRules = () =>
  useQuery({
    queryKey: monitoringKeys.notificationRules,
    queryFn: ({ signal }) => get<MonitoringNotificationRule[]>('/monitoring/notification-rules', signal),
  });

export const useSaveNotificationRule = () =>
  useSettingsMutation(
    ({ id, input }: { id: string | null; input: MonitoringNotificationRuleInput }) =>
      (id
        ? api.put<Resource<MonitoringNotificationRule>>(`/monitoring/notification-rules/${encodeURIComponent(id)}`, input)
        : api.post<Resource<MonitoringNotificationRule>>('/monitoring/notification-rules', input)
      ).then((r) => r.data),
    [monitoringKeys.notificationRules],
    true,
  );

export const useDeleteNotificationRule = () =>
  useSettingsMutation(
    (id: string) => api.delete(`/monitoring/notification-rules/${encodeURIComponent(id)}`),
    [monitoringKeys.notificationRules],
  );

export const useAlertHistory = (status: '' | 'firing' | 'resolved', severity: string, page: number) =>
  useQuery<Paginated<MonitoringAlertEvent>>({
    queryKey: monitoringKeys.history(status, severity, page),
    queryFn: ({ signal }) =>
      api.get<Paginated<MonitoringAlertEvent>>('/monitoring/alert-history', {
        signal,
        query: { status: status || undefined, severity: severity || undefined, page, perPage: 20 },
      }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

export const useUptimeChecks = (auto = false) =>
  useQuery({
    queryKey: monitoringKeys.checks,
    queryFn: ({ signal }) => get<MonitoringUptimeChecks>('/monitoring/uptime-checks', signal),
    ...live(auto),
  });

export const useSaveUptimeCheck = () =>
  useSettingsMutation(
    ({ id, input }: { id: string | null; input: MonitoringUptimeCheckInput }) =>
      (id
        ? api.put<Resource<MonitoringUptimeCheck>>(`/monitoring/uptime-checks/${encodeURIComponent(id)}`, input)
        : api.post<Resource<MonitoringUptimeCheck>>('/monitoring/uptime-checks', input)
      ).then((r) => r.data),
    [monitoringKeys.checks],
    true,
  );

export const useDeleteUptimeCheck = () =>
  useSettingsMutation((id: string) => api.delete(`/monitoring/uptime-checks/${encodeURIComponent(id)}`), [monitoringKeys.checks]);

export const useMaintenance = () =>
  useQuery({
    queryKey: monitoringKeys.maintenance,
    queryFn: ({ signal }) => get<MonitoringMaintenance[]>('/monitoring/maintenance', signal),
  });

export const useCreateMaintenance = () =>
  useSettingsMutation(
    (input: MonitoringMaintenanceInput) => api.post<Resource<MonitoringMaintenance>>('/monitoring/maintenance', input).then((r) => r.data),
    [monitoringKeys.maintenance, monitoringKeys.silences, monitoringKeys.alerts],
    true,
  );

export const useCancelMaintenance = () =>
  useSettingsMutation(
    (id: string) =>
      api.post<Resource<MonitoringMaintenance>>(`/monitoring/maintenance/${encodeURIComponent(id)}/cancel`).then((r) => r.data),
    [monitoringKeys.maintenance, monitoringKeys.silences, monitoringKeys.alerts],
  );

/** The master switch: read by the page header too, so it stays fresh but cheap (one small read per minute). */
export const useRuntime = () =>
  useQuery({
    queryKey: monitoringKeys.runtime,
    queryFn: ({ signal }) => get<MonitoringRuntime>('/monitoring/settings/runtime', signal),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

export const useSaveRuntime = () =>
  useSettingsMutation(
    (input: MonitoringRuntimeInput) => api.put<Resource<MonitoringRuntime>>('/monitoring/settings/runtime', input).then((r) => r.data),
    [monitoringKeys.runtime, monitoringKeys.all],
    true,
  );

/** Acknowledge a firing alert: no more repeats, no escalation. */
export const useAckAlert = () =>
  useSettingsMutation(
    (id: number) => api.post<Resource<MonitoringAlertEvent>>(`/monitoring/alert-history/${String(id)}/ack`).then((r) => r.data),
    [['monitoring', 'settings', 'history'], monitoringKeys.health],
  );

/** Is monitoring itself working? (components, tokens, deliveries, process heartbeats). */
export const useMonitoringHealth = () =>
  useQuery({
    queryKey: monitoringKeys.health,
    queryFn: ({ signal }) => get<MonitoringHealth>('/monitoring/settings/health', signal),
    staleTime: 10_000,
  });

/** Downloads the settings as JSON (no secrets). The file is saved exactly as the server sends it, to import elsewhere. */
export const exportMonitoringSettings = () => api.download('/monitoring/settings/export', undefined, 'coursiva-monitoring-settings.json');

/** Previews (dryRun) or applies an export file. The file goes as it is (its keys are already the wire's). */
export function useImportSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ file, dryRun }: { file: unknown; dryRun: boolean }) =>
      api
        .post<Resource<MonitoringImportResult>>('/monitoring/settings/import', file, dryRun ? { query: { dryRun: 1 } } : undefined)
        .then((r) => r.data),
    meta: { errorToast: false },
    onSuccess: (r) => {
      if (r.dryRun) return;
      void qc.invalidateQueries({ queryKey: monitoringKeys.all });
      void qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}
