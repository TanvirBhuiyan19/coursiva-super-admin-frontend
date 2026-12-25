import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { toSnake } from '@/lib/api/case';
import type { Paginated, Resource } from '@/lib/api/types';
import type {
  LegalAcceptance,
  LegalDocDetail,
  LegalDocStatus,
  LegalDraftInput,
  LegalPreview,
  LegalPreviewInput,
  LegalProfile,
  LegalProfileInput,
  LegalPublishInput,
  LegalScope,
  LegalVariable,
  LegalVersionView,
} from './types';

const root = ['legal'] as const;
export const legalKeys = {
  all: root,
  documents: [...root, 'documents'] as const,
  document: (scope: LegalScope, key: string) => [...root, 'documents', scope, key] as const,
  version: (scope: LegalScope, key: string, n: number) => [...root, 'documents', scope, key, 'versions', n] as const,
  variables: (scope: LegalScope) => [...root, 'variables', scope] as const,
  profile: [...root, 'profile'] as const,
  acceptances: (params: AcceptanceParams) => [...root, 'acceptances', params] as const,
  preview: (input: LegalPreviewInput) => [...root, 'preview', input] as const,
};

export interface AcceptanceParams {
  page: number;
  docKey?: string;
  search?: string;
}

const get = <T>(path: string, signal: AbortSignal, query?: Record<string, string | number | undefined>) =>
  api.get<Resource<T>>(path, { signal, ...(query ? { query } : {}) }).then((r) => r.data);
const docPath = (scope: LegalScope, key: string) => `/legal/documents/${scope}/${encodeURIComponent(key)}`;

/**
 * Variable keys are data (`company.legal_name`), so the wire's key conversion turned `values` into
 * `company.legalName`: restore the keys (snake_case round-trips exactly for the registry's `[a-z0-9_.]` keys).
 */
const restoreProfile = (p: LegalProfile): LegalProfile => ({
  ...p,
  values: Object.fromEntries(Object.entries(p.values).map(([k, v]) => [toSnake(k), v])),
});

export const legalQueries = {
  documents: () =>
    queryOptions({ queryKey: legalKeys.documents, queryFn: ({ signal }) => get<LegalDocStatus[]>('/legal/documents', signal) }),
  document: (scope: LegalScope, key: string) =>
    queryOptions({ queryKey: legalKeys.document(scope, key), queryFn: ({ signal }) => get<LegalDocDetail>(docPath(scope, key), signal) }),
  version: (scope: LegalScope, key: string, n: number) =>
    queryOptions({
      queryKey: legalKeys.version(scope, key, n),
      queryFn: ({ signal }) => get<LegalVersionView>(`${docPath(scope, key)}/versions/${String(n)}`, signal),
    }),
  variables: (scope: LegalScope) =>
    queryOptions({
      queryKey: legalKeys.variables(scope),
      queryFn: ({ signal }) => get<LegalVariable[]>('/legal/variables', signal, { scope }),
    }),
  profile: () =>
    queryOptions({
      queryKey: legalKeys.profile,
      queryFn: ({ signal }) => get<LegalProfile>('/legal/profile', signal).then(restoreProfile),
    }),
};

export const useLegalDocuments = () => useQuery(legalQueries.documents());
export const useLegalDocument = (scope: LegalScope, key: string) => useQuery(legalQueries.document(scope, key));
export const useLegalVariables = (scope: LegalScope) => useQuery(legalQueries.variables(scope));
export const useLegalProfile = () => useQuery(legalQueries.profile());
/** A published version with its rendering (history viewer and diff); disabled until a number is chosen. */
export const useLegalVersion = (scope: LegalScope, key: string, n: number | null) =>
  useQuery({ ...legalQueries.version(scope, key, n ?? 0), enabled: n != null });

/** Signup acceptance records, one page at a time. */
export const useLegalAcceptances = (params: AcceptanceParams) =>
  useQuery<Paginated<LegalAcceptance>>({
    queryKey: legalKeys.acceptances(params),
    queryFn: ({ signal }) =>
      api.get<Paginated<LegalAcceptance>>('/legal/acceptances', {
        signal,
        query: { page: params.page, perPage: 25, docKey: params.docKey, search: params.search },
      }),
    placeholderData: keepPreviousData,
  });

/**
 * The live preview: the unsaved draft rendered by the server (debounce `input` before passing it). A read, though it
 * is a POST: the body is the draft.
 */
export const useLegalPreview = (input: LegalPreviewInput | null) =>
  useQuery<LegalPreview>({
    queryKey: legalKeys.preview(input ?? { scope: 'platform', key: '', title: '', sections: [] }),
    queryFn: ({ signal }) => api.post<Resource<LegalPreview>>('/legal/preview', input, { signal }).then((r) => r.data),
    enabled: input != null,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

/** After a document changes: its editor payload, the lists, the audit log. */
function afterDocChange(qc: QueryClient, scope: LegalScope, key: string, detail: LegalDocDetail) {
  qc.setQueryData(legalKeys.document(scope, key), detail);
  void qc.invalidateQueries({ queryKey: legalKeys.documents, exact: true });
  void qc.invalidateQueries({ queryKey: [...legalKeys.document(scope, key), 'versions'] });
  void qc.invalidateQueries({ queryKey: ['audit'] });
}

export function useSaveLegalDraft(scope: LegalScope, key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LegalDraftInput) => api.put<Resource<LegalDocDetail>>(`${docPath(scope, key)}/draft`, input).then((r) => r.data),
    onSuccess: (d) => afterDocChange(qc, scope, key, d),
    meta: { errorToast: false },
  });
}

export function useDiscardLegalDraft(scope: LegalScope, key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<Resource<LegalDocDetail>>(`${docPath(scope, key)}/draft`).then((r) => r.data),
    onSuccess: (d) => afterDocChange(qc, scope, key, d),
  });
}

export function usePublishLegalDraft(scope: LegalScope, key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LegalPublishInput) =>
      api.post<Resource<LegalDocDetail>>(`${docPath(scope, key)}/publish`, input).then((r) => r.data),
    onSuccess: (d) => {
      afterDocChange(qc, scope, key, d);
      // A material change of an agreement re-opens its acceptance (governance policies).
      void qc.invalidateQueries({ queryKey: ['governance', 'policies'] });
    },
    meta: { errorToast: false },
  });
}

export function useCancelLegalSchedule(scope: LegalScope, key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<Resource<LegalDocDetail>>(`${docPath(scope, key)}/scheduled`).then((r) => r.data),
    onSuccess: (d) => afterDocChange(qc, scope, key, d),
  });
}

export function useUpdateLegalProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LegalProfileInput) =>
      api
        .put<Resource<LegalProfile>>('/legal/profile', input)
        .then((r) => r.data)
        .then(restoreProfile),
    onSuccess: (p) => {
      qc.setQueryData(legalKeys.profile, p);
      // Values feed every document's missing list, the variables and the previews.
      void qc.invalidateQueries({ queryKey: legalKeys.documents, exact: true });
      void qc.invalidateQueries({ queryKey: [...root, 'variables'] });
      void qc.invalidateQueries({ queryKey: [...root, 'preview'] });
      void qc.invalidateQueries({ queryKey: ['audit'] });
    },
    meta: { errorToast: false },
  });
}
