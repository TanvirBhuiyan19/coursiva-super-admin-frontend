import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { Resource } from '@/lib/api/types';
import type { NewProofItem, ProofFacts, ProofItem, ProofItemUpdate, ProofKind, ProofOrder, WebsiteProof } from './types';

export const websiteKeys = {
  all: ['website'] as const,
  proof: () => [...websiteKeys.all, 'proof'] as const,
};

/** The list in `WebsiteProof` that holds a kind's entries. */
export const LIST_OF = { testimonial: 'testimonials', badge: 'badges', result: 'results' } as const satisfies Record<
  ProofKind,
  keyof WebsiteProof
>;

export const websiteQueries = {
  proof: () =>
    queryOptions({
      queryKey: websiteKeys.proof(),
      queryFn: ({ signal }) => api.get<Resource<WebsiteProof>>('/website/proof', { signal }).then((r) => r.data),
    }),
};

export const useWebsiteProof = () => useQuery(websiteQueries.proof());

/** Every write changes what the proof screen shows and adds an audit entry. */
function invalidateProof(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: websiteKeys.all });
  void qc.invalidateQueries({ queryKey: ['audit'] });
}

/** Replaces one entry in the cached proof (or applies `fn` to it). */
function patchItem(prev: WebsiteProof, kind: ProofKind, itemId: string, fn: (i: ProofItem) => ProofItem): WebsiteProof {
  const list = LIST_OF[kind];
  return { ...prev, [list]: prev[list].map((i) => (i.id === itemId ? fn(i) : i)) };
}

// ---------- Mutations ----------
export function useSaveFacts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (facts: ProofFacts) => api.put<Resource<WebsiteProof>>('/website/proof/facts', facts).then((r) => r.data),
    onSuccess: (proof) => qc.setQueryData(websiteKeys.proof(), proof),
    onSettled: () => invalidateProof(qc),
    meta: { errorToast: false },
  });
}

export function useCreateProofItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewProofItem) => api.post<Resource<ProofItem>>('/website/proof/items', input).then((r) => r.data),
    onSettled: () => invalidateProof(qc),
    meta: { errorToast: false },
  });
}

export function useUpdateProofItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: ProofItemUpdate & { id: string; kind: ProofKind }) => {
      const { kind: _kind, ...body } = patch;
      return api.patch<Resource<ProofItem>>(`/website/proof/items/${id}`, body).then((r) => r.data);
    },
    onSuccess: (row) => qc.setQueryData<WebsiteProof>(websiteKeys.proof(), (p) => p && patchItem(p, row.kind, row.id, () => row)),
    onSettled: () => invalidateProof(qc),
    meta: { errorToast: false },
  });
}

/** Publish / unpublish: optimistic, rolled back if the request fails (the error toasts). */
export function useSetProofPublished() {
  const qc = useQueryClient();
  const key = websiteKeys.proof();
  return useMutation({
    mutationFn: ({ item, published }: { item: ProofItem; published: boolean }) =>
      api.patch<Resource<ProofItem>>(`/website/proof/items/${item.id}`, { published }).then((r) => r.data),
    onMutate: async ({ item, published }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<WebsiteProof>(key);
      if (prev)
        qc.setQueryData(
          key,
          patchItem(prev, item.kind, item.id, (i) => ({ ...i, published })),
        );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSuccess: (row) => qc.setQueryData<WebsiteProof>(key, (p) => p && patchItem(p, row.kind, row.id, () => row)),
    onSettled: () => invalidateProof(qc),
  });
}

/** Moves entries: optimistic, rolled back if the request fails. */
export function useReorderProof() {
  const qc = useQueryClient();
  const key = websiteKeys.proof();
  return useMutation({
    mutationFn: (order: ProofOrder) => api.put<Resource<ProofItem[]>>('/website/proof/order', order).then((r) => r.data),
    onMutate: async ({ kind, ids }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<WebsiteProof>(key);
      if (prev) {
        const list = LIST_OF[kind];
        const byId = new Map(prev[list].map((i) => [i.id, i]));
        const next = ids.flatMap((id, n) => {
          const row = byId.get(id);
          return row ? [{ ...row, position: n + 1 }] : [];
        });
        qc.setQueryData(key, { ...prev, [list]: next });
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: () => invalidateProof(qc),
  });
}

export function useDeleteProofItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (item: ProofItem) => api.delete(`/website/proof/items/${item.id}`),
    onSuccess: (_r, item) =>
      qc.setQueryData<WebsiteProof>(websiteKeys.proof(), (p) => {
        if (!p) return p;
        const list = LIST_OF[item.kind];
        return { ...p, [list]: p[list].filter((i) => i.id !== item.id) };
      }),
    onSettled: () => invalidateProof(qc),
  });
}
