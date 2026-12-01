// Queries and mutations for /website/blog… (backend-golang/docs/marketing-blog-spec.md §3).
import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { Paginated, Resource } from '@/lib/api/types';
import { DEFAULT_LOCALES } from './rules';
import type {
  BlogAuthor,
  BlogAuthorInput,
  BlogBulkInput,
  BlogBulkResult,
  BlogCategory,
  BlogCategoryInput,
  BlogImage,
  BlogImageKind,
  BlogPost,
  BlogPostInput,
  BlogPostStats,
  BlogPostSummary,
  BlogPreviewLink,
  BlogRevision,
  BlogRevisionSummary,
  BlogSubscriber,
  BlogSummary,
  BlogTag,
  BlogTagInput,
} from '../types';

export interface PostListParams {
  status: string;
  search: string;
  page: number;
  /** Category id ('' = any). */
  category: string;
  /** Tag id ('' = any). */
  tag: string;
  featured: boolean;
  /** '' = every language. */
  locale: string;
}

export interface SubscriberListParams {
  status: string;
  q: string;
  page: number;
}

const BASE = '/website/blog';

export const blogKeys = {
  all: ['website', 'blog'] as const,
  summary: () => [...blogKeys.all, 'summary'] as const,
  lists: () => [...blogKeys.all, 'posts'] as const,
  list: (p: PostListParams) => [...blogKeys.lists(), p] as const,
  detail: (id: string) => [...blogKeys.all, 'post', id] as const,
  revisions: (id: string) => [...blogKeys.all, 'post', id, 'revisions'] as const,
  revision: (id: string, rev: number) => [...blogKeys.all, 'post', id, 'revisions', rev] as const,
  stats: (id: string, days: number) => [...blogKeys.all, 'post', id, 'stats', days] as const,
  categories: () => [...blogKeys.all, 'categories'] as const,
  tags: () => [...blogKeys.all, 'tags'] as const,
  authors: () => [...blogKeys.all, 'authors'] as const,
  subscribers: () => [...blogKeys.all, 'subscribers'] as const,
  subscriberList: (p: SubscriberListParams) => [...blogKeys.subscribers(), p] as const,
};

export const blogQueries = {
  summary: () =>
    queryOptions({
      queryKey: blogKeys.summary(),
      queryFn: ({ signal }) => api.get<Resource<BlogSummary>>(`${BASE}/summary`, { signal }).then((r) => r.data),
    }),
  list: (p: PostListParams) =>
    queryOptions({
      queryKey: blogKeys.list(p),
      queryFn: ({ signal }) =>
        api.get<Paginated<BlogPostSummary>>(`${BASE}/posts`, {
          query: {
            status: p.status,
            search: p.search,
            page: p.page,
            perPage: 20,
            category: p.category,
            tag: p.tag,
            featured: p.featured ? 1 : undefined,
            locale: p.locale,
          },
          signal,
        }),
    }),
  detail: (id: string) =>
    queryOptions({
      queryKey: blogKeys.detail(id),
      queryFn: ({ signal }) => api.get<Resource<BlogPost>>(`${BASE}/posts/${id}`, { signal }).then((r) => r.data),
    }),
  revisions: (id: string) =>
    queryOptions({
      queryKey: blogKeys.revisions(id),
      queryFn: ({ signal }) => api.get<Resource<BlogRevisionSummary[]>>(`${BASE}/posts/${id}/revisions`, { signal }).then((r) => r.data),
    }),
  revision: (id: string, rev: number) =>
    queryOptions({
      queryKey: blogKeys.revision(id, rev),
      queryFn: ({ signal }) =>
        api.get<Resource<BlogRevision>>(`${BASE}/posts/${id}/revisions/${String(rev)}`, { signal }).then((r) => r.data),
      staleTime: Infinity,
    }),
  stats: (id: string, days: number) =>
    queryOptions({
      queryKey: blogKeys.stats(id, days),
      queryFn: ({ signal }) =>
        api.get<Resource<BlogPostStats>>(`${BASE}/posts/${id}/stats`, { query: { days }, signal }).then((r) => r.data),
      staleTime: 5 * 60_000,
    }),
  categories: () =>
    queryOptions({
      queryKey: blogKeys.categories(),
      queryFn: ({ signal }) => api.get<Resource<BlogCategory[]>>(`${BASE}/categories`, { signal }).then((r) => r.data),
    }),
  tags: () =>
    queryOptions({
      queryKey: blogKeys.tags(),
      queryFn: ({ signal }) => api.get<Resource<BlogTag[]>>(`${BASE}/tags`, { signal }).then((r) => r.data),
    }),
  authors: () =>
    queryOptions({
      queryKey: blogKeys.authors(),
      queryFn: ({ signal }) => api.get<Resource<BlogAuthor[]>>(`${BASE}/authors`, { signal }).then((r) => r.data),
    }),
  subscribers: (p: SubscriberListParams) =>
    queryOptions({
      queryKey: blogKeys.subscriberList(p),
      queryFn: ({ signal }) =>
        api.get<Paginated<BlogSubscriber>>(`${BASE}/subscribers`, {
          // "All" sends no status filter.
          query: { status: p.status === 'all' ? undefined : p.status, q: p.q, page: p.page, perPage: 25 },
          signal,
        }),
    }),
};

export const useBlogSummary = () => useQuery(blogQueries.summary());
/** The languages the marketing site serves (from the summary); `['en']` until it loads. */
export function useSiteLocales(): readonly string[] {
  const locales = useBlogSummary().data?.locales;
  return locales?.length ? locales : DEFAULT_LOCALES;
}
export const usePosts = (p: PostListParams) => useQuery({ ...blogQueries.list(p), placeholderData: keepPreviousData });
export const usePost = (id: string | null) => useQuery({ ...blogQueries.detail(id ?? ''), enabled: !!id });
export const useRevisions = (id: string) => useQuery(blogQueries.revisions(id));
export const useRevision = (id: string, rev: number | null) => useQuery({ ...blogQueries.revision(id, rev ?? 0), enabled: rev !== null });
export const usePostStats = (id: string, days: number) => useQuery({ ...blogQueries.stats(id, days), placeholderData: keepPreviousData });
export const useCategories = () => useQuery(blogQueries.categories());
export const useTags = () => useQuery(blogQueries.tags());
export const useAuthors = () => useQuery(blogQueries.authors());
export const useSubscribers = (p: SubscriberListParams) => useQuery({ ...blogQueries.subscribers(p), placeholderData: keepPreviousData });

/** Lists, KPIs, taxonomy counts and the audit log all follow a post change. */
function invalidateBlog(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: blogKeys.lists() });
  void qc.invalidateQueries({ queryKey: blogKeys.summary() });
  void qc.invalidateQueries({ queryKey: blogKeys.categories() });
  void qc.invalidateQueries({ queryKey: blogKeys.tags() });
  void qc.invalidateQueries({ queryKey: blogKeys.authors() });
  void qc.invalidateQueries({ queryKey: ['audit'] });
}
/** A changed post: its cache is replaced with the server's copy, everything derived refetches. */
function settlePost(qc: QueryClient, post: BlogPost) {
  qc.setQueryData(blogKeys.detail(post.id), post);
  void qc.invalidateQueries({ queryKey: blogKeys.revisions(post.id) });
  invalidateBlog(qc);
}

// ---------- Posts ----------
/** The editor shows its own save state and field errors: no global error toast. */
export function useCreatePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BlogPostInput) => api.post<Resource<BlogPost>>(`${BASE}/posts`, input).then((r) => r.data),
    onSuccess: (p) => settlePost(qc, p),
    meta: { errorToast: false },
  });
}

export function useUpdatePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: BlogPostInput & { id: string }) =>
      api.patch<Resource<BlogPost>>(`${BASE}/posts/${id}`, input).then((r) => r.data),
    onSuccess: (p, v) => {
      // Autosaves keep the list quiet (no audit, nothing public changed); the detail still takes the server copy.
      if (v.autosave) {
        qc.setQueryData(blogKeys.detail(p.id), p);
        void qc.invalidateQueries({ queryKey: blogKeys.revisions(p.id) });
        void qc.invalidateQueries({ queryKey: blogKeys.lists() });
      } else settlePost(qc, p);
    },
    meta: { errorToast: false },
  });
}

export function usePublishPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, scheduledFor }: { id: string; scheduledFor?: string }) =>
      api.post<Resource<BlogPost>>(`${BASE}/posts/${id}/publish`, scheduledFor ? { scheduledFor } : {}).then((r) => r.data),
    onSuccess: (p) => settlePost(qc, p),
    meta: { errorToast: false },
  });
}

export function useUnpublishPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<Resource<BlogPost>>(`${BASE}/posts/${id}/unpublish`).then((r) => r.data),
    onSuccess: (p) => settlePost(qc, p),
  });
}

export function useDuplicatePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<Resource<BlogPost>>(`${BASE}/posts/${id}/duplicate`).then((r) => r.data),
    onSuccess: (p) => settlePost(qc, p),
  });
}

export function useDeletePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`${BASE}/posts/${id}`),
    onSuccess: (_r, id) => {
      qc.removeQueries({ queryKey: blogKeys.detail(id) });
      invalidateBlog(qc);
    },
  });
}

export function useBulkPosts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BlogBulkInput) => api.post<Resource<BlogBulkResult>>(`${BASE}/posts/bulk`, input).then((r) => r.data),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [...blogKeys.all, 'post'] });
      invalidateBlog(qc);
    },
  });
}

export function usePreviewLink() {
  return useMutation({
    mutationFn: (id: string) => api.post<Resource<BlogPreviewLink>>(`${BASE}/posts/${id}/preview`).then((r) => r.data),
    meta: { errorToast: false },
  });
}

export function useRestoreRevision(postId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rev: number) =>
      api.post<Resource<BlogPost>>(`${BASE}/posts/${postId}/revisions/${String(rev)}/restore`).then((r) => r.data),
    onSuccess: (p) => settlePost(qc, p),
  });
}

const fileBody = (file: File) => {
  const body = new FormData();
  body.append('file', file);
  return body;
};

/** Cover (`cover`) or social image (`og`): uploaded straight away, not part of the draft. Errors show inline. */
export function useUploadPostImage(postId: string, kind: BlogImageKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => api.post<Resource<BlogPost>>(`${BASE}/posts/${postId}/images/${kind}`, fileBody(file)).then((r) => r.data),
    onSuccess: (p) => settlePost(qc, p),
    meta: { errorToast: false },
  });
}

export function useRemovePostImage(postId: string, kind: BlogImageKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<Resource<BlogPost>>(`${BASE}/posts/${postId}/images/${kind}`).then((r) => r.data),
    onSuccess: (p) => settlePost(qc, p),
  });
}

/** An inline body image (the editor's "Upload image"). */
export const uploadInlineImage = (file: File) => api.post<Resource<BlogImage>>(`${BASE}/images`, fileBody(file)).then((r) => r.data);

// ---------- Categories & tags ----------
export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.post<Resource<BlogCategory>>(`${BASE}/categories`, { name }).then((r) => r.data),
    onSettled: () => invalidateBlog(qc),
    meta: { errorToast: false },
  });
}

export function useUpdateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: BlogCategoryInput & { id: string }) =>
      api.patch<Resource<BlogCategory>>(`${BASE}/categories/${id}`, input).then((r) => r.data),
    onSettled: () => {
      invalidateBlog(qc);
      void qc.invalidateQueries({ queryKey: [...blogKeys.all, 'post'] });
    },
    meta: { errorToast: false },
  });
}

/** Drag reorder: optimistic, rolled back (with the error toast) if the request fails. */
export function useMoveCategory() {
  const qc = useQueryClient();
  const key = blogKeys.categories();
  return useMutation({
    mutationFn: ({ id, position }: { id: string; position: number; order: BlogCategory[] }) =>
      api.patch<Resource<BlogCategory>>(`${BASE}/categories/${id}`, { position }).then((r) => r.data),
    onMutate: async ({ order }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<BlogCategory[]>(key);
      qc.setQueryData(
        key,
        order.map((c, i) => ({ ...c, position: i })),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: () => invalidateBlog(qc),
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`${BASE}/categories/${id}`),
    onSettled: () => {
      invalidateBlog(qc);
      void qc.invalidateQueries({ queryKey: [...blogKeys.all, 'post'] });
    },
  });
}

export function useUpdateTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: BlogTagInput & { id: string }) =>
      api.patch<Resource<BlogTag>>(`${BASE}/tags/${id}`, input).then((r) => r.data),
    onSettled: () => {
      invalidateBlog(qc);
      void qc.invalidateQueries({ queryKey: [...blogKeys.all, 'post'] });
    },
    meta: { errorToast: false },
  });
}

export function useDeleteTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`${BASE}/tags/${id}`),
    onSettled: () => {
      invalidateBlog(qc);
      void qc.invalidateQueries({ queryKey: [...blogKeys.all, 'post'] });
    },
  });
}

// ---------- Authors ----------
export function useSaveAuthor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: BlogAuthorInput & { id?: string }) =>
      (id
        ? api.patch<Resource<BlogAuthor>>(`${BASE}/authors/${id}`, input)
        : api.post<Resource<BlogAuthor>>(`${BASE}/authors`, input)
      ).then((r) => r.data),
    onSettled: () => {
      invalidateBlog(qc);
      void qc.invalidateQueries({ queryKey: blogKeys.lists() });
    },
    meta: { errorToast: false },
  });
}

/** 409 `Reassign this author's posts first.` shows inline, so no global toast. */
export function useDeleteAuthor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`${BASE}/authors/${id}`),
    onSettled: () => invalidateBlog(qc),
    meta: { errorToast: false },
  });
}

export function useAuthorAvatar(authorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File | null) =>
      (file
        ? api.post<Resource<BlogAuthor>>(`${BASE}/authors/${authorId}/avatar`, fileBody(file))
        : api.delete<Resource<BlogAuthor>>(`${BASE}/authors/${authorId}/avatar`)
      ).then((r) => r.data),
    onSettled: () => invalidateBlog(qc),
    meta: { errorToast: false },
  });
}

// ---------- Subscribers ----------
export const exportSubscribers = () => api.download(`${BASE}/subscribers/export`, undefined, 'blog-subscribers.csv');

export function useEraseSubscriber() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`${BASE}/subscribers/${id}`),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: blogKeys.subscribers() });
      void qc.invalidateQueries({ queryKey: blogKeys.summary() });
      void qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}
