// API resources for /governance/*. These types are the contract the Laravel governance controllers must match.
import type { Plan, Region } from '@/lib/domain';

// ---------- Compliance & privacy ----------
export const DSAR_TYPES = ['Access', 'Deletion', 'Portability'] as const;
export type DsarType = (typeof DSAR_TYPES)[number];

/** Data subject request (GDPR Art. 15 / 17 / 20). */
export interface Dsar {
  id: string;
  requester: string;
  tenantId: string;
  tenantName: string;
  type: DsarType;
  receivedAt: string;
  /** Statutory deadline (30 days after receipt). */
  dueAt: string;
  /** Set when fulfilled — for a Deletion request this is when the data was erased. */
  fulfilledAt: string | null;
}

export type DsarStatus = 'open' | 'fulfilled';

export interface ComplianceSummary {
  openDsars: number;
  overdueDsars: number;
  /** Deadline of the most urgent open request, or null when nothing is open. */
  nearestDueAt: string | null;
  subProcessors: number;
  /** Tenants that accepted the live Data Processing Agreement. */
  dpasSigned: number;
  tenants: number;
}

export const RETENTION_PERIODS = ['30 days', '90 days', '1 year', '3 years', '7 years', '10 years'] as const;
export type RetentionPeriod = (typeof RETENTION_PERIODS)[number];

export interface RetentionSetting {
  /** Stable data-class key, e.g. `deleted_students`. */
  key: string;
  label: string;
  period: RetentionPeriod;
  defaultPeriod: RetentionPeriod;
  /** The shortest period the law allows (payment records: 3 years), or null. */
  minPeriod: RetentionPeriod | null;
  /** The rule's latest nightly run, and the records it changed in the day up to it. */
  lastRunAt: string | null;
  lastAffected: number;
}

/** GET /governance/retention/{key}/preview?period=: what that period would affect now. */
export interface RetentionPreview {
  key: string;
  period: RetentionPeriod;
  affected: number;
}

export interface SubProcessor {
  id: string;
  name: string;
  purpose: string;
  location: string;
}

// ---------- Trust & moderation ----------
export const SEVERITIES = ['High', 'Medium', 'Low'] as const;
export type Severity = (typeof SEVERITIES)[number];

/** `limited` is interim (hidden while the tenant responds); `removed` is an upheld violation (a strike). */
export const DECISIONS = ['removed', 'limited', 'kept'] as const;
export type ModerationDecision = (typeof DECISIONS)[number];

export interface ModerationReport {
  id: string;
  kind: string;
  tenantId: string;
  tenantName: string;
  /** Where on the tenant the content lives, e.g. "Course · “Pasta Masterclass”". */
  location: string;
  detail: string;
  source: string;
  severity: Severity;
  receivedAt: string;
  decision: ModerationDecision | null;
  decidedAt: string | null;
  decidedBy: string | null;
  /** Intake category (null on reports filed before intake existed). */
  category: ReportCategory | null;
  /** The reported item in the school's database; null when the report names only a URL. */
  contentType: ReportContentType | null;
  contentId: string | null;
  /** Who reported it (console only — never shown to the school); null for anonymous reports. */
  reporter: { name: string | null; email: string } | null;
  /** False for learner posts and the school's own reports: removing them is no strike. */
  countsAsStrike: boolean;
  /** What the decision did in the school: hidden, the item no longer exists, or restored after "kept". */
  enforcement: 'hidden' | 'not_found' | 'restored' | null;
  /** When the reporter was emailed the final outcome. */
  reporterNotifiedAt: string | null;
  /** How many people reported the item: later reports about it are merged into this one (severity only rises). */
  reporterCount?: number;
  /** Response deadline: received + 24h (High), 72h (Medium) or 7 days (Low). */
  dueAt: string;
  /** Still open past `dueAt`. */
  overdue: boolean;
  /** The reported item's canonical path on the school's site, e.g. `/courses/intro`. */
  contentPath: string | null;
  /** The statement of reasons for a removal or limit; the school reads it in its notice. */
  reason: string | null;
  /** The staff member reviewing it. */
  assignee: { id: string; name: string; assignedAt: string | null } | null;
}

/** `GET /governance/reports/{id}` — the report with everything needed to decide it (console only). */
export interface ModerationReportDetail extends ModerationReport {
  /** The reported page on the school's site. */
  siteUrl: string | null;
  /** The reported item as it is now in the school; null when the report names only a URL. */
  content: ReportedContent | null;
  reporters: ReportReporter[];
  school: ReportSchool;
  /** Other reports on the school: about the same item first. */
  related: RelatedReport[];
  /** The policy notice the school received for this report, with its appeal. */
  notice: ReportNotice | null;
  /** Internal notes between platform staff. */
  notes: ReportNote[];
  timeline: ReportEvent[];
}

export interface ReportedContent {
  type: ReportContentType;
  id: string;
  path: string | null;
  /** Found in the school's database (false: deleted, or `unavailable`). */
  exists: boolean;
  /** The school's database couldn't be read. */
  unavailable: boolean;
  title: string | null;
  /** Up to 600 characters of the item's text; always null for a child-safety report. */
  excerpt: string | null;
  status: string | null;
  author: { name: string; email: string | null } | null;
  createdAt: string | null;
}

export interface ReportReporter {
  name: string | null;
  email: string | null;
  source: string;
  category: string;
  receivedAt: string | null;
  /** The reporter confirmed their email (only then do they hear the outcome). */
  confirmedAt: string | null;
  notifiedAt: string | null;
  /** This reporter's track record across every report: how many, and how many were upheld. */
  history: { reports: number; upheld: number };
}

export interface ReportSchool {
  id: string;
  name: string;
  slug: string;
  plan: string;
  state: string;
  strikes: number;
  strikeLimit: number;
  publishingSuspended: boolean;
  openReports: number;
  totalReports: number;
  upheldReports: number;
}

export interface RelatedReport {
  id: string;
  kind: string;
  category: ReportCategory | null;
  severity: Severity;
  decision: ModerationDecision | null;
  receivedAt: string | null;
  location: string;
  sameContent: boolean;
}

export interface ReportNotice {
  id: string;
  kind: string;
  where: string;
  detail: string;
  issuedAt: string | null;
  appealedAt: string | null;
  appealText: string | null;
  appealedBy: string | null;
}

export interface ReportNote {
  id: string;
  authorName: string;
  body: string;
  createdAt: string | null;
}

export const REPORT_EVENTS = [
  'received',
  'reporter_added',
  'assigned',
  'note',
  'limited',
  'decided',
  'notice_issued',
  'reporter_notified',
  'appealed',
] as const;
export type ReportEventType = (typeof REPORT_EVENTS)[number];
export interface ReportEvent {
  at: string | null;
  type: ReportEventType;
  actor: string | null;
  detail: string | null;
}

export const REPORT_CATEGORIES = ['csam', 'illegal', 'copyright', 'harassment', 'privacy', 'impersonation', 'spam', 'other'] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];
export type ReportContentType = 'community_post' | 'course' | 'lesson' | 'blog_post' | 'product';

/** `open` = no final decision yet (undecided or access limited); `decided` = removed or kept. */
export type ReportStatus = 'open' | 'decided';

export interface ReportListParams {
  status?: ReportStatus;
  severity?: Severity;
  /** An exact reference, or text in the school's name, the location, the details or a reporter's email. */
  q?: string;
  category?: ReportCategory;
  /** `me`: assigned to the signed-in staff member; `none`: nobody is on it. */
  assigned?: 'me' | 'none';
  page?: number;
  perPage?: number;
}

export interface ReportListMeta {
  /** Reports per severity within the current `status` (ignores the severity filter). */
  severityCounts: { severity: Severity; count: number }[];
}

export interface ModerationSummary {
  openReports: number;
  openHigh: number;
  dmcaNotices90d: number;
  /** Median hours from receipt to a decision, over decided reports. Null when none decided. */
  medianHoursToAction: number | null;
  tenantsOnStrikes: number;
  /** Upheld strikes that suspend publishing. */
  strikeLimit: number;
}

export interface TenantStrikes {
  tenantId: string;
  tenantName: string;
  strikes: number;
  publishingSuspended: boolean;
  history: { kind: string; decidedAt: string }[];
}

// ---------- Policies & terms ----------
export type PolicyState = 'Draft' | 'Live' | 'Superseded';

/** Document families the console versions (Laravel GovernanceController::POLICY_FAMILIES). */
export const POLICY_FAMILIES = ['tos', 'dpa', 'aup', 'student_terms'] as const;
export type PolicyFamily = (typeof POLICY_FAMILIES)[number];

/** `POST /governance/policies` — a new Draft version (one draft per family; the version label must be new). */
export interface PolicyDraftInput {
  docKey: PolicyFamily;
  version: string;
  note?: string | null;
}

export interface PolicyDocument {
  id: string;
  /** Document family, e.g. `tos`, `dpa`. One Live version per family. */
  docKey: string;
  name: string;
  version: string;
  state: PolicyState;
  /** What changed in this version; null when none was given. */
  note: string | null;
  publishedAt: string | null;
  /** End of the 30-day acceptance window (Live versions). */
  acceptanceDeadline: string | null;
  /** Live versions only; null otherwise. */
  acceptance: { accepted: number; total: number } | null;
}

export interface PolicyOverview {
  documents: PolicyDocument[];
  nextReviewAt: string;
}

/** A tenant's standing on one document version. Acceptance and reminders are tracked separately. */
export interface PolicyAcceptance {
  tenantId: string;
  tenantName: string;
  plan: Plan;
  acceptedAt: string | null;
  lastRemindedAt: string | null;
  reminders: number;
}

/** Extra `meta` on the acceptance list: every live school counted (the search does not narrow these). */
export interface PolicyAcceptanceMeta {
  accepted: number;
  pending: number;
}

// ---------- Data residency ----------
export interface RegionInfo {
  region: Region;
  label: string;
  framework: string;
  tenants: number;
  learners: number;
}

export interface TenantResidency {
  tenantId: string;
  name: string;
  plan: Plan;
  students: number;
  /** Where the data is now. A requested move doesn't change it (there is no automatic cutover). */
  region: Region;
  /** A move was requested and the platform team hasn't migrated the data yet. */
  migrating: boolean;
  /** Target of the pending move, or null. */
  requestedRegion: Region | null;
}

export interface RegionSummary {
  regions: RegionInfo[];
  /** The first 100 schools by name (kept for older clients); the console pages GET /governance/regions/tenants. */
  tenants: TenantResidency[];
  /** Every live school. */
  tenantsTotal: number;
  pendingMigrations: number;
  subProcessors: number;
}

// ---------- Abuse & limits ----------
export interface AbuseSignal {
  id: string;
  severity: Severity;
  tenantId: string;
  tenantName: string;
  signal: string;
  /** Recommended action, e.g. `freeze_checkout`. */
  action: AbuseAction;
  actionLabel: string;
  detectedAt: string;
}

export type AbuseAction = 'freeze_checkout' | 'raise_limit' | 'acknowledge';

/** Result of applying a signal's recommended action. */
export interface AbuseActionResult {
  signalId: string;
  /** Operator-facing sentence describing what happened. */
  outcome: string;
}

export interface RateLimit {
  plan: Plan;
  perMinute: number;
  /** Plan default (`api_per_minute` in the plan limits). */
  defaultPerMinute: number;
  /** Highest per-tenant rate seen today on this plan; null = not sampled yet. */
  peakPerMinute: number | null;
}

export interface BlockedIp {
  id: string;
  /** IPv4, IPv6 or CIDR range. */
  ip: string;
  reason: string;
  blockedAt: string;
  blockedBy: string;
}
