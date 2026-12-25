import { keepPreviousData, type QueryClient, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { auditQueries } from '@/features/audit/api';
import { invalidateTenantData } from '@/features/tenants/api';
import { api } from '@/lib/api/client';
import type { Paginated, PaginationMeta, Resource } from '@/lib/api/types';
import type { Plan } from '@/lib/domain';
import type {
  CreditInvoiceInput,
  CreditInvoiceResult,
  DunningQueue,
  Invoice,
  InvoiceDetail,
  InvoiceListParams,
  Overage,
  OverageList,
  PricingConfig,
  PricingUpdate,
  PricingUpdateResult,
  PromoBatch,
  PromoBatchInput,
  PromoCode,
  PromoInput,
  PromoListMeta,
  PromoListParams,
  PromoPatch,
  PromoRedemption,
  RevenueSummary,
} from './types';

export const billingKeys = {
  all: ['billing'] as const,
  revenue: () => [...billingKeys.all, 'revenue'] as const,
  invoices: () => [...billingKeys.all, 'invoices'] as const,
  invoiceList: (params: InvoiceListParams) => [...billingKeys.invoices(), params] as const,
  invoiceDetail: (id: string) => [...billingKeys.invoices(), 'detail', id] as const,
  dunning: () => [...billingKeys.all, 'dunning'] as const,
  dunningPage: (page: number) => [...billingKeys.dunning(), page] as const,
  overages: () => [...billingKeys.all, 'overages'] as const,
  overagesPage: (page: number) => [...billingKeys.overages(), page] as const,
  pricing: () => [...billingKeys.all, 'pricing'] as const,
  promos: () => [...billingKeys.all, 'promos'] as const,
  promoList: (params: PromoListParams) => [...billingKeys.promos(), 'list', params] as const,
  promoDetail: (id: string) => [...billingKeys.promos(), 'detail', id] as const,
  promoRedemptions: (id: string, page: number) => [...billingKeys.promos(), 'redemptions', id, page] as const,
  promoBatches: (page: number) => [...billingKeys.promos(), 'batches', page] as const,
  promoBatch: (id: string) => [...billingKeys.promos(), 'batch', id] as const,
};

/** Everything a billing change can affect: billing views, overview counts, the audit log. */
function invalidateBilling(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: billingKeys.all });
  void qc.invalidateQueries({ queryKey: ['overview'] });
  void qc.invalidateQueries({ queryKey: ['audit'] });
  void qc.invalidateQueries({ queryKey: ['search'] });
}

// ---------- Revenue ----------
export const billingQueries = {
  revenue: () =>
    queryOptions({
      queryKey: billingKeys.revenue(),
      queryFn: ({ signal }) => api.get<Resource<RevenueSummary>>('/billing/revenue', { signal }).then((r) => r.data),
    }),
};

export const useRevenue = () => useQuery(billingQueries.revenue());

export const useInvoices = (params: InvoiceListParams) =>
  useQuery<Paginated<Invoice>>({
    queryKey: billingKeys.invoiceList(params),
    queryFn: ({ signal }) => api.get<Paginated<Invoice>>('/billing/invoices', { query: { ...params }, signal }),
    placeholderData: keepPreviousData,
  });

/** GET /billing/invoices/{id}: lines, credit notes and what can still be credited. */
export const useInvoice = (id: string | null) =>
  useQuery({
    queryKey: billingKeys.invoiceDetail(id ?? ''),
    queryFn: ({ signal }) => api.get<Resource<InvoiceDetail>>(`/billing/invoices/${id!}`, { signal }).then((r) => r.data),
    enabled: !!id,
  });

/** What POST /billing/invoices/{id}/credit answered: 201 issued, or 202 with `message` while Stripe confirms a refund. */
export type CreditOutcome = CreditInvoiceResult & { message: string | null };

/**
 * Issue a credit note (account credit) or refund on a paid invoice. Amounts are integer cents. The API client handles
 * 423 (password step-up) and retries once; 422/409 come back to the dialog, which shows them inline.
 */
export function useCreditInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CreditInvoiceInput }) =>
      api
        .post<Resource<CreditInvoiceResult> & { message?: string }>(`/billing/invoices/${id}/credit`, input)
        .then((r): CreditOutcome => ({ ...r.data, message: r.message ?? null })),
    onSuccess: (res, { id }) => {
      qc.setQueryData(billingKeys.invoiceDetail(id), res.invoice);
      invalidateBilling(qc);
      invalidateTenantData(qc);
    },
    meta: { errorToast: false },
  });
}

/** Saves an invoice's PDF (`INV-1002.pdf`). */
export const downloadInvoicePdf = (invoiceId: string, number: string) =>
  api.download(`/billing/invoices/${invoiceId}/pdf`, undefined, `${number}.pdf`);

/** Saves an issued credit note's PDF (`CN-1001.pdf`). */
export const downloadCreditNotePdf = (invoiceId: string, noteId: string, number: string | null) =>
  api.download(`/billing/invoices/${invoiceId}/credit-notes/${noteId}/pdf`, undefined, `${number ?? 'credit-note'}.pdf`);

/** A resource whose list part (`items`) is one page; `meta` pages it. */
export type PagedResource<T> = Resource<T> & { meta: PaginationMeta };

export const QUEUE_PER_PAGE = 25;

export const useDunning = (page = 1) =>
  useQuery<PagedResource<DunningQueue>>({
    queryKey: billingKeys.dunningPage(page),
    queryFn: ({ signal }) => api.get<PagedResource<DunningQueue>>('/billing/dunning', { query: { page, perPage: QUEUE_PER_PAGE }, signal }),
    placeholderData: keepPreviousData,
  });

export const useOverages = (page = 1) =>
  useQuery<PagedResource<OverageList>>({
    queryKey: billingKeys.overagesPage(page),
    queryFn: ({ signal }) => api.get<PagedResource<OverageList>>('/billing/overages', { query: { page, perPage: QUEUE_PER_PAGE }, signal }),
    placeholderData: keepPreviousData,
  });

/** Retry a failed charge or waive the invoice. Both settle the tenant, so tenant data is refreshed too. */
export function useSettleInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'retry' | 'waive' }) =>
      api.post<Resource<Invoice>>(`/billing/invoices/${id}/${action}`).then((r) => r.data),
    onSuccess: () => {
      invalidateBilling(qc);
      invalidateTenantData(qc);
      void qc.invalidateQueries({ queryKey: ['overview'] });
      void qc.invalidateQueries({ queryKey: ['shell', 'badges'] });
    },
  });
}

/** Pause/resume automatic retries. Optimistic: the queue row flips immediately and rolls back on failure. */
export function usePauseDunning() {
  const qc = useQueryClient();
  const key = billingKeys.dunning();
  return useMutation({
    mutationFn: ({ id, paused }: { id: string; paused: boolean }) =>
      api.put<Resource<Invoice>>(`/billing/invoices/${id}/dunning`, { paused }).then((r) => r.data),
    onMutate: async ({ id, paused }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueriesData<PagedResource<DunningQueue>>({ queryKey: key });
      qc.setQueriesData<PagedResource<DunningQueue>>({ queryKey: key }, (old) =>
        old
          ? { ...old, data: { ...old.data, items: old.data.items.map((v) => (v.id === id ? { ...v, dunningPaused: paused } : v)) } }
          : old,
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      for (const [k, v] of ctx?.prev ?? []) qc.setQueryData(k, v);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: billingKeys.invoices() });
      void qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export function useBillOverage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<Resource<Overage>>(`/billing/overages/${id}/bill`).then((r) => r.data),
    onSuccess: () => {
      invalidateBilling(qc);
      void qc.invalidateQueries({ queryKey: ['shell', 'badges'] });
    },
  });
}

// ---------- Plans & pricing ----------
export const usePricing = () =>
  useQuery({
    queryKey: billingKeys.pricing(),
    queryFn: ({ signal }) => api.get<Resource<PricingConfig>>('/billing/pricing', { signal }).then((r) => r.data),
  });

export function useSavePricing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PricingUpdate) => api.put<Resource<PricingUpdateResult>>('/billing/pricing', body).then((r) => r.data),
    onSuccess: (res) => {
      qc.setQueryData(billingKeys.pricing(), res.pricing);
      invalidateBilling(qc);
      // Migrating prices changes every tenant's MRR.
      if (res.migratedTenants) invalidateTenantData(qc);
    },
    meta: { errorToast: false },
  });
}

/** Include/exclude a commercial feature for a plan. Optimistic with rollback. */
export function useSetPlanFeature() {
  const qc = useQueryClient();
  const key = billingKeys.pricing();
  return useMutation({
    mutationFn: ({ feature, plan, included }: { feature: string; plan: Plan; included: boolean }) =>
      api.put<Resource<PricingConfig>>(`/billing/plan-features/${feature}/plans/${plan}`, { included }).then((r) => r.data),
    onMutate: async ({ feature, plan, included }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<PricingConfig>(key);
      if (prev)
        qc.setQueryData<PricingConfig>(key, {
          ...prev,
          features: prev.features.map((f) =>
            f.key === feature ? { ...f, plans: included ? [...f.plans, plan] : f.plans.filter((p) => p !== plan) } : f,
          ),
        });
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSuccess: (config) => {
      qc.setQueryData(key, config);
      void qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

// ---------- Promo codes ----------
/** GET /billing/promos page: `meta.counts` gives every status tab's count. */
export type PromoPage = Paginated<PromoCode> & { meta: PaginationMeta & PromoListMeta };
export const PROMO_PER_PAGE = 25;

export const promoQueries = {
  list: (params: PromoListParams) =>
    queryOptions({
      queryKey: billingKeys.promoList(params),
      queryFn: ({ signal }) => api.get<PromoPage>('/billing/promos', { query: { ...params }, signal }),
    }),
  detail: (id: string) =>
    queryOptions({
      queryKey: billingKeys.promoDetail(id),
      queryFn: ({ signal }) => api.get<Resource<PromoCode>>(`/billing/promos/${id}`, { signal }).then((r) => r.data),
    }),
  redemptions: (id: string, page: number) =>
    queryOptions({
      queryKey: billingKeys.promoRedemptions(id, page),
      queryFn: ({ signal }) =>
        api.get<Paginated<PromoRedemption>>(`/billing/promos/${id}/redemptions`, { query: { page, perPage: 10 }, signal }),
    }),
  batches: (page: number) =>
    queryOptions({
      queryKey: billingKeys.promoBatches(page),
      queryFn: ({ signal }) =>
        api.get<Paginated<PromoBatch>>('/billing/promo-batches', { query: { page, perPage: PROMO_PER_PAGE }, signal }),
    }),
  batch: (id: string) =>
    queryOptions({
      queryKey: billingKeys.promoBatch(id),
      queryFn: ({ signal }) => api.get<Resource<PromoBatch>>(`/billing/promo-batches/${id}`, { signal }).then((r) => r.data),
    }),
};

export const usePromos = (params: PromoListParams, enabled = true) =>
  useQuery({ ...promoQueries.list(params), placeholderData: keepPreviousData, enabled });
export const usePromo = (id: string | null) => useQuery({ ...promoQueries.detail(id ?? ''), enabled: !!id });
export const usePromoRedemptions = (id: string, page: number) =>
  useQuery({ ...promoQueries.redemptions(id, page), placeholderData: keepPreviousData });
export const usePromoBatches = (page: number) => useQuery({ ...promoQueries.batches(page), placeholderData: keepPreviousData });
export const usePromoBatch = (id: string | null) => useQuery({ ...promoQueries.batch(id ?? ''), enabled: !!id });

/** Every promo view (lists, counts, details, batches) and the audit log. */
function invalidatePromos(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: billingKeys.promos() });
  void qc.invalidateQueries({ queryKey: ['audit'] });
}

/** Create or edit a code. 422s come back to the drawer, which shows them on their fields. */
export function useSavePromo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: null; input: PromoInput } | { id: string; input: PromoPatch }) =>
      (v.id === null
        ? api.post<Resource<PromoCode>>('/billing/promos', v.input)
        : api.patch<Resource<PromoCode>>(`/billing/promos/${v.id}`, v.input)
      ).then((r) => r.data),
    onSuccess: (p) => {
      qc.setQueryData(billingKeys.promoDetail(p.id), p);
      invalidatePromos(qc);
    },
    meta: { errorToast: false },
  });
}

export type PromoAction = 'pause' | 'resume' | 'archive';

/** Pause (no new redemptions; running discounts continue), resume, or archive (final) a code. */
export function useSetPromoState() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: PromoAction }) =>
      action === 'archive' ? api.delete(`/billing/promos/${id}`) : api.post(`/billing/promos/${id}/${action}`),
    onSuccess: () => invalidatePromos(qc),
  });
}

export function useCreatePromoBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PromoBatchInput) => api.post<Resource<PromoBatch>>('/billing/promo-batches', input).then((r) => r.data),
    onSuccess: (b) => {
      qc.setQueryData(billingKeys.promoBatch(b.id), b);
      invalidatePromos(qc);
    },
    meta: { errorToast: false },
  });
}

/** Pause, resume or archive a batch and all its codes. */
export function useSetPromoBatchState() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: PromoAction }) =>
      action === 'archive' ? api.delete(`/billing/promo-batches/${id}`) : api.post(`/billing/promo-batches/${id}/${action}`),
    onSuccess: () => invalidatePromos(qc),
  });
}

/** Saves a batch's codes with their status and who redeemed them as CSV (the export is audited). */
export const downloadPromoBatch = (batch: { id: string; prefix: string | null }) =>
  api.download(
    `/billing/promo-batches/${batch.id}/export`,
    undefined,
    batch.prefix ? `promo-codes-${batch.prefix}.csv` : 'promo-codes.csv',
  );

/** The code's recent audit entries (Billing entries naming it), for staff who can read the audit log. */
export const usePromoAudit = (code: string | undefined, enabled: boolean) =>
  useQuery({ ...auditQueries.list({ search: code ?? '', category: 'Billing', page: 1, perPage: 5 }), enabled: enabled && !!code });
