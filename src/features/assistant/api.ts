import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { Paginated, Resource } from '@/lib/api/types';
import type {
  AssistantArticle,
  AssistantArticleInput,
  AssistantArticleParams,
  AssistantArticleRow,
  AssistantArticleUpdate,
  AssistantGap,
  AssistantGapParams,
  AssistantOverview,
  AssistantOverviewParams,
  AssistantSettings,
  AssistantSettingsInput,
  AssistantTranscript,
} from './types';

export const assistantKeys = {
  all: ['assistant'] as const,
  settings: () => [...assistantKeys.all, 'settings'] as const,
  overview: (params: AssistantOverviewParams) => [...assistantKeys.all, 'overview', params] as const,
  gaps: (params: AssistantGapParams) => [...assistantKeys.all, 'gaps', params] as const,
  transcript: (id: string) => [...assistantKeys.all, 'transcript', id] as const,
  articles: () => [...assistantKeys.all, 'articles'] as const,
  articleList: (params: AssistantArticleParams) => [...assistantKeys.articles(), 'list', params] as const,
  article: (id: string) => [...assistantKeys.articles(), 'detail', id] as const,
};

export const ARTICLE_LIST_DEFAULTS: AssistantArticleParams = { page: 1, perPage: 25 };

export const assistantQueries = {
  overview: (params: AssistantOverviewParams) =>
    queryOptions({
      queryKey: assistantKeys.overview(params),
      queryFn: ({ signal }) =>
        api.get<Resource<AssistantOverview>>('/assistant/overview', { query: { ...params }, signal }).then((r) => r.data),
    }),
  settings: () =>
    queryOptions({
      queryKey: assistantKeys.settings(),
      queryFn: ({ signal }) => api.get<Resource<AssistantSettings>>('/assistant/settings', { signal }).then((r) => r.data),
    }),
  articles: (params: AssistantArticleParams) =>
    queryOptions({
      queryKey: assistantKeys.articleList(params),
      queryFn: ({ signal }) => api.get<Paginated<AssistantArticleRow>>('/assistant/articles', { query: { ...params }, signal }),
    }),
};

// ---------- Queries ----------
export const useAssistantOverview = (params: AssistantOverviewParams) =>
  useQuery({ ...assistantQueries.overview(params), placeholderData: keepPreviousData });

export const useAssistantSettings = () => useQuery(assistantQueries.settings());

export const useAssistantGaps = (params: AssistantGapParams) =>
  useQuery<Paginated<AssistantGap>>({
    queryKey: assistantKeys.gaps(params),
    queryFn: ({ signal }) => api.get<Paginated<AssistantGap>>('/assistant/gaps', { query: { ...params }, signal }),
    placeholderData: keepPreviousData,
  });

/** A staff read of a school member's conversation. The server audits every fetch, so it is never refetched in the background. */
export const useAssistantTranscript = (id: string | undefined) =>
  useQuery({
    queryKey: assistantKeys.transcript(id ?? ''),
    queryFn: ({ signal }) => api.get<Resource<AssistantTranscript>>(`/assistant/conversations/${id ?? ''}`, { signal }).then((r) => r.data),
    enabled: !!id,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useAssistantArticles = (params: AssistantArticleParams) =>
  useQuery({ ...assistantQueries.articles(params), placeholderData: keepPreviousData });

export const useAssistantArticle = (id: string | undefined) =>
  useQuery({
    queryKey: assistantKeys.article(id ?? ''),
    queryFn: ({ signal }) => api.get<Resource<AssistantArticle>>(`/assistant/articles/${id ?? ''}`, { signal }).then((r) => r.data),
    enabled: !!id,
  });

// ---------- Mutations ----------
/** Article writes change the list, the detail and the audit log (the overview's top articles keep their cited titles). */
function invalidateArticles(qc: QueryClient, saved?: AssistantArticle) {
  if (saved) qc.setQueryData(assistantKeys.article(saved.id), saved);
  void qc.invalidateQueries({ queryKey: [...assistantKeys.articles(), 'list'] });
  void qc.invalidateQueries({ queryKey: ['audit'] });
}

export function useSaveAssistantSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AssistantSettingsInput) => api.put<Resource<AssistantSettings>>('/assistant/settings', input).then((r) => r.data),
    onSuccess: (settings) => {
      qc.setQueryData(assistantKeys.settings(), settings);
      // The budget meter on the overview reads the budget from the overview response.
      void qc.invalidateQueries({ queryKey: [...assistantKeys.all, 'overview'] });
      void qc.invalidateQueries({ queryKey: ['audit'] });
    },
    meta: { errorToast: false },
  });
}

export function useCreateAssistantArticle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AssistantArticleInput) => api.post<Resource<AssistantArticle>>('/assistant/articles', input).then((r) => r.data),
    onSuccess: (saved) => invalidateArticles(qc, saved),
    meta: { errorToast: false },
  });
}

export function useUpdateAssistantArticle(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: AssistantArticleUpdate) =>
      api.patch<Resource<AssistantArticle>>(`/assistant/articles/${id}`, patch).then((r) => r.data),
    onSuccess: (saved) => invalidateArticles(qc, saved),
    meta: { errorToast: false },
  });
}

export function useArchiveAssistantArticle(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete(`/assistant/articles/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: assistantKeys.article(id) });
      invalidateArticles(qc);
    },
  });
}
