// Legal documents (docs/api/legal.md): coursiva.com's own documents (scope `platform`) and the school templates
// (scope `template`), versioned, written with {{variables}} that resolve from real settings and the legal profile.

export const LEGAL_SCOPES = ['platform', 'template'] as const;
export type LegalScope = (typeof LEGAL_SCOPES)[number];

export const VARIABLE_KINDS = ['text', 'email', 'url', 'date', 'number', 'table'] as const;
export type LegalVariableKind = (typeof VARIABLE_KINDS)[number];

export const VERSION_STATES = ['live', 'scheduled', 'archived'] as const;
export type LegalVersionState = (typeof VERSION_STATES)[number];

/** One section of a document: a stable anchor id, a heading, an optional "In short" line and a Markdown body. */
export interface LegalSection {
  /** Anchor slug, generated from the heading on save and kept across versions (blank for a new section). */
  id: string;
  heading: string;
  /** Plain-English "In short" summary ('' when none). */
  summary: string;
  /** Markdown (GFM) with {{variables}}. */
  body: string;
}

/** A section as the public pages show it. */
export interface LegalRenderedSection {
  id: string;
  heading: string;
  summary: string | null;
  /** Sanitised HTML; variables as `<span data-legal-var>` (missing ones carry `data-legal-missing`), tables in `.legal-table`. */
  html: string;
  /** Plain-text fallback. */
  text: string;
}

/** A version in a document's history. */
export interface LegalVersionSummary {
  /** "3" (platform and template numbers are refs too; templates use "t3"). */
  ref: string;
  number: number;
  source: 'platform' | 'template' | 'custom';
  title: string;
  effectiveAt: string | null;
  publishedAt: string | null;
  changeSummary: string | null;
  material: boolean;
  authorName: string | null;
  state: LegalVersionState;
}

/** One version with its raw sections (a draft has number 0 and status `draft`; the built-in text is version 1). */
export interface LegalVersion {
  id: string;
  number: number;
  ref: string;
  status: 'draft' | 'published';
  title: string;
  sections: LegalSection[];
  changeSummary: string | null;
  material: boolean;
  notifyStudents: boolean;
  requireReacceptance: boolean;
  basedOnTemplate: number | null;
  effectiveAt: string | null;
  publishedAt: string | null;
  authorName: string | null;
  builtIn: boolean;
  updatedAt: string | null;
}

/** A draft's line in the documents list. */
export interface LegalDraftSummary {
  updatedAt: string | null;
  authorName: string | null;
}

/** A document's row in the console's lists (`GET /legal/documents`). */
export interface LegalDocStatus {
  scope: LegalScope;
  key: string;
  title: string;
  /** Public path: coursiva.com's `/legal/terms`, or the student site's `/terms`. */
  path: string;
  /** Governance agreement family a material change re-opens (`tos`, `dpa`, `aup`, `student_terms`). */
  family: string | null;
  required: boolean;
  live: LegalVersionSummary | null;
  upcoming: LegalVersionSummary | null;
  draft: LegalDraftSummary | null;
  /** Published versions (the built-in text counts as one). */
  versions: number;
  /** Variables the live version uses that nothing provides. */
  missing: string[];
}

/** The editor payload (`GET /legal/documents/{scope}/{key}`). `draft` is the full draft here. */
export interface LegalDocDetail extends Omit<LegalDocStatus, 'draft'> {
  draft: LegalVersion | null;
  liveVersion: LegalVersion | null;
  history: LegalVersionSummary[];
  /** Variables the draft uses that nothing provides. */
  draftMissing: string[];
}

/** A generated table (subprocessors, cookies, retention). Cells may hold {{tokens}}. */
export interface LegalTable {
  caption: string;
  columns: string[];
  rows: string[][];
  empty: string;
}

/** A registry entry with its current value in a scope (`GET /legal/variables`). */
export interface LegalVariable {
  key: string;
  label: string;
  group: string;
  kind: LegalVariableKind;
  description: string;
  /** Where the value comes from: "Legal profile", "Settings → Legal", "On publish", or the binding (`profile`, `computed`, `setting:x`). */
  source: string;
  /** Set in the legal profile card. */
  editable: boolean;
  /** The console setting it comes from (`legal_company_name`), edited in Settings. */
  setting: string | null;
  value: string | null;
  missing: boolean;
  /** Used when nothing is set (not flagged). */
  default: string | null;
  /** Shown on public pages while the value is missing. */
  fallback: string | null;
  table?: LegalTable;
}

/** `POST /legal/preview`: the rendered draft and the variables it uses. */
export interface LegalPreview {
  title: string;
  sections: LegalRenderedSection[];
  variables: LegalVariable[];
  /** Tokens that aren't variables of this scope (render as nothing). */
  unknown: string[];
}

/** A rendered document as the public sites show it. */
export interface LegalPublicDocument {
  key: string;
  slug: string;
  path: string;
  title: string;
  description: string;
  version: { ref: string; number: number; label: string };
  effectiveAt: string | null;
  lastUpdated: string | null;
  updatedAt: string | null;
  source: 'platform' | 'template' | 'custom';
  isLive: boolean;
  sections: LegalRenderedSection[];
  upcoming: { ref: string; effectiveAt: string | null; changeSummary: string | null } | null;
}

/** `GET /legal/documents/{scope}/{key}/versions/{number}`. */
export interface LegalVersionView extends LegalVersion {
  rendered: LegalPublicDocument;
}

/**
 * `GET /legal/profile`. `values` is keyed by variable key (`company.country`): the client restores the snake_case keys
 * after the wire conversion (see api.ts).
 */
export interface LegalProfile {
  values: Record<string, string>;
  /** The editable details (source `profile`) with their resolved values. */
  fields: LegalVariable[];
}

/** A coursiva.com signup's acceptance of a document version (`GET /legal/acceptances`). */
export interface LegalAcceptance {
  id: string;
  docKey: string;
  versionNumber: number;
  accountId: string | null;
  accountEmail: string | null;
  tenantId: string | null;
  context: 'signup' | 'reaccept';
  /** A hashed IP was stored (never the IP itself). */
  ipRecorded: boolean;
  acceptedAt: string;
}

export interface LegalDraftInput {
  title: string;
  sections: LegalSection[];
}

export interface LegalPublishInput {
  changeSummary: string;
  material: boolean;
  /** ISO time in the future (≤ 1 year), or null for now. */
  effectiveAt: string | null;
}

export interface LegalPreviewInput extends LegalDraftInput {
  scope: LegalScope;
  key: string;
}

export interface LegalProfileInput {
  /** Variable key → value; '' or null clears it. */
  values: Record<string, string | null>;
}
