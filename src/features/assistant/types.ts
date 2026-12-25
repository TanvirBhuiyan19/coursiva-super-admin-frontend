// API resources for /assistant — the console side of the Coursiva Assistant (the AI support chat in the school dashboard).
// These types are the contract both backends (Laravel `Platform/Assistant`, Go `internal/modules/assistant`) must match.

/** Model tier: `fastest` = Claude Haiku 5.5 (default, lowest cost), `balanced` = Claude Sonnet 5.5. */
export const MODEL_TIERS = ['fastest', 'balanced'] as const;
export type ModelTier = (typeof MODEL_TIERS)[number];

/** Platform setting `assistant`. Missing keys fall back to the defaults below. */
export interface AssistantSettings {
  enabled: boolean;
  modelTier: ModelTier;
  /** Monthly spend cap in USD (0–100,000). When this month's recorded cost reaches it, schools get `available: false, reason: "budget"`. */
  monthlyBudgetUsd: number;
  /** Questions per member per hour (1–1,000). */
  memberHourlyLimit: number;
  /** Questions per school per day (1–1,000). */
  workspaceDailyLimit: number;
  /** Conversations older than this are deleted by the daily prune (7–365). */
  retentionDays: number;
  /** Read-only: the `anthropic` console connection is connected. Not connected → schools see the guide search only. */
  connected: boolean;
}

/** `PUT /assistant/settings` body (every editable field). */
export type AssistantSettingsInput = Omit<AssistantSettings, 'connected'>;

export const ASSISTANT_SETTINGS_DEFAULTS: AssistantSettingsInput = {
  enabled: true,
  modelTier: 'fastest',
  monthlyBudgetUsd: 50,
  memberHourlyLimit: 20,
  workspaceDailyLimit: 150,
  retentionDays: 90,
};

// ---------- Overview ----------
export interface AssistantOverviewParams {
  /** First day, `YYYY-MM-DD` (UTC). Default: 29 days before `to`. */
  from?: string;
  /** Last day, `YYYY-MM-DD` (UTC), inclusive. Default: today. */
  to?: string;
}

export interface AssistantTotals {
  /** User messages (questions asked). */
  questions: number;
  /** Conversations started in the range. */
  conversations: number;
  /** Distinct members who asked. */
  members: number;
  /** Distinct schools that asked. */
  schools: number;
  /** Conversations escalated to a support ticket. */
  escalations: number;
  /** 1 − escalated conversations / conversations (0–1); null without conversations. */
  deflectionRate: number | null;
  /** 👍 / (👍 + 👎) (0–1); null without ratings. */
  helpfulRate: number | null;
  /** Answers that ended in `[[no_answer]]` / answers (0–1); null without answers. */
  noAnswerRate: number | null;
  thumbsUp: number;
  thumbsDown: number;
  noAnswer: number;
  /** Model cost of the range, USD. */
  costUsd: number;
  /** cache_read / (input + cache_read + cache_write) tokens (0–1); null without usage. */
  cacheHitRatio: number | null;
  /** Model cost since the first of the current month (UTC), USD — independent of the range. */
  monthToDateCost: number;
  /** The monthly budget it is measured against (settings). */
  monthlyBudgetUsd: number;
}

export interface AssistantDay {
  /** `YYYY-MM-DD` (UTC). */
  date: string;
  questions: number;
  conversations: number;
  escalations: number;
  thumbsUp: number;
  thumbsDown: number;
  noAnswer: number;
  costUsd: number;
}

export interface AssistantOverview {
  from: string;
  to: string;
  totals: AssistantTotals;
  /** One row per day of the range, oldest first, zero-filled. */
  daily: AssistantDay[];
  /** Most cited articles in the range (from answer `sources`), max 8. */
  topArticles: { slug: string; title: string; citations: number }[];
  /** Dashboard screens questions were asked from, max 8. */
  topScreens: { screen: string; questions: number }[];
}

// ---------- Gaps ----------
export const GAP_KINDS = ['no_answer', 'down'] as const;
export type GapKind = (typeof GAP_KINDS)[number];

export const FEEDBACK_REASONS = ['wrong', 'unclear', 'incomplete', 'other'] as const;
export type FeedbackReason = (typeof FEEDBACK_REASONS)[number];

export interface AssistantGapParams {
  page?: number;
  perPage?: number;
  /** Omit for both kinds. */
  kind?: GapKind;
}

/** An answer the guide couldn't cover (`no_answer`) or a member rated 👎 (`down`). One row per assistant message. */
export interface AssistantGap {
  /** The assistant message id (`amg_…`). */
  id: string;
  /** `no_answer` wins when an unanswered reply was also rated 👎. */
  kind: GapKind;
  /** The member's question (the user message before this answer). */
  question: string;
  /** First 240 characters of the answer (marker stripped). */
  answerExcerpt: string;
  reason: FeedbackReason | null;
  note: string | null;
  tenantId: string;
  schoolName: string;
  /** Dashboard screen id the question was asked from. */
  screen: string | null;
  createdAt: string;
  conversationId: string;
}

// ---------- Transcript ----------
export interface AssistantConversation {
  id: string;
  title: string;
  status: 'open' | 'escalated';
  /** Support desk ticket the conversation was escalated to. */
  ticketId: string | null;
  ticketNumber: number | null;
  tenantId: string;
  schoolName: string;
  /** Member name snapshot. */
  memberName: string;
  screen: string | null;
  createdAt: string;
  lastMessageAt: string;
}

export interface AssistantTranscriptMessage {
  id: string;
  role: 'user' | 'assistant';
  /** User text, or the assistant's Markdown (marker stripped). */
  text: string;
  screen: string | null;
  sources: { slug: string; title: string }[];
  links: { label: string; path: string }[];
  /** Tools the model called — names and success only, never results. */
  tools: { name: string; ok: boolean }[];
  model: string | null;
  feedback: 'up' | 'down' | null;
  feedbackReason: FeedbackReason | null;
  feedbackNote: string | null;
  /** False when the reply ended in `[[no_answer]]`; always true for user messages. */
  answered: boolean;
  /** Model cost of this reply in millionths of a USD (0 for user messages). */
  costMicros: number;
  createdAt: string;
}

export interface AssistantTranscript {
  conversation: AssistantConversation;
  /** Oldest first. */
  messages: AssistantTranscriptMessage[];
}

// ---------- Articles ----------
export const ARTICLE_STATUSES = ['draft', 'published', 'archived'] as const;
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];
/** Statuses an article can be saved with; `archived` is set by `DELETE` (restore by saving it as draft/published). */
export const EDITABLE_ARTICLE_STATUSES = ['draft', 'published'] as const;
export type EditableArticleStatus = (typeof EDITABLE_ARTICLE_STATUSES)[number];

/** Minimum plan an article's task needs (lowercase on the wire). */
export const ARTICLE_PLANS = ['launch', 'growth', 'scale'] as const;
export type ArticlePlan = (typeof ARTICLE_PLANS)[number];

/** School-dashboard screen ids (tenant-dashboard `src/app/screens.ts`). */
export const DASHBOARD_SCREENS = [
  'dashboard',
  'inbox',
  'analytics',
  'vidanalytics',
  'courses',
  'builder',
  'quizbuilder',
  'assignments',
  'reviews',
  'liveadmin',
  'media',
  'certs',
  'aistudio',
  'students',
  'groups',
  'forms',
  'community',
  'campaigns',
  'sms',
  'automations',
  'channels',
  'products',
  'bookings',
  'memberships',
  'orders',
  'coupons',
  'affiliates',
  'sitebuilder',
  'blog',
  'helpcentre',
  'seo',
  'branding',
  'translations',
  'mobileapp',
  'studentxp',
  'settings',
  'extensions',
  'integrations',
  'emailsettings',
  'payments',
  'billing',
  'domains',
  'audit',
  'account',
  'publicprofile',
] as const;
export type DashboardScreen = (typeof DASHBOARD_SCREENS)[number];

/** School-dashboard permission keys (tenant-dashboard `src/features/auth/permissions.ts`). */
export const DASHBOARD_PERMISSIONS = [
  'analytics.view',
  'courses.view',
  'courses.manage',
  'submissions.grade',
  'students.view',
  'students.manage',
  'community.view',
  'community.manage',
  'orders.view',
  'orders.refund',
  'sales.view',
  'sales.manage',
  'offers.manage',
  'marketing.view',
  'marketing.manage',
  'site.view',
  'site.manage',
  'site.code',
  'billing.view',
  'billing.manage',
  'team.view',
  'team.manage',
  'settings.view',
  'settings.manage',
  'audit.view',
] as const;
export type DashboardPermission = (typeof DASHBOARD_PERMISSIONS)[number];

/** Extension keys (tenant-dashboard `src/lib/domain.ts` EXTENSION_KEYS). */
export const DASHBOARD_EXTENSIONS = ['spaces', 'aff', 'rooms', 'ai', 'app', 'ads', 'i18n', 'api', 'drm', 'scorm', 'cred', 'exam'] as const;
export type DashboardExtension = (typeof DASHBOARD_EXTENSIONS)[number];

export interface AssistantArticleParams {
  page?: number;
  perPage?: number;
  /** Omit for draft + published (archived articles only show when asked for). */
  status?: ArticleStatus;
  /** Contains search over slug, title, summary and keywords. */
  q?: string;
}

/** Row in the article list (no body). */
export interface AssistantArticleRow {
  id: string;
  slug: string;
  title: string;
  summary: string;
  screens: string[];
  permission: string | null;
  plan: ArticlePlan | null;
  extension: string | null;
  keywords: string[];
  status: ArticleStatus;
  position: number;
  /** Staff member who last saved it in the console; null while it is still the seeded file version. */
  updatedBy: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssistantArticle extends AssistantArticleRow {
  /** Markdown, ≤ 20,000 characters. */
  body: string;
}

/** `POST /assistant/articles` body; `PATCH /assistant/articles/{id}` takes any subset. */
export interface AssistantArticleInput {
  slug: string;
  title: string;
  summary: string;
  screens: string[];
  permission: string | null;
  plan: ArticlePlan | null;
  extension: string | null;
  keywords: string[];
  status: EditableArticleStatus;
  body: string;
}

export type AssistantArticleUpdate = Partial<AssistantArticleInput>;
