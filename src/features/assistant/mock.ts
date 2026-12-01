// Mock implementation of /assistant — the console side of the Coursiva Assistant (what Laravel `Platform/Assistant` and
// Go `internal/modules/assistant` do): settings, usage overview, the content-gap worklist, staff transcripts and the guide
// articles the assistant answers from.
import { http } from 'msw';
import { connectionStore } from '@/features/platform/mock';
import { tenants } from '@/mocks/collections';
import { collection, id, singleton } from '@/mocks/db';
import { authorize, handle, invalid, noContent, notFound, ok, paginate, query, readBody, recordAudit, route } from '@/mocks/http';
import {
  ARTICLE_PLANS,
  ARTICLE_STATUSES,
  ASSISTANT_SETTINGS_DEFAULTS,
  DASHBOARD_EXTENSIONS,
  DASHBOARD_PERMISSIONS,
  DASHBOARD_SCREENS,
  EDITABLE_ARTICLE_STATUSES,
  GAP_KINDS,
  MODEL_TIERS,
  type ArticleStatus,
  type AssistantArticle,
  type AssistantArticleInput,
  type AssistantArticleRow,
  type AssistantConversation,
  type AssistantDay,
  type AssistantGap,
  type AssistantOverview,
  type AssistantSettings,
  type AssistantSettingsInput,
  type AssistantTranscriptMessage,
  type EditableArticleStatus,
  type FeedbackReason,
  type GapKind,
} from './types';

const DAY = 86_400_000;
export const MAX_BODY = 20_000;

// ---------- Settings (platform setting `assistant`) ----------
export const assistantSettings = singleton<AssistantSettingsInput>('assistantSettings', () => ({ ...ASSISTANT_SETTINGS_DEFAULTS }));

/** The `anthropic` console connection (Platform → Connections → AI) — the assistant's only Claude key. */
const anthropicConnected = () => connectionStore.get().credentials.some((c) => c.connection === 'anthropic');

const settingsView = (): AssistantSettings => ({
  ...ASSISTANT_SETTINGS_DEFAULTS,
  ...assistantSettings.get(),
  connected: anthropicConnected(),
});

// ---------- Articles (platform table `assistant_articles`) ----------
interface ArticleRow extends AssistantArticle {
  updatedById: string | null;
}

const article = (
  slug: string,
  title: string,
  summary: string,
  screens: string[],
  permission: string | null,
  keywords: string[],
  body: string,
  extra: Partial<Pick<ArticleRow, 'plan' | 'extension' | 'status'>> = {},
): Omit<ArticleRow, 'id' | 'position' | 'createdAt' | 'updatedAt'> => ({
  slug,
  title,
  summary,
  screens,
  permission,
  plan: extra.plan ?? null,
  extension: extra.extension ?? null,
  keywords,
  status: extra.status ?? 'published',
  body,
  updatedBy: null,
  updatedById: null,
});

const SEED_ARTICLES = [
  article(
    'refund-an-order',
    'Refund an order (full or partial)',
    'Give a student their money back — all of it or part of it — and choose whether they keep access.',
    ['orders'],
    'orders.refund',
    ['refund', 'partial refund', 'money back', 'chargeback'],
    `Open the order in **Orders & payouts** and choose **Refund** — you can refund the full amount or type a smaller amount for a partial refund.

**Before you start**
- You need the **Refund orders** permission (Owners, Admins and Support have it).
- The order must be paid through your connected payment provider and not already fully refunded.

**Steps**
1. Go to **Orders & payouts** and open the order (search by order number or the student's email).
2. Choose **Refund**.
3. Pick **Full refund**, or **Partial refund** and enter the amount.
4. Choose whether the student **keeps access** to what they bought.
5. Add an optional note and confirm with **Refund**.

**What happens next**
- The student gets a refund receipt by email.
- The money goes back to their card in 5–10 business days; the refund is taken from your next payout.
- The refund is recorded in the **Audit log**.

**Common problems**
- **Refund is greyed out** — the order is already fully refunded, it is under dispute, or you don't have the permission.
- **Amount too high** — you can refund at most what is left after earlier partial refunds.

**Related**: handle-a-dispute, payouts-schedule`,
  ),
  article(
    'connect-a-custom-domain',
    'Connect your own domain',
    'Point a domain you own at your school site and get a free SSL certificate.',
    ['domains', 'branding'],
    'site.manage',
    ['domain', 'dns', 'cname', 'ssl', 'https', 'custom domain'],
    `Add the domain in **Domains**, then create the DNS records it shows at your registrar. SSL is issued automatically once DNS checks pass.

**Before you start**
- You need the **Manage site** permission.

**Steps**
1. Go to **Settings → Domains** and choose **Connect a domain**.
2. Enter the domain (for example \`learn.yourschool.com\`) and choose **Continue**.
3. At your registrar, add the **CNAME** record exactly as shown.
4. Back in Coursiva choose **Check DNS**.

**What happens next**
- DNS can take up to 24 hours to update. The status changes to **Active** when the certificate is ready.

**Common problems**
- **Pending DNS** for more than a day — the record name or value has a typo, or another record for the same name exists.

**Related**: buy-a-domain`,
  ),
  article(
    'verify-a-sending-domain',
    'Send email from your own domain',
    'Verify your domain so school emails come from your address and land in the inbox.',
    ['emailsettings', 'campaigns'],
    'settings.manage',
    ['sender', 'dkim', 'spf', 'email domain', 'deliverability'],
    `Add your domain under **Sending & senders** and publish the DKIM and return-path records it shows.

**Steps**
1. Go to **Settings → Sending & senders** and choose **Add sending domain**.
2. Copy the **DKIM** and **Return-Path** records into your DNS.
3. Choose **Verify**.

**Common problems**
- **Not verified** after an hour — check the record host names; some DNS providers add your domain automatically.`,
  ),
  article(
    'publish-a-course',
    'Publish a course',
    'Make a course visible and buyable on your school site.',
    ['courses', 'builder'],
    'courses.manage',
    ['publish', 'go live', 'draft course', 'visibility'],
    `Open the course in the **Course builder** and choose **Publish**. Coursiva checks the course first and lists anything that blocks publishing.

**Steps**
1. Go to **Courses** and open the course.
2. Fix anything listed under **Before you publish** (for example a lesson without content or a missing price).
3. Choose **Publish**.

**Related**: set-a-course-price, drip-content`,
  ),
  article(
    'enrol-a-student-manually',
    'Enrol a student by hand',
    'Give someone access to a course without them paying — for example a comp or a team member.',
    ['students'],
    'students.manage',
    ['enrol', 'enroll', 'add student', 'give access', 'comp'],
    `Open the student in **Students** and choose **Enrol in a course**.

**Steps**
1. Go to **Students** and search for the person (or choose **Add student** to invite them).
2. Choose **Enrol in a course**, pick the course and an optional end date.
3. Choose **Enrol**.`,
  ),
  article(
    'create-a-coupon',
    'Create a coupon',
    'Offer a percentage or fixed discount with a code, an end date and usage limits.',
    ['coupons'],
    'offers.manage',
    ['coupon', 'discount', 'promo code', 'voucher'],
    `Go to **Coupons & offers** and choose **New coupon**.

**Steps**
1. Enter the **Code** students will type at checkout.
2. Choose **Percentage** or **Fixed amount** and the value.
3. Optionally limit it to products, a date range or a number of uses.
4. Choose **Create coupon**.`,
  ),
  article(
    'translate-your-school',
    'Translate your school site',
    'Offer your site and courses in more languages with the Translations extension.',
    ['translations'],
    'site.manage',
    ['translate', 'language', 'multilingual', 'i18n'],
    `Turn on the languages you want in **Translations**, then translate each page or let AI draft it for review.

**Before you start**
- Translations needs the **Multilingual** extension (Growth plan or higher).`,
    { plan: 'growth', extension: 'i18n', status: 'draft' },
  ),
] as const;

export const articles = collection<ArticleRow>('assistantArticles', () =>
  SEED_ARTICLES.map((a, i) => {
    const at = new Date(Date.now() - (40 - i * 3) * DAY).toISOString();
    return {
      ...a,
      screens: [...a.screens],
      keywords: [...a.keywords],
      id: `aar_${a.slug.replace(/-/g, '')}`,
      position: i + 1,
      createdAt: at,
      updatedAt: at,
    };
  }),
);

const toRow = ({ body: _body, updatedById: _by, ...rest }: ArticleRow): AssistantArticleRow => rest;
const toArticle = ({ updatedById: _by, ...rest }: ArticleRow): AssistantArticle => rest;

// ---------- Conversations + messages (platform tables `assistant_conversations` / `assistant_messages`) ----------
export interface ConversationRow extends Omit<AssistantConversation, 'schoolName'> {
  userId: string;
}
export interface MessageRow extends AssistantTranscriptMessage {
  conversationId: string;
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
}

/** Deterministic PRNG (mulberry32) so the seeded history is the same on every load. */
function prng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MEMBERS: { tenantId: string; users: [string, string][] }[] = [
  {
    tenantId: 'tn_bloom',
    users: [
      ['usr_bloom_1', 'Elif Kaya'],
      ['usr_bloom_2', 'Deniz Acar'],
    ],
  },
  {
    tenantId: 'tn_devpath',
    users: [
      ['usr_devpath_1', 'Rahul Mehta'],
      ['usr_devpath_2', 'Ana Souza'],
      ['usr_devpath_3', 'Tom Becker'],
    ],
  },
  { tenantId: 'tn_kodo', users: [['usr_kodo_1', 'Yuki Mori']] },
  {
    tenantId: 'tn_nordic',
    users: [
      ['usr_nordic_1', 'Freja Lind'],
      ['usr_nordic_2', 'Nils Berg'],
    ],
  },
  {
    tenantId: 'tn_peak',
    users: [
      ['usr_peak_1', 'Dana White'],
      ['usr_peak_2', 'Chris Ng'],
    ],
  },
  { tenantId: 'tn_atlas', users: [['usr_atlas_1', 'Marta Ruiz']] },
];

/** Question templates: text, screen, the article the answer cites (null = the guide has no answer). */
const TOPICS: { q: string; screen: string; slug: string | null; a: string }[] = [
  {
    q: 'How can I make a partial refund?',
    screen: 'orders',
    slug: 'refund-an-order',
    a: 'Open the order in **Orders & payouts**, choose **Refund**, then **Partial refund** and enter the amount.',
  },
  {
    q: 'Why can’t I refund order #1042?',
    screen: 'orders',
    slug: 'refund-an-order',
    a: 'Order #1042 is under dispute, so **Refund** is greyed out until the dispute closes.',
  },
  {
    q: 'My domain still says pending DNS',
    screen: 'domains',
    slug: 'connect-a-custom-domain',
    a: 'The CNAME for learn.yourschool.com points to the wrong value. Update it at your registrar, then choose **Check DNS**.',
  },
  {
    q: 'How do I send emails from my own address?',
    screen: 'emailsettings',
    slug: 'verify-a-sending-domain',
    a: 'Add your domain under **Sending & senders** and publish the DKIM and Return-Path records it shows.',
  },
  {
    q: 'Why won’t my course publish?',
    screen: 'builder',
    slug: 'publish-a-course',
    a: 'Two lessons have no content yet — fix the items under **Before you publish**, then choose **Publish**.',
  },
  {
    q: 'How do I give a student free access?',
    screen: 'students',
    slug: 'enrol-a-student-manually',
    a: 'Open the student in **Students** and choose **Enrol in a course**.',
  },
  {
    q: 'Can I make a coupon that only works this weekend?',
    screen: 'coupons',
    slug: 'create-a-coupon',
    a: 'Yes — create it in **Coupons & offers** and set a date range under the limits.',
  },
  {
    q: 'Can students pay with crypto?',
    screen: 'payments',
    slug: null,
    a: 'The Coursiva guide doesn’t cover paying with cryptocurrency. **Contact support** and the team can tell you what’s possible.',
  },
  {
    q: 'How do I export certificates as a ZIP?',
    screen: 'certs',
    slug: null,
    a: 'I couldn’t find that in the Coursiva guide. The closest article is about issuing certificates. **Contact support** for bulk exports.',
  },
  {
    q: 'Can I move a student’s progress to another course?',
    screen: 'students',
    slug: null,
    a: 'The guide doesn’t cover moving progress between courses. **Contact support** and we’ll help.',
  },
];

const DOWN_REASONS: [FeedbackReason, string | null][] = [
  ['incomplete', 'It didn’t say how long the refund takes to reach the card.'],
  ['wrong', 'The button is called Issue refund in my dashboard.'],
  ['unclear', null],
  ['other', 'I wanted to talk to a person.'],
];

const titleOf = (slug: string) => SEED_ARTICLES.find((a) => a.slug === slug)?.title ?? slug;

interface History {
  conversations: ConversationRow[];
  messages: MessageRow[];
}

/** ~90 days of realistic usage: a handful of questions a day across schools, ~8% unanswered, a few 👎, some escalations. */
function seedHistory(): History {
  const rnd = prng(20261123);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;
  const conversations: ConversationRow[] = [];
  const messages: MessageRow[] = [];
  const now = Date.now();
  let n = 0;
  for (let d = 89; d >= 0; d--) {
    const perDay = 3 + Math.floor(rnd() * 6) + (d < 30 ? 2 : 0);
    for (let c = 0; c < perDay; c++) {
      n += 1;
      const school = pick(MEMBERS);
      const [userId, memberName] = pick(school.users);
      const start = now - d * DAY - Math.floor(rnd() * 20) * 3_600_000 - c * 60_000;
      const turns = rnd() < 0.25 ? 2 : 1;
      const convId = `acv_h${String(n)}`;
      let at = start;
      let first: (typeof TOPICS)[number] | undefined;
      for (let i = 0; i < turns; i++) {
        const topic = pick(TOPICS);
        first ??= topic;
        const answered = topic.slug !== null;
        const roll = rnd();
        const feedback = roll < 0.32 ? 'up' : roll < (answered ? 0.37 : 0.45) ? 'down' : null;
        const down = feedback === 'down' ? pick(DOWN_REASONS) : null;
        const cacheWrite = rnd() < 0.06 ? 9_200 : 0;
        const tokens = {
          input: 900 + Math.floor(rnd() * 1_400),
          read: cacheWrite ? 0 : 7_600 + Math.floor(rnd() * 1_800),
          out: 120 + Math.floor(rnd() * 260),
        };
        // Haiku 5.5: $0.10 input / $0.50 output per MTok, cache read 0.1× input, cache write 1.25× input.
        const micros = Math.round(tokens.input * 0.1 + tokens.read * 0.01 + cacheWrite * 0.125 + tokens.out * 0.5);
        messages.push(
          {
            id: `amg_h${String(n)}q${String(i)}`,
            conversationId: convId,
            role: 'user',
            text: topic.q,
            screen: topic.screen,
            sources: [],
            links: [],
            tools: [],
            model: null,
            feedback: null,
            feedbackReason: null,
            feedbackNote: null,
            answered: true,
            costMicros: 0,
            inputTokens: 0,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
            outputTokens: 0,
            createdAt: new Date(at).toISOString(),
          },
          {
            id: `amg_h${String(n)}a${String(i)}`,
            conversationId: convId,
            role: 'assistant',
            text: topic.a,
            screen: topic.screen,
            sources: topic.slug ? [{ slug: topic.slug, title: titleOf(topic.slug) }] : [],
            links: topic.slug ? [{ label: 'Open', path: `/${topic.screen}` }] : [],
            tools: topic.slug ? [{ name: 'read_articles', ok: true }] : [{ name: 'search_guide', ok: true }],
            model: 'claude-haiku-5-5',
            feedback,
            feedbackReason: down?.[0] ?? null,
            feedbackNote: down?.[1] ?? null,
            answered,
            costMicros: micros,
            inputTokens: tokens.input,
            cacheReadTokens: tokens.read,
            cacheWriteTokens: cacheWrite,
            outputTokens: tokens.out,
            createdAt: new Date(at + 4_000).toISOString(),
          },
        );
        at += 90_000;
      }
      const escalated = !first!.slug && rnd() < 0.5;
      conversations.push({
        id: convId,
        tenantId: school.tenantId,
        userId,
        memberName,
        title: first!.q.slice(0, 120),
        screen: first!.screen,
        status: escalated ? 'escalated' : 'open',
        // Tickets from the seeded history predate the mock support desk, so they carry a number but no openable id.
        ticketId: null,
        ticketNumber: escalated ? 700 + n : null,
        createdAt: new Date(start).toISOString(),
        lastMessageAt: new Date(at - 90_000 + 4_000).toISOString(),
      });
    }
  }
  return { conversations, messages };
}

// Generated once per page load; each seed gets its own copy (rows are mutated in place, and tests reset the db).
let history: History | null = null;
const seeded = () => structuredClone((history ??= seedHistory()));
export const conversations = collection<ConversationRow>('assistantConversations', () => seeded().conversations);
export const messages = collection<MessageRow>('assistantMessages', () => seeded().messages);

// ---------- Validation ----------
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

function validateSettings(b: Partial<AssistantSettingsInput>): AssistantSettingsInput {
  const errors: Record<string, string> = {};
  if (typeof b.enabled !== 'boolean') errors.enabled = 'The enabled field must be true or false.';
  if (!MODEL_TIERS.includes(b.modelTier as never)) errors.modelTier = 'The model tier must be fastest or balanced.';
  if (
    typeof b.monthlyBudgetUsd !== 'number' ||
    !Number.isFinite(b.monthlyBudgetUsd) ||
    b.monthlyBudgetUsd < 0 ||
    b.monthlyBudgetUsd > 100_000
  )
    errors.monthlyBudgetUsd = 'The monthly budget must be between 0 and 100,000.';
  if (!isInt(b.memberHourlyLimit) || b.memberHourlyLimit < 1 || b.memberHourlyLimit > 1000)
    errors.memberHourlyLimit = 'The member hourly limit must be a whole number between 1 and 1,000.';
  if (!isInt(b.workspaceDailyLimit) || b.workspaceDailyLimit < 1 || b.workspaceDailyLimit > 1000)
    errors.workspaceDailyLimit = 'The workspace daily limit must be a whole number between 1 and 1,000.';
  if (!isInt(b.retentionDays) || b.retentionDays < 7 || b.retentionDays > 365)
    errors.retentionDays = 'The retention must be a whole number of days between 7 and 365.';
  if (Object.keys(errors).length) throw invalid(errors);
  return {
    enabled: b.enabled!,
    modelTier: b.modelTier!,
    monthlyBudgetUsd: Math.round(b.monthlyBudgetUsd! * 100) / 100,
    memberHourlyLimit: b.memberHourlyLimit!,
    workspaceDailyLimit: b.workspaceDailyLimit!,
    retentionDays: b.retentionDays!,
  };
}

/** Validates a full article (create, or the merged result of a patch). */
function validateArticle(a: Partial<AssistantArticleInput>, selfId: string | null): AssistantArticleInput {
  const errors: Record<string, string> = {};
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const slug = str(a.slug);
  const title = str(a.title);
  const summary = str(a.summary);
  const body = typeof a.body === 'string' ? a.body.trim() : '';
  if (!slug) errors.slug = 'The slug field is required.';
  else if (slug.length > 80 || !KEBAB.test(slug))
    errors.slug = 'Use lowercase letters, numbers and single hyphens (kebab-case), up to 80 characters.';
  else if (articles.where((r) => r.slug === slug && r.id !== selfId).length) errors.slug = 'Another article already uses this slug.';
  if (title.length < 3 || title.length > 120) errors.title = 'The title must be 3–120 characters.';
  if (!summary) errors.summary = 'The summary field is required.';
  else if (summary.length > 160) errors.summary = 'The summary may not be longer than 160 characters.';
  const screens = Array.isArray(a.screens) ? a.screens : [];
  if (!screens.length) errors.screens = 'Pick at least one dashboard screen.';
  else if (screens.some((s) => !DASHBOARD_SCREENS.includes(s as never))) errors.screens = 'Use screens from the dashboard’s screen list.';
  if (a.permission != null && !DASHBOARD_PERMISSIONS.includes(a.permission as never))
    errors.permission = 'The permission must be a dashboard permission key, or empty.';
  if (a.plan != null && !ARTICLE_PLANS.includes(a.plan)) errors.plan = 'The plan must be launch, growth or scale, or empty.';
  if (a.extension != null && !DASHBOARD_EXTENSIONS.includes(a.extension as never))
    errors.extension = 'The extension must be a known extension key, or empty.';
  const keywords = Array.isArray(a.keywords) ? a.keywords.map((k) => (typeof k === 'string' ? k.trim() : '')).filter(Boolean) : [];
  if (a.keywords !== undefined && !Array.isArray(a.keywords)) errors.keywords = 'The keywords must be a list.';
  else if (keywords.length > 20 || keywords.some((k) => k.length > 40))
    errors.keywords = 'Use up to 20 keywords of up to 40 characters each.';
  if (!EDITABLE_ARTICLE_STATUSES.includes(a.status as EditableArticleStatus)) errors.status = 'The status must be draft or published.';
  if (!body) errors.body = 'The body field is required.';
  else if (body.length > MAX_BODY) errors.body = `The body may not be longer than ${MAX_BODY.toLocaleString('en-US')} characters.`;
  if (Object.keys(errors).length) throw invalid(errors);
  return {
    slug,
    title,
    summary,
    screens: [...new Set(screens)],
    permission: a.permission ?? null,
    plan: a.plan ?? null,
    extension: a.extension ?? null,
    keywords: [...new Set(keywords)],
    status: a.status as EditableArticleStatus,
    body,
  };
}

// ---------- Derived figures ----------
const dayOf = (iso: string) => iso.slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);
const shiftDay = (day: string, days: number) => new Date(new Date(`${day}T00:00:00Z`).getTime() + days * DAY).toISOString().slice(0, 10);
const usd = (micros: number) => Math.round(micros) / 1_000_000;
const ratio = (part: number, whole: number) => (whole ? Math.round((part / whole) * 10_000) / 10_000 : null);
const schoolName = (tenantId: string) => tenants.find(tenantId)?.name ?? 'Deleted school';

function overview(from: string, to: string): AssistantOverview {
  const inRange = (iso: string) => dayOf(iso) >= from && dayOf(iso) <= to;
  const convs = conversations.where((c) => inRange(c.createdAt));
  const msgs = messages.where((m) => inRange(m.createdAt));
  const convById = new Map(conversations.all().map((c) => [c.id, c]));
  const questions = msgs.filter((m) => m.role === 'user');
  const answers = msgs.filter((m) => m.role === 'assistant');
  const sum = (rows: MessageRow[], f: (m: MessageRow) => number) => rows.reduce((s, m) => s + f(m), 0);
  const up = answers.filter((m) => m.feedback === 'up').length;
  const down = answers.filter((m) => m.feedback === 'down').length;
  const noAnswer = answers.filter((m) => !m.answered).length;
  const escalations = convs.filter((c) => c.status === 'escalated').length;
  const input = sum(answers, (m) => m.inputTokens);
  const read = sum(answers, (m) => m.cacheReadTokens);
  const write = sum(answers, (m) => m.cacheWriteTokens);
  const monthStart = `${today().slice(0, 7)}-01`;
  const mtd = sum(
    messages.where((m) => m.role === 'assistant' && dayOf(m.createdAt) >= monthStart),
    (m) => m.costMicros,
  );

  const daily: AssistantDay[] = [];
  for (let d = from; d <= to; d = shiftDay(d, 1)) {
    const dm = msgs.filter((m) => dayOf(m.createdAt) === d);
    const dc = convs.filter((c) => dayOf(c.createdAt) === d);
    const da = dm.filter((m) => m.role === 'assistant');
    daily.push({
      date: d,
      questions: dm.filter((m) => m.role === 'user').length,
      conversations: dc.length,
      escalations: dc.filter((c) => c.status === 'escalated').length,
      thumbsUp: da.filter((m) => m.feedback === 'up').length,
      thumbsDown: da.filter((m) => m.feedback === 'down').length,
      noAnswer: da.filter((m) => !m.answered).length,
      costUsd: usd(sum(da, (m) => m.costMicros)),
    });
  }

  const cited = new Map<string, { slug: string; title: string; citations: number }>();
  for (const m of answers)
    for (const s of m.sources) {
      const row = cited.get(s.slug) ?? { slug: s.slug, title: s.title, citations: 0 };
      row.citations += 1;
      cited.set(s.slug, row);
    }
  const screens = new Map<string, number>();
  for (const m of questions) if (m.screen) screens.set(m.screen, (screens.get(m.screen) ?? 0) + 1);

  return {
    from,
    to,
    totals: {
      questions: questions.length,
      conversations: convs.length,
      members: new Set(questions.map((m) => convById.get(m.conversationId)?.userId)).size,
      schools: new Set(questions.map((m) => convById.get(m.conversationId)?.tenantId)).size,
      escalations,
      deflectionRate: convs.length ? Math.round((1 - escalations / convs.length) * 10_000) / 10_000 : null,
      helpfulRate: ratio(up, up + down),
      noAnswerRate: ratio(noAnswer, answers.length),
      thumbsUp: up,
      thumbsDown: down,
      noAnswer,
      costUsd: usd(sum(answers, (m) => m.costMicros)),
      cacheHitRatio: ratio(read, input + read + write),
      monthToDateCost: usd(mtd),
      monthlyBudgetUsd: assistantSettings.get().monthlyBudgetUsd,
    },
    daily,
    topArticles: [...cited.values()].sort((a, b) => b.citations - a.citations || a.slug.localeCompare(b.slug)).slice(0, 8),
    topScreens: [...screens.entries()]
      .map(([screen, n]) => ({ screen, questions: n }))
      .sort((a, b) => b.questions - a.questions || a.screen.localeCompare(b.screen))
      .slice(0, 8),
  };
}

function gaps(kind: GapKind | undefined): AssistantGap[] {
  const convById = new Map(conversations.all().map((c) => [c.id, c]));
  const all = messages.all();
  const byConversation = new Map<string, MessageRow[]>();
  for (const m of all) byConversation.set(m.conversationId, [...(byConversation.get(m.conversationId) ?? []), m]);
  return all
    .filter((m) => m.role === 'assistant' && (!m.answered || m.feedback === 'down'))
    .map((m): AssistantGap => {
      const thread = (byConversation.get(m.conversationId) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const question = [...thread].reverse().find((x) => x.role === 'user' && x.createdAt <= m.createdAt);
      const conv = convById.get(m.conversationId);
      return {
        id: m.id,
        kind: m.answered ? 'down' : 'no_answer',
        question: question?.text ?? '',
        answerExcerpt: m.text.slice(0, 240),
        reason: m.feedback === 'down' ? m.feedbackReason : null,
        note: m.feedback === 'down' ? m.feedbackNote : null,
        tenantId: conv?.tenantId ?? '',
        schoolName: schoolName(conv?.tenantId ?? ''),
        screen: question?.screen ?? m.screen,
        createdAt: m.createdAt,
        conversationId: m.conversationId,
      };
    })
    .filter((g) => !kind || g.kind === kind)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const toTranscriptMessage = ({
  conversationId: _c,
  inputTokens: _i,
  cacheReadTokens: _r,
  cacheWriteTokens: _w,
  outputTokens: _o,
  ...rest
}: MessageRow): AssistantTranscriptMessage => rest;

function findArticle(articleId: string | readonly string[] | undefined) {
  const row = typeof articleId === 'string' ? articles.find(articleId) : undefined;
  if (!row) throw notFound('Article');
  return row;
}

const money = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

type Params = { id: string };

export const handlers = [
  http.get(
    route('/assistant/settings'),
    handle(() => {
      authorize('support.view');
      return ok(settingsView());
    }),
  ),

  http.put(
    route('/assistant/settings'),
    handle(async ({ request }) => {
      authorize('support.manage');
      const next = validateSettings(await readBody<Partial<AssistantSettingsInput>>(request));
      const prev = { ...ASSISTANT_SETTINGS_DEFAULTS, ...assistantSettings.get() };
      const changes: string[] = [];
      if (prev.enabled !== next.enabled) changes.push(next.enabled ? 'turned on' : 'turned off');
      if (prev.modelTier !== next.modelTier) changes.push(`model tier ${prev.modelTier} → ${next.modelTier}`);
      if (prev.monthlyBudgetUsd !== next.monthlyBudgetUsd)
        changes.push(`monthly budget ${money(prev.monthlyBudgetUsd)} → ${money(next.monthlyBudgetUsd)}`);
      if (prev.memberHourlyLimit !== next.memberHourlyLimit)
        changes.push(`member limit ${String(prev.memberHourlyLimit)} → ${String(next.memberHourlyLimit)}/hour`);
      if (prev.workspaceDailyLimit !== next.workspaceDailyLimit)
        changes.push(`school limit ${String(prev.workspaceDailyLimit)} → ${String(next.workspaceDailyLimit)}/day`);
      if (prev.retentionDays !== next.retentionDays)
        changes.push(`retention ${String(prev.retentionDays)} → ${String(next.retentionDays)} days`);
      assistantSettings.set(next);
      if (changes.length) recordAudit(`Updated AI assistant settings: ${changes.join(', ')}`, 'Assistant');
      return ok(settingsView());
    }),
  ),

  http.get(
    route('/assistant/overview'),
    handle(({ request }) => {
      authorize('support.view');
      const q = query(request);
      const to = q.get('to') ?? today();
      const from = q.get('from') ?? shiftDay(to, -29);
      const errors: Record<string, string> = {};
      if (!DATE.test(from) || Number.isNaN(Date.parse(from))) errors.from = 'The from field must be a date (YYYY-MM-DD).';
      if (!DATE.test(to) || Number.isNaN(Date.parse(to))) errors.to = 'The to field must be a date (YYYY-MM-DD).';
      if (!Object.keys(errors).length) {
        if (from > to) errors.from = 'The from date must be on or before the to date.';
        else if (from < shiftDay(to, -365)) errors.from = 'Choose a range of at most 366 days.';
      }
      if (Object.keys(errors).length) throw invalid(errors);
      return ok(overview(from, to));
    }),
  ),

  http.get(
    route('/assistant/gaps'),
    handle(({ request }) => {
      authorize('support.view');
      const kind = query(request).get('kind');
      if (kind !== undefined && !GAP_KINDS.includes(kind as GapKind)) throw invalid({ kind: 'The kind must be no_answer or down.' });
      return paginate(gaps(kind as GapKind | undefined), request);
    }),
  ),

  http.get<Params>(
    route('/assistant/conversations/:id'),
    handle<Params>(({ params }) => {
      authorize('support.view');
      const conv = conversations.find(params.id);
      if (!conv) throw notFound('Conversation');
      const school = schoolName(conv.tenantId);
      // Reading a school member's conversation is personal data access: always audited.
      recordAudit(`Viewed assistant conversation ${conv.id} (${school})`, 'Assistant', conv.tenantId);
      const { userId: _u, ...rest } = conv;
      return ok({
        conversation: { ...rest, schoolName: school },
        messages: messages
          .where((m) => m.conversationId === conv.id)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .map(toTranscriptMessage),
      });
    }),
  ),

  http.get(
    route('/assistant/articles'),
    handle(({ request }) => {
      authorize('support.view');
      const q = query(request);
      const status = q.get('status');
      if (status !== undefined && !ARTICLE_STATUSES.includes(status as ArticleStatus))
        throw invalid({ status: 'The status must be draft, published or archived.' });
      const needle = (q.get('q') ?? '').trim().toLowerCase();
      const rows = articles
        .where((a) => (status ? a.status === status : a.status !== 'archived'))
        .filter((a) => !needle || [a.slug, a.title, a.summary, ...a.keywords].some((s) => s.toLowerCase().includes(needle)))
        .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title));
      return paginate(rows.map(toRow), request);
    }),
  ),

  http.post(
    route('/assistant/articles'),
    handle(async ({ request }) => {
      const user = authorize('support.manage');
      const input = validateArticle(await readBody<Partial<AssistantArticleInput>>(request), null);
      const now = new Date().toISOString();
      const row: ArticleRow = {
        ...input,
        id: id('aar'),
        position: Math.max(0, ...articles.all().map((a) => a.position)) + 1,
        updatedBy: { id: user.id, name: user.name },
        updatedById: user.id,
        createdAt: now,
        updatedAt: now,
      };
      articles.insert(row);
      recordAudit(`Created assistant article “${row.slug}” (${row.status})`, 'Assistant');
      return ok(toArticle(row), 201);
    }),
  ),

  http.get<Params>(
    route('/assistant/articles/:id'),
    handle<Params>(({ params }) => {
      authorize('support.view');
      return ok(toArticle(findArticle(params.id)));
    }),
  ),

  http.patch<Params>(
    route('/assistant/articles/:id'),
    handle<Params>(async ({ request, params }) => {
      const user = authorize('support.manage');
      const row = findArticle(params.id);
      const patch = await readBody<Partial<AssistantArticleInput>>(request);
      // An archived article keeps `archived` until a status is sent with the patch (that restores it).
      const base: Partial<AssistantArticleInput> = { ...row, status: row.status === 'archived' ? undefined : row.status };
      const next = validateArticle({ ...base, ...patch }, row.id);
      const statusChange = row.status !== next.status ? ` (${row.status} → ${next.status})` : '';
      articles.update(row.id, {
        ...next,
        updatedBy: { id: user.id, name: user.name },
        updatedById: user.id,
        updatedAt: new Date().toISOString(),
      });
      recordAudit(`Updated assistant article “${next.slug}”${statusChange}`, 'Assistant');
      return ok(toArticle(row));
    }),
  ),

  http.delete<Params>(
    route('/assistant/articles/:id'),
    handle<Params>(({ params }) => {
      const user = authorize('support.manage');
      const row = findArticle(params.id);
      if (row.status !== 'archived') {
        articles.update(row.id, {
          status: 'archived',
          updatedBy: { id: user.id, name: user.name },
          updatedById: user.id,
          updatedAt: new Date().toISOString(),
        });
        recordAudit(`Archived assistant article “${row.slug}”`, 'Assistant');
      }
      return noContent();
    }),
  ),
];
