import { defineSpec, noContent, paginated, ref, resource, type ParamDef } from '@/openapi/dsl';
import { ARTICLE_STATUSES, GAP_KINDS } from './types';

const articleId: Record<string, ParamDef> = { id: { type: 'string', description: 'Article id, e.g. `aar_refundanorder`.' } };
const page: Record<string, ParamDef> = {
  page: { type: 'integer', description: 'Page number (1-based).' },
  per_page: { type: 'integer', description: 'Items per page (max 100, default 25).' },
};

export const spec = defineSpec({
  tag: 'Assistant',
  description:
    'Coursiva Assistant (AI support chat in school dashboards): settings, usage overview, the content-gap worklist, staff transcripts and the guide articles it answers from. See docs/api/assistant.md.',
  endpoints: [
    {
      method: 'GET',
      path: '/assistant/settings',
      summary: 'Assistant settings and the Anthropic connection state',
      description:
        'Missing keys of the platform setting `assistant` come back as their defaults. `connected` is read-only (the `anthropic` console connection).',
      auth: 'support.view',
      response: resource(ref('AssistantSettings')),
    },
    {
      method: 'PUT',
      path: '/assistant/settings',
      summary: 'Save the assistant settings',
      description:
        'All fields required. `model_tier` ∈ `fastest|balanced`; `monthly_budget_usd` 0–100,000; `member_hourly_limit` and `workspace_daily_limit` integers 1–1,000; `retention_days` integer 7–365.',
      auth: 'support.manage',
      body: ref('AssistantSettingsInput'),
      response: resource(ref('AssistantSettings')),
      audit: { text: 'Updated AI assistant settings: {changes}', category: 'Assistant' },
      example: {
        body: {
          enabled: true,
          model_tier: 'fastest',
          monthly_budget_usd: 50,
          member_hourly_limit: 20,
          workspace_daily_limit: 150,
          retention_days: 90,
        },
      },
    },
    {
      method: 'GET',
      path: '/assistant/overview',
      summary: 'Usage, quality and cost for a date range',
      description:
        'Rates are fractions 0–1 (null without a denominator). `month_to_date_cost` is this calendar month (UTC) whatever the range. `daily` is zero-filled, oldest first.',
      auth: 'support.view',
      query: {
        from: { type: 'string', description: 'First day `YYYY-MM-DD` (UTC). Default: 29 days before `to`.' },
        to: { type: 'string', description: 'Last day `YYYY-MM-DD` (UTC), inclusive. Default: today. Range at most 366 days.' },
      },
      response: resource(ref('AssistantOverview')),
      errors: [422],
    },
    {
      method: 'GET',
      path: '/assistant/gaps',
      summary: 'Content gaps: unanswered questions and 👎 answers',
      description: 'One row per assistant message that ended in `[[no_answer]]` or was rated 👎, newest first.',
      auth: 'support.view',
      query: { ...page, kind: { type: 'string', enum: GAP_KINDS, description: 'Only this kind (default: both).' } },
      response: paginated(ref('AssistantGap')),
      errors: [422],
      example: { query: { kind: 'no_answer', per_page: 5 } },
    },
    {
      method: 'GET',
      path: '/assistant/conversations/{id}',
      summary: 'A school member’s conversation, for staff',
      description: 'Every read is audited. Tool results are never stored — `tools` lists names only.',
      auth: 'support.view',
      path_params: { id: { type: 'string', description: 'Conversation id, e.g. `acv_h1`.' } },
      response: resource(ref('AssistantTranscript')),
      errors: [404],
      audit: { text: 'Viewed assistant conversation {id} ({school})', category: 'Assistant' },
      example: { params: { id: 'acv_h1' } },
    },
    {
      method: 'GET',
      path: '/assistant/articles',
      summary: 'Guide articles',
      description:
        'Ordered by `position`. Without `status`, archived articles are left out. `q` searches slug, title, summary and keywords.',
      auth: 'support.view',
      query: {
        ...page,
        status: { type: 'string', enum: ARTICLE_STATUSES, description: 'Only this status (default: draft + published).' },
        q: { type: 'string', description: 'Case-insensitive contains search.' },
      },
      response: paginated(ref('AssistantArticleRow')),
      errors: [422],
      example: { query: { q: 'refund' } },
    },
    {
      method: 'POST',
      path: '/assistant/articles',
      summary: 'Create a guide article',
      description:
        'Validation: `slug` kebab-case ≤ 80 and unique; `title` 3–120; `summary` 1–160; `screens` ≥ 1 known dashboard screen id; `permission` a dashboard permission key or null; `plan` launch|growth|scale or null; `extension` a known extension key or null; `keywords` ≤ 20 × ≤ 40 chars; `status` draft|published; `body` Markdown 1–20,000. Saving busts the assistant’s guide-catalogue cache.',
      auth: 'support.manage',
      body: ref('AssistantArticleInput'),
      response: resource(ref('AssistantArticle'), 201),
      audit: { text: 'Created assistant article “{slug}” ({status})', category: 'Assistant' },
      example: {
        body: {
          slug: 'issue-a-certificate',
          title: 'Issue a certificate',
          summary: 'Award a certificate by hand.',
          screens: ['certs'],
          permission: 'courses.manage',
          plan: null,
          extension: null,
          keywords: ['certificate'],
          status: 'draft',
          body: 'Open **Certificates** and choose **Issue**.',
        },
      },
    },
    {
      method: 'GET',
      path: '/assistant/articles/{id}',
      summary: 'One guide article with its body',
      auth: 'support.view',
      path_params: articleId,
      response: resource(ref('AssistantArticle')),
      errors: [404],
      example: { params: { id: 'aar_refundanorder' } },
    },
    {
      method: 'PATCH',
      path: '/assistant/articles/{id}',
      summary: 'Update a guide article',
      description:
        'Any subset of the create fields, same rules (applied to the merged article). Sending `status` on an archived article restores it. Saving busts the guide-catalogue cache.',
      auth: 'support.manage',
      path_params: articleId,
      body: ref('AssistantArticleUpdate'),
      response: resource(ref('AssistantArticle')),
      errors: [404],
      audit: { text: 'Updated assistant article “{slug}” ({from} → {to})', category: 'Assistant' },
      example: { params: { id: 'aar_refundanorder' }, body: { summary: 'Refund all or part of an order.' } },
    },
    {
      method: 'DELETE',
      path: '/assistant/articles/{id}',
      summary: 'Archive a guide article',
      description: 'Soft delete: the article becomes `archived` (the assistant stops reading it; it stays restorable). Idempotent.',
      auth: 'support.manage',
      path_params: articleId,
      response: noContent(),
      errors: [404],
      audit: { text: 'Archived assistant article “{slug}”', category: 'Assistant' },
      example: { params: { id: 'aar_createacoupon' } },
    },
  ],
});
