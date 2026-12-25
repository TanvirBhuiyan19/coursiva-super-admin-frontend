import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { authKeys } from '@/features/auth/api';
import type { Branding } from '@/features/auth/types';
import { api } from '@/lib/api/client';
import { toCamel } from '@/lib/api/case';
import type { Resource } from '@/lib/api/types';
import type {
  BrandAsset,
  BrandAssetSlot,
  EmailTestResult,
  GoogleOneTapSetup,
  IntegrationSettings,
  PlatformSettings,
  ImageDelivery,
  ImageDeliveryUpdate,
  ImageDeliveryVerify,
  PaymentsSettings,
  PaymentsSettingsUpdate,
  PlatformSettingsUpdate,
  SettingKey,
  SettingsMeta,
  SettingsMetaWire,
  SettingsSection,
  TaxRegistrationInput,
  TaxSettings,
  TaxSettingsUpdate,
} from './types';

export const settingsKeys = {
  all: ['settings'] as const,
  platform: () => [...settingsKeys.all, 'platform'] as const,
  meta: () => [...settingsKeys.all, 'meta'] as const,
  integrations: () => [...settingsKeys.all, 'integrations'] as const,
  tax: () => [...settingsKeys.all, 'tax'] as const,
  googleOneTap: () => [...settingsKeys.all, 'google-one-tap'] as const,
  payments: () => [...settingsKeys.all, 'payments'] as const,
  imageDelivery: () => [...settingsKeys.all, 'image-delivery'] as const,
};

const invalidateAudit = (qc: QueryClient) => void qc.invalidateQueries({ queryKey: ['audit'] });

/**
 * Updates the cached public branding (sidebar logo, tab icon) from a settings response. Written directly instead of
 * refetched: `GET /platform/branding` is HTTP-cached for 5 minutes, so a refetch could return the old images.
 */
function patchBranding(qc: QueryClient, next: Pick<PlatformSettings, 'brandAssets'> & Partial<Pick<PlatformSettings, 'platformName'>>) {
  const url = (slot: BrandAssetSlot) => next.brandAssets.find((a) => a.slot === slot)?.url ?? null;
  qc.setQueryData<Branding>(authKeys.branding, (prev) =>
    prev
      ? {
          name: next.platformName ?? prev.name,
          logoUrl: url('logo'),
          logoDarkUrl: url('logo_dark'),
          faviconUrl: url('favicon'),
        }
      : prev,
  );
}

// ---------- Platform settings ----------
/** `enabled: false` for viewers without `platform.view` (the API would answer 403). */
export const usePlatformSettings = ({ enabled = true }: { enabled?: boolean } = {}) =>
  useQuery({
    enabled,
    queryKey: settingsKeys.platform(),
    queryFn: ({ signal }) => api.get<Resource<PlatformSettings>>('/settings', { signal }).then((r) => r.data),
  });

export function useUpdatePlatformSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: PlatformSettingsUpdate) => api.patch<Resource<PlatformSettings>>('/settings', patch).then((r) => r.data),
    onSuccess: (next) => onSettingsChanged(qc, next),
    meta: { errorToast: false },
  });
}

/** Everything a platform-settings change can affect elsewhere in the console. */
function onSettingsChanged(qc: QueryClient, next: PlatformSettings) {
  qc.setQueryData(settingsKeys.platform(), next);
  patchBranding(qc, next);
  invalidateAudit(qc);
  // The staff screen warns about accounts without 2FA based on the platform requirement; /auth/me carries the idle lock;
  // billing shows the trial length and dunning rules.
  void qc.invalidateQueries({ queryKey: ['staff'] });
  void qc.invalidateQueries({ queryKey: ['auth', 'me'] });
  void qc.invalidateQueries({ queryKey: ['billing'] });
  // The One Tap setup card lists the origins of `google_one_tap_hosts`.
  void qc.invalidateQueries({ queryKey: settingsKeys.googleOneTap() });
}

// ---------- Payments (which payment modes schools may use) ----------
export const usePaymentsSettings = () =>
  useQuery({
    queryKey: settingsKeys.payments(),
    queryFn: ({ signal }) => api.get<Resource<PaymentsSettings>>('/settings/payments', { signal }).then((r) => r.data),
  });

/** `PUT /settings/payments` (platform.manage + a recent password: a 423 is answered by the shell's prompt, then retried). */
export function useUpdatePaymentsSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PaymentsSettingsUpdate) => api.put<Resource<PaymentsSettings>>('/settings/payments', body).then((r) => r.data),
    onSuccess: (next) => {
      qc.setQueryData(settingsKeys.payments(), next);
      invalidateAudit(qc);
      // Every school's effective modes derive from this default (tenant drawer → Payments).
      void qc.invalidateQueries({ queryKey: ['tenants'] });
    },
    meta: { errorToast: false },
  });
}

// ---------- Image delivery (the image CDN for srcsets) ----------
export const useImageDelivery = () =>
  useQuery({
    queryKey: settingsKeys.imageDelivery(),
    queryFn: ({ signal }) => api.get<Resource<ImageDelivery>>('/settings/image-delivery', { signal }).then((r) => r.data),
  });

/** `PUT /settings/image-delivery` (platform.manage + a recent password: a 423 is answered by the shell's prompt, then retried). */
export function useUpdateImageDelivery() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ImageDeliveryUpdate) => api.put<Resource<ImageDelivery>>('/settings/image-delivery', body).then((r) => r.data),
    onSuccess: (next) => {
      qc.setQueryData(settingsKeys.imageDelivery(), next);
      invalidateAudit(qc);
    },
    meta: { errorToast: false },
  });
}

/** `POST /settings/image-delivery/verify`: the draft provider and host (or the saved ones). Never changes anything. */
export function useVerifyImageDelivery() {
  return useMutation({
    mutationFn: (body: ImageDeliveryUpdate) =>
      api.post<Resource<ImageDeliveryVerify>>('/settings/image-delivery/verify', body).then((r) => r.data),
    meta: { errorToast: false },
  });
}

/** `GET /settings/google-one-tap`: the origins to register with Google and whether learners see One Tap. */
export const useGoogleOneTapSetup = () =>
  useQuery({
    queryKey: settingsKeys.googleOneTap(),
    queryFn: ({ signal }) => api.get<Resource<GoogleOneTapSetup>>('/settings/google-one-tap', { signal }).then((r) => r.data),
  });

/** Shipped defaults and "where these values are read" — static per deploy. */
export const useSettingsMeta = () =>
  useQuery({
    queryKey: settingsKeys.meta(),
    queryFn: ({ signal }) =>
      api
        .get<Resource<SettingsMetaWire>>('/settings/meta', { signal })
        .then((r): SettingsMeta => ({ fields: r.data.fields.map((f) => ({ ...f, key: toCamel(f.key) as SettingKey })) })),
    staleTime: Infinity,
  });

export function useResetSettingsSection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (section: SettingsSection) =>
      api.post<Resource<PlatformSettings>>(`/settings/sections/${section}/reset`).then((r) => r.data),
    onSuccess: (next) => onSettingsChanged(qc, next),
  });
}

/** Brand assets live on the settings resource; uploads replace the cached list. Errors show inline. */
function useBrandAssetMutation<V>(request: (v: V) => Promise<Resource<BrandAsset[]>>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => request(v).then((r) => r.data),
    onSuccess: (brandAssets) => {
      qc.setQueryData<PlatformSettings>(settingsKeys.platform(), (prev) => (prev ? { ...prev, brandAssets } : prev));
      patchBranding(qc, { brandAssets });
      invalidateAudit(qc);
    },
    meta: { errorToast: false },
  });
}

export const useUploadBrandAsset = () =>
  useBrandAssetMutation<{ slot: BrandAssetSlot; file: File }>(({ slot, file }) => {
    const body = new FormData();
    body.append('file', file);
    return api.post(`/settings/brand-assets/${slot}`, body);
  });

export const useRemoveBrandAsset = () => useBrandAssetMutation<BrandAssetSlot>((slot) => api.delete(`/settings/brand-assets/${slot}`));

export function useSendTestEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<Resource<EmailTestResult>>('/settings/email/test').then((r) => r.data),
    onSuccess: () => invalidateAudit(qc),
  });
}

// ---------- Integration marketplace ----------
export const useIntegrationSettings = () =>
  useQuery({
    queryKey: settingsKeys.integrations(),
    queryFn: ({ signal }) => api.get<Resource<IntegrationSettings>>('/settings/integrations', { signal }).then((r) => r.data),
  });

/** Optimistically patches the cached integration settings, rolling back on failure. */
function useOptimisticIntegrations<V>(
  request: (v: V) => Promise<Resource<IntegrationSettings>>,
  apply: (d: IntegrationSettings, v: V) => IntegrationSettings,
) {
  const qc = useQueryClient();
  const key = settingsKeys.integrations();
  return useMutation({
    mutationFn: (v: V) => request(v).then((r) => r.data),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<IntegrationSettings>(key);
      if (prev) qc.setQueryData(key, apply(prev, v));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSuccess: (next) => {
      qc.setQueryData(key, next);
      invalidateAudit(qc);
    },
  });
}

export const useAddToRoadmap = () =>
  useOptimisticIntegrations<string>(
    (id) => api.post(`/settings/integrations/requests/${id}/roadmap`),
    (d, id) => ({ ...d, requests: d.requests.map((r) => (r.id === id ? { ...r, onRoadmap: true } : r)) }),
  );

// ---------- Tax & invoicing ----------
export const useTaxSettings = () =>
  useQuery({
    queryKey: settingsKeys.tax(),
    queryFn: ({ signal }) => api.get<Resource<TaxSettings>>('/settings/tax', { signal }).then((r) => r.data),
  });

/** Toggles (Stripe Tax, tax-inclusive) apply optimistically; numbering errors show inline (errorToast off). */
export function useUpdateTaxSettings() {
  const qc = useQueryClient();
  const key = settingsKeys.tax();
  return useMutation({
    mutationFn: (patch: TaxSettingsUpdate) => api.patch<Resource<TaxSettings>>('/settings/tax', patch).then((r) => r.data),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<TaxSettings>(key);
      if (prev && (patch.stripeTax !== undefined || patch.taxInclusive !== undefined)) qc.setQueryData(key, { ...prev, ...patch });
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSuccess: (next) => {
      qc.setQueryData(key, next);
      invalidateAudit(qc);
    },
    meta: { errorToast: false },
  });
}

export function useRemoveTaxRegion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/settings/tax/regions/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: settingsKeys.tax() });
      invalidateAudit(qc);
    },
  });
}

/** Adds a Stripe tax registration (step-up: the client asks for the password on 423). */
export function useAddTaxRegistration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TaxRegistrationInput) => api.post<Resource<TaxSettings>>('/settings/tax/regions', input).then((r) => r.data),
    onSuccess: (data) => {
      qc.setQueryData(settingsKeys.tax(), data);
      invalidateAudit(qc);
    },
  });
}

// ---------- Billing documents ----------
export type DocumentPreviewKind = 'invoice' | 'credit_note';

/** Saves a sample invoice or credit note PDF drawn with the saved brand, legal and document settings. */
export const downloadDocumentPreview = (kind: DocumentPreviewKind) =>
  api.download('/settings/documents/preview', { kind }, kind === 'invoice' ? 'invoice-preview.pdf' : 'credit-note-preview.pdf');
