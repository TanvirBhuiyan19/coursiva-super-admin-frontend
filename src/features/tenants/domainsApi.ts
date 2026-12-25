// A school's addresses in the console (docs/api/tenants.md → Domains): the Owner's Domains page overview and activity,
// and per-address staff actions (check now, reissue the certificate, remove with a reason).
import { infiniteQueryOptions, queryOptions, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { Resource } from '@/lib/api/types';
import { invalidateTenantData, tenantKeys } from './api';
import type { RemoveTenantDomainInput, TenantDomainActivity, TenantDomainAddress, TenantDomains } from './types';

export const tenantDomainKeys = {
  all: (id: string) => [...tenantKeys.detail(id), 'domains'] as const,
  activity: (id: string, domain: string) => [...tenantDomainKeys.all(id), 'activity', domain] as const,
};

const base = (id: string) => `/tenants/${encodeURIComponent(id)}/domains`;

export const tenantDomainQueries = {
  overview: (id: string) =>
    queryOptions({
      queryKey: tenantDomainKeys.all(id),
      queryFn: ({ signal }) => api.get<Resource<TenantDomains>>(base(id), { signal }).then((r) => r.data),
    }),
  activity: (id: string, domain: string) =>
    infiniteQueryOptions({
      queryKey: tenantDomainKeys.activity(id, domain),
      initialPageParam: '',
      queryFn: ({ signal, pageParam }) =>
        api.get<TenantDomainActivity>(`${base(id)}/${encodeURIComponent(domain)}/activity`, {
          signal,
          query: pageParam ? { cursor: pageParam } : {},
        }),
      getNextPageParam: (last) => last.meta.nextCursor ?? undefined,
    }),
};

export const useTenantDomains = (id: string) => useQuery({ ...tenantDomainQueries.overview(id), enabled: !!id });

export const useTenantDomainActivity = (id: string, domain: string, enabled: boolean) =>
  useInfiniteQuery({ ...tenantDomainQueries.activity(id, domain), enabled });

function useAddressMutation<V, R>(id: string, run: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: tenantDomainKeys.all(id) });
      invalidateTenantData(qc, id);
    },
  });
}

/** `POST /tenants/{id}/domains/addresses/{address}/check` (tenants.manage): staff "check now". */
export const useCheckTenantAddress = (id: string) =>
  useAddressMutation(id, (address: string) =>
    api.post<Resource<TenantDomainAddress>>(`${base(id)}/addresses/${encodeURIComponent(address)}/check`).then((r) => r.data),
  );

/** `POST /tenants/{id}/domains/addresses/{address}/ssl` (tenants.manage): reissue that address's certificate. */
export const useReissueTenantAddress = (id: string) =>
  useAddressMutation(id, (address: string) =>
    api.post<Resource<TenantDomainAddress>>(`${base(id)}/addresses/${encodeURIComponent(address)}/ssl`).then((r) => r.data),
  );

/** `DELETE /tenants/{id}/domains/addresses/{address}` { reason } (tenants.manage + recent password): the Owner is emailed. */
export const useRemoveTenantAddress = (id: string) =>
  useAddressMutation(id, ({ address, reason }: { address: string } & RemoveTenantDomainInput) =>
    api.delete(`${base(id)}/addresses/${encodeURIComponent(address)}`, { body: { reason } satisfies RemoveTenantDomainInput }),
  );
