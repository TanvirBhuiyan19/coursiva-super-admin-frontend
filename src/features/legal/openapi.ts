import { arrayOf, defineSpec, paginated, ref, resource, type ParamDef } from '@/openapi/dsl';
import { LEGAL_SCOPES } from './types';

const doc: Record<string, ParamDef> = {
  scope: { type: 'string', enum: LEGAL_SCOPES, description: '`platform` (coursiva.com) or `template` (school templates).' },
  key: { type: 'string', description: 'Document key, e.g. `terms`, `privacy`, `acceptable-use`.' },
};
const section = ref('LegalSection');
const draftBody = {
  type: 'object',
  required: ['title', 'sections'],
  properties: { title: { type: 'string' }, sections: arrayOf(section) },
};
const sampleDraft = {
  title: 'Terms of Service',
  sections: [{ id: 'about', heading: 'About these terms', summary: '', body: 'These terms are between you and {{company.legal_name}}.' }],
};

export const spec = defineSpec({
  tag: 'Legal',
  description:
    'Legal documents: coursiva.com’s documents (scope `platform`) and the school templates (scope `template`) — versioned, written with {{variables}} that resolve from the legal profile and console settings (backend-golang/docs/legal-pages.md).',
  endpoints: [
    {
      method: 'GET',
      path: '/legal/documents',
      summary: 'Legal documents',
      description: 'Every platform document and school template with its live, scheduled and draft state.',
      auth: 'governance.view',
      response: resource(arrayOf(ref('LegalDocStatus'))),
    },
    {
      method: 'GET',
      path: '/legal/documents/{scope}/{key}',
      summary: 'Legal document (editor payload)',
      description: 'The draft (full), the live version, the history (the built-in text is version 1) and the variables nothing provides.',
      auth: 'governance.view',
      path_params: doc,
      response: resource(ref('LegalDocDetail')),
      errors: [404],
      example: { params: { scope: 'platform', key: 'terms' } },
    },
    {
      method: 'GET',
      path: '/legal/documents/{scope}/{key}/versions/{number}',
      summary: 'Legal document version',
      description: 'A published version with its raw sections and its rendering (today’s variable values).',
      auth: 'governance.view',
      path_params: { ...doc, number: { type: 'integer', description: 'Version number (1 = the built-in text).' } },
      response: resource(ref('LegalVersionView')),
      errors: [404],
      example: { params: { scope: 'platform', key: 'terms', number: '1' } },
    },
    {
      method: 'PUT',
      path: '/legal/documents/{scope}/{key}/draft',
      summary: 'Save legal draft',
      description:
        'Creates or replaces the draft (one per document); section anchors are generated from headings and kept. Saving never changes the public page. 422 per field: `title`, `sections`, `sections.N.heading|summary|body`.',
      auth: 'governance.manage',
      path_params: doc,
      body: draftBody,
      response: resource(ref('LegalDocDetail')),
      errors: [404, 422],
      example: { params: { scope: 'platform', key: 'imprint' }, body: sampleDraft },
    },
    {
      method: 'DELETE',
      path: '/legal/documents/{scope}/{key}/draft',
      summary: 'Discard legal draft',
      auth: 'governance.manage',
      path_params: doc,
      response: resource(ref('LegalDocDetail')),
      errors: [404],
      audit: { text: 'Discarded the draft of {document}', category: 'Tenants' },
      example: { params: { scope: 'platform', key: 'privacy' } },
    },
    {
      method: 'POST',
      path: '/legal/documents/{scope}/{key}/publish',
      summary: 'Publish legal draft',
      description:
        'The draft becomes the next numbered version, effective now or at `effective_at` (≤ 1 year ahead). A material change queues the owners’ notice and, for terms / dpa / acceptable-use / template terms, re-opens the governance agreement. 422 while another version is scheduled or without a draft.',
      auth: 'governance.manage',
      path_params: doc,
      body: {
        type: 'object',
        required: ['changeSummary'],
        properties: {
          changeSummary: { type: 'string', maxLength: 500 },
          material: { type: 'boolean' },
          effectiveAt: { type: ['string', 'null'], format: 'date-time' },
        },
      },
      response: resource(ref('LegalDocDetail')),
      errors: [404, 422],
      audit: { text: 'Published {document} version {n} (a material|minor change, effective now|{date})', category: 'Tenants' },
      example: {
        params: { scope: 'platform', key: 'privacy' },
        body: { changeSummary: 'Names our DPO.', material: false, effectiveAt: null },
      },
    },
    {
      method: 'DELETE',
      path: '/legal/documents/{scope}/{key}/scheduled',
      summary: 'Cancel scheduled legal version',
      description: 'The scheduled version becomes the draft again (422 while a draft exists or nothing is scheduled).',
      auth: 'governance.manage',
      path_params: doc,
      response: resource(ref('LegalDocDetail')),
      errors: [404, 422],
      audit: { text: 'Cancelled the scheduled version of {document}', category: 'Tenants' },
      example: { params: { scope: 'platform', key: 'terms' } },
    },
    {
      method: 'POST',
      path: '/legal/preview',
      summary: 'Preview legal draft',
      description: 'Renders an unsaved draft with today’s values (templates: a sample school) and lists the variables it uses.',
      auth: 'governance.view',
      body: {
        type: 'object',
        required: ['scope'],
        properties: {
          scope: { type: 'string', enum: LEGAL_SCOPES },
          key: { type: 'string' },
          title: { type: 'string' },
          sections: arrayOf(section),
        },
      },
      response: resource(ref('LegalPreview')),
      example: { body: { scope: 'platform', key: 'imprint', ...sampleDraft } },
    },
    {
      method: 'GET',
      path: '/legal/variables',
      summary: 'Legal variables',
      description: 'The registry with each variable’s current value, source, default and fallback in a scope.',
      auth: 'governance.view',
      query: { scope: { type: 'string', enum: LEGAL_SCOPES, description: 'Default `platform`.' } },
      response: resource(arrayOf(ref('LegalVariable'))),
      example: { query: { scope: 'template' } },
    },
    {
      method: 'GET',
      path: '/legal/profile',
      summary: 'Legal profile',
      description: '`values` is keyed by variable key (data as keys: clients restore them after case conversion).',
      auth: 'governance.view',
      response: resource(ref('LegalProfile')),
    },
    {
      method: 'PUT',
      path: '/legal/profile',
      summary: 'Update legal profile',
      description:
        'Only `profile` variables; ≤ 500 characters, emails and numbers checked (422 `values.<key>`). A blank value clears it. Pages show the new details at once (no new version).',
      auth: 'governance.manage',
      body: {
        type: 'object',
        required: ['values'],
        properties: { values: { type: 'object', additionalProperties: { type: ['string', 'null'] } } },
      },
      response: resource(ref('LegalProfile')),
      audit: { text: 'Updated the legal profile', category: 'Tenants' },
      example: { body: { values: { 'company.country': 'United States' } } },
    },
    {
      method: 'GET',
      path: '/legal/acceptances',
      summary: 'Signup acceptance records',
      description: 'Which document versions each coursiva.com signup accepted, newest first. IPs are stored hashed only.',
      auth: 'governance.view',
      query: {
        doc_key: { type: 'string', description: 'Only this document.' },
        page: { type: 'integer', description: 'Page number (1-based).' },
        per_page: { type: 'integer', description: 'Items per page (max 100, default 25).' },
        search: { type: 'string', description: 'The account’s email contains.' },
      },
      response: paginated(ref('LegalAcceptance')),
      example: { query: { doc_key: 'terms' } },
    },
  ],
});
