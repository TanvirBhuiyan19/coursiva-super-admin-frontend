// Mock-only seed, generated from backend-golang/internal/legal/shared (variables.json and the built-in texts): the
// variable registry and the first sections of every built-in document (plus one section with a table where there is
// one). The real backends ship the full texts; the mock keeps the bundle small. Imported only by ./mock.ts.

export interface SeedBinding {
  source: string;
  default?: string;
  fallback?: string;
}
export interface SeedVariable {
  key: string;
  label: string;
  group: string;
  kind: 'text' | 'email' | 'url' | 'date' | 'number' | 'table';
  description: string;
  platform?: SeedBinding;
  school?: SeedBinding;
}
export interface SeedSection {
  id: string;
  heading: string;
  summary: string;
  body: string;
}
export interface SeedTemplate {
  key: string;
  title: string;
  description: string;
  effectiveAt: string;
  sections: SeedSection[];
}

export const SEED_VARIABLES: SeedVariable[] = [
  {
    key: 'company.name',
    label: 'Trading name',
    group: 'company',
    kind: 'text',
    description: 'The name customers know you by.',
    platform: {
      source: 'setting:platform_name',
      default: 'Coursiva',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'company.legal_name',
    label: 'Legal entity name',
    group: 'company',
    kind: 'text',
    description: 'The registered legal name of the business that operates the service.',
    platform: {
      source: 'setting:legal_company_name',
      fallback: '{{company.name}}',
    },
    school: {
      source: 'setting:business.legal_name',
      fallback: '{{company.name}}',
    },
  },
  {
    key: 'company.address',
    label: 'Registered address',
    group: 'company',
    kind: 'text',
    description: 'The registered (postal) address of the business.',
    platform: {
      source: 'setting:legal_address',
      fallback: 'the address available on request from {{support.email}}',
    },
    school: {
      source: 'setting:business.invoice_address',
      fallback: 'the address available on request from {{support.email}}',
    },
  },
  {
    key: 'company.country',
    label: 'Country of establishment',
    group: 'company',
    kind: 'text',
    description: 'The country where the business is registered.',
    platform: {
      source: 'profile',
      fallback: 'our country of establishment',
    },
    school: {
      source: 'profile',
      fallback: 'its country of establishment',
    },
  },
  {
    key: 'company.registration_number',
    label: 'Company registration number',
    group: 'company',
    kind: 'text',
    description: "Company or trade register number, with the register's name.",
    platform: {
      source: 'profile',
      fallback: 'available on request',
    },
    school: {
      source: 'profile',
      fallback: 'available on request',
    },
  },
  {
    key: 'company.vat_id',
    label: 'VAT / tax ID',
    group: 'company',
    kind: 'text',
    description: 'VAT, GST or other tax identification number.',
    platform: {
      source: 'profile',
      fallback: 'available on request',
    },
    school: {
      source: 'setting:business.tax_id',
      fallback: 'available on request',
    },
  },
  {
    key: 'company.representative',
    label: 'Authorised representative',
    group: 'company',
    kind: 'text',
    description: 'Managing director(s) or other persons authorised to represent the business (required in an imprint in some countries).',
    platform: {
      source: 'profile',
      fallback: 'the directors of {{company.legal_name}}',
    },
    school: {
      source: 'profile',
      fallback: 'the owner of {{company.name}}',
    },
  },
  {
    key: 'company.phone',
    label: 'Phone number',
    group: 'company',
    kind: 'text',
    description: 'A contact phone number.',
    platform: {
      source: 'profile',
      fallback: 'available on request',
    },
    school: {
      source: 'setting:business.support_phone',
      fallback: 'available on request',
    },
  },
  {
    key: 'company.website',
    label: 'Website',
    group: 'company',
    kind: 'url',
    description: 'The main website address.',
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'school.name',
    label: 'School name',
    group: 'school',
    kind: 'text',
    description: "The school's name as shown on its site.",
    school: {
      source: 'computed',
    },
  },
  {
    key: 'school.url',
    label: 'School site address',
    group: 'school',
    kind: 'url',
    description: "The school's site address.",
    school: {
      source: 'computed',
    },
  },
  {
    key: 'support.email',
    label: 'Support email',
    group: 'contacts',
    kind: 'email',
    description: 'Where customers get help.',
    platform: {
      source: 'setting:support_email',
      fallback: 'our support team',
    },
    school: {
      source: 'setting:business.support_email',
      fallback: 'the school through its support page',
    },
  },
  {
    key: 'privacy.email',
    label: 'Privacy contact email',
    group: 'contacts',
    kind: 'email',
    description: 'Where people send privacy questions and data requests.',
    platform: {
      source: 'profile',
      fallback: '{{support.email}}',
    },
    school: {
      source: 'profile',
      fallback: '{{support.email}}',
    },
  },
  {
    key: 'privacy.dpo',
    label: 'Data Protection Officer',
    group: 'contacts',
    kind: 'text',
    description: 'Name and contact of your Data Protection Officer, if you appointed one.',
    platform: {
      source: 'profile',
      fallback: 'our privacy team at {{privacy.email}}',
    },
    school: {
      source: 'profile',
      fallback: "the school's privacy contact at {{privacy.email}}",
    },
  },
  {
    key: 'privacy.eu_representative',
    label: 'EU representative (GDPR Art. 27)',
    group: 'contacts',
    kind: 'text',
    description: 'Required when you are not established in the EU but serve people there.',
    platform: {
      source: 'profile',
      fallback: 'available on request from {{privacy.email}}',
    },
    school: {
      source: 'profile',
      fallback: 'available on request from {{privacy.email}}',
    },
  },
  {
    key: 'privacy.uk_representative',
    label: 'UK representative (UK GDPR Art. 27)',
    group: 'contacts',
    kind: 'text',
    description: 'Required when you are not established in the UK but serve people there.',
    platform: {
      source: 'profile',
      fallback: 'available on request from {{privacy.email}}',
    },
    school: {
      source: 'profile',
      fallback: 'available on request from {{privacy.email}}',
    },
  },
  {
    key: 'privacy.supervisory_authority',
    label: 'Lead supervisory authority',
    group: 'contacts',
    kind: 'text',
    description: 'The data protection authority that supervises you.',
    platform: {
      source: 'profile',
      fallback: 'the data protection authority in the country where you live or work',
    },
    school: {
      source: 'profile',
      fallback: 'the data protection authority in the country where you live or work',
    },
  },
  {
    key: 'privacy.request_url',
    label: 'Data request page',
    group: 'contacts',
    kind: 'url',
    description: 'Where people download their data or start a request.',
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'legal.email',
    label: 'Legal contact email',
    group: 'contacts',
    kind: 'email',
    description: 'Where legal notices are sent.',
    platform: {
      source: 'profile',
      fallback: '{{support.email}}',
    },
    school: {
      source: 'profile',
      fallback: '{{support.email}}',
    },
  },
  {
    key: 'copyright.agent',
    label: 'Copyright agent',
    group: 'contacts',
    kind: 'text',
    description: 'The designated agent for copyright notices (name and postal address).',
    platform: {
      source: 'profile',
      fallback: 'Copyright Agent, {{company.legal_name}}, {{company.address}}',
    },
    school: {
      source: 'profile',
      fallback: '{{company.legal_name}}, {{company.address}}',
    },
  },
  {
    key: 'copyright.email',
    label: 'Copyright notices email',
    group: 'contacts',
    kind: 'email',
    description: 'Where takedown notices are sent.',
    platform: {
      source: 'profile',
      fallback: '{{legal.email}}',
    },
    school: {
      source: 'profile',
      fallback: '{{legal.email}}',
    },
  },
  {
    key: 'accessibility.email',
    label: 'Accessibility contact email',
    group: 'accessibility',
    kind: 'email',
    description: 'Where people report accessibility barriers.',
    platform: {
      source: 'profile',
      fallback: '{{support.email}}',
    },
    school: {
      source: 'profile',
      fallback: '{{support.email}}',
    },
  },
  {
    key: 'accessibility.standard',
    label: 'Accessibility standard',
    group: 'accessibility',
    kind: 'text',
    description: 'The standard you aim to meet.',
    platform: {
      source: 'profile',
      default: 'WCAG 2.2 Level AA',
    },
    school: {
      source: 'profile',
      default: 'WCAG 2.2 Level AA',
    },
  },
  {
    key: 'accessibility.status',
    label: 'Conformance status',
    group: 'accessibility',
    kind: 'text',
    description: 'Fully, partially or not conformant.',
    platform: {
      source: 'profile',
      default: 'partially conformant',
    },
    school: {
      source: 'profile',
      default: 'partially conformant',
    },
  },
  {
    key: 'accessibility.reviewed_on',
    label: 'Last accessibility review',
    group: 'accessibility',
    kind: 'text',
    description: 'When the service was last assessed.',
    platform: {
      source: 'profile',
      fallback: '{{last_updated}}',
    },
    school: {
      source: 'profile',
      fallback: '{{last_updated}}',
    },
  },
  {
    key: 'governing_law',
    label: 'Governing law',
    group: 'terms',
    kind: 'text',
    description: 'The law that governs the terms, e.g. "the laws of Ireland".',
    platform: {
      source: 'profile',
      fallback: 'the laws of the country in which {{company.legal_name}} is established',
    },
    school: {
      source: 'profile',
      fallback: 'the laws of the country in which {{company.legal_name}} is established',
    },
  },
  {
    key: 'jurisdiction_courts',
    label: 'Courts',
    group: 'terms',
    kind: 'text',
    description: 'The courts that settle disputes, e.g. "the courts of Dublin, Ireland".',
    platform: {
      source: 'profile',
      fallback: 'the competent courts of that country',
    },
    school: {
      source: 'profile',
      fallback: 'the competent courts of that country',
    },
  },
  {
    key: 'min_age',
    label: 'Minimum age',
    group: 'terms',
    kind: 'number',
    description: 'The minimum age to create an account.',
    platform: {
      source: 'profile',
      default: '18',
    },
    school: {
      source: 'profile',
      default: '16',
    },
  },
  {
    key: 'changes.notice_days',
    label: 'Notice for material changes (days)',
    group: 'terms',
    kind: 'number',
    description: 'How many days ahead you announce material changes.',
    platform: {
      source: 'profile',
      default: '30',
    },
    school: {
      source: 'profile',
      default: '14',
    },
  },
  {
    key: 'billing.price_change_notice_days',
    label: 'Notice for price changes (days)',
    group: 'billing',
    kind: 'number',
    description: 'How many days ahead subscription price changes are announced.',
    platform: {
      source: 'profile',
      default: '30',
    },
  },
  {
    key: 'refund.window_days',
    label: 'Refund window (days)',
    group: 'billing',
    kind: 'number',
    description: 'How many days after purchase a refund can be requested.',
    platform: {
      source: 'profile',
      default: '14',
    },
    school: {
      source: 'profile',
      default: '14',
    },
  },
  {
    key: 'refund.policy_summary',
    label: 'Refund policy in one sentence',
    group: 'billing',
    kind: 'text',
    description: 'A one-sentence summary shown at the top of the refund policy.',
    school: {
      source: 'profile',
      fallback: 'If a course is not right for you, ask for a refund within {{refund.window_days}} days of purchase.',
    },
  },
  {
    key: 'payment_processors',
    label: 'Payment processors',
    group: 'billing',
    kind: 'text',
    description: 'The payment providers that process card and wallet payments.',
    platform: {
      source: 'computed',
      fallback: 'our payment processor',
    },
    school: {
      source: 'computed',
      fallback: 'Stripe',
    },
  },
  {
    key: 'platform.name',
    label: 'Platform name',
    group: 'platform',
    kind: 'text',
    description: 'The platform that hosts the school.',
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'platform.legal_name',
    label: 'Platform legal entity',
    group: 'platform',
    kind: 'text',
    description: "The platform's legal entity.",
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'platform.url',
    label: 'Platform website',
    group: 'platform',
    kind: 'url',
    description: "The platform's website.",
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'platform.terms_url',
    label: 'Platform Terms of Service link',
    group: 'platform',
    kind: 'url',
    description: "The platform's live Terms of Service.",
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'platform.privacy_url',
    label: 'Platform Privacy Policy link',
    group: 'platform',
    kind: 'url',
    description: "The platform's live Privacy Policy.",
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'platform.dpa_url',
    label: 'Platform DPA link',
    group: 'platform',
    kind: 'url',
    description: "The platform's Data Processing Agreement.",
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'platform.subprocessors_url',
    label: 'Platform subprocessors link',
    group: 'platform',
    kind: 'url',
    description: "The platform's subprocessor list.",
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'effective_date',
    label: 'Effective date',
    group: 'document',
    kind: 'date',
    description: 'When this version takes effect.',
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'last_updated',
    label: 'Last updated',
    group: 'document',
    kind: 'date',
    description: 'When this version was published.',
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'document.version',
    label: 'Version number',
    group: 'document',
    kind: 'text',
    description: "This version's number.",
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'data_retention.deleted_students',
    label: 'Retention: deleted learner accounts',
    group: 'retention',
    kind: 'text',
    description: "How long a deleted learner's data is kept before it is erased (Governance → Retention).",
    platform: {
      source: 'computed',
    },
  },
  {
    key: 'data_retention.cancelled_workspaces',
    label: 'Retention: cancelled schools',
    group: 'retention',
    kind: 'text',
    description: "How long a cancelled school's data is kept before it is erased (Governance → Retention).",
    platform: {
      source: 'computed',
    },
  },
  {
    key: 'data_retention.payment_records',
    label: 'Retention: payment records',
    group: 'retention',
    kind: 'text',
    description: 'How long payment and tax records are kept (Governance → Retention).',
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'data_retention.audit_logs',
    label: 'Retention: audit logs',
    group: 'retention',
    kind: 'text',
    description: 'How long security and audit logs are kept (Governance → Retention).',
    platform: {
      source: 'computed',
    },
  },
  {
    key: 'data_retention.student_data',
    label: 'Retention: learner data',
    group: 'retention',
    kind: 'text',
    description: 'How long learner data is kept after the last activity (Settings → Privacy).',
    school: {
      source: 'computed',
    },
  },
  {
    key: 'data_retention.table',
    label: 'Retention table',
    group: 'tables',
    kind: 'table',
    description: 'A table of data categories and how long each is kept.',
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'subprocessors_table',
    label: 'Subprocessors table',
    group: 'tables',
    kind: 'table',
    description: 'The service providers that process personal data, generated from the providers actually connected.',
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
  {
    key: 'cookies_table',
    label: 'Cookies table',
    group: 'tables',
    kind: 'table',
    description: 'The cookies and similar technologies set, generated from what is actually enabled.',
    platform: {
      source: 'computed',
    },
    school: {
      source: 'computed',
    },
  },
];

export const SEED_BUILT_INS: { platform: SeedTemplate[]; template: SeedTemplate[] } = {
  platform: [
    {
      key: 'terms',
      title: 'Terms of Service',
      description:
        "The terms that govern your organisation's use of our platform to build, sell and run online schools, courses, memberships and communities.",
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'agreement',
          heading: '1. Agreement and acceptance',
          summary:
            'These Terms are a binding contract between your organisation and {{company.legal_name}}. By creating an account or using the Service you accept them.',
          body: 'These Terms of Service (the **Terms**) govern access to and use of the {{company.name}} platform, websites, mobile applications, APIs and related services (together, the **Service**) provided by {{company.legal_name}} (**{{company.name}}**, **we**, **us** or **our**), {{company.address}}.\n\nBy creating an account, clicking to accept these Terms, signing an order form or using the Service, you agree to be bound by these Terms and by the documents they incorporate by reference:\n\n- the [Subscription, Billing & Refund Terms](/legal/billing);\n- the [Acceptable Use Policy](/legal/acceptable-use);\n- the [Data Processing Agreement](/legal/dpa), which applies whenever we process personal data on your behalf;\n- the [Copyright & Takedown Policy](/legal/copyright).\n\nOur [Privacy Policy](/legal/privacy) explains how we handle personal data for which we are the controller. It is not part of this contract, but we recommend that you read it.\n\nIf you accept these Terms on behalf of a company, school, university, charity or other organisation, you confirm that you have authority to bind that organisation, and **you** and **Customer** refer to that organisation. If you do not have that authority, or you do not agree with these Terms, you must not use the Service.\n\nIf you have signed a separate written agreement with us that expressly overrides these Terms (for example an enterprise order form), that agreement prevails to the extent of any conflict. Otherwise, if there is a conflict between these Terms and a document incorporated by reference, these Terms prevail, except that the Data Processing Agreement prevails on matters of personal data protection and the Billing Terms prevail on matters of fees, payment and refunds.',
        },
        {
          id: 'definitions',
          heading: '2. Definitions',
          summary: 'Key words used throughout these Terms, such as School, Learner and Customer Content.',
          body: 'In these Terms:\n\n- **Account** means the account you create to access the Service, including any workspace, school and team-member logins within it.\n- **Authorised User** means an individual you allow to access the Service under your Account, such as an owner, administrator, instructor, moderator or other team member.\n- **Customer Content** means all content, data and materials that you, your Authorised Users or your Learners upload, create, submit or make available through the Service, including courses, lessons, videos, files, quizzes, community posts, emails, site pages, branding and Learner Data.\n- **Learner** means any person who visits, registers with, buys from or takes part in your School, including students, members, attendees, subscribers and community members.\n- **Learner Data** means personal data about Learners that we process on your behalf in providing the Service.\n- **Order** means the plan, add-ons and other purchases you select in the Service or in a written order form.\n- **Plan** means the subscription tier and billing period you choose, as described on our pricing page and in your Account.\n- **School** means the branded site, mobile app, community and associated features you build and operate with the Service, whether on a subdomain we provide or on your own domain.\n- **Third-Party Service** means any product, service, integration, app or website that is not provided by us, including services you connect to the Service using credentials, API keys or OAuth.\n- **AI Features** means features of the Service that use machine-learning models, including the course outline and lesson assistant, captions and transcription, the learner AI tutor and the dashboard support assistant.\n\nHeadings are for convenience only. **Including** means including without limitation.',
        },
        {
          id: 'eligibility',
          heading: '3. Eligibility',
          summary: 'You must be at least {{min_age}} and use the Service for business or professional purposes.',
          body: 'To create an Account you must:\n\n1. be at least {{min_age}} years old and have the legal capacity to enter into a binding contract;\n2. use the Service for the purposes of your trade, business, craft or profession, including educational, non-profit and public-sector teaching activities;\n3. not be barred from receiving the Service under the laws of any applicable jurisdiction, including sanctions laws (see [section 27](#export-controls)); and\n4. not have had an Account previously terminated by us for a material breach of these Terms, unless we have agreed in writing that you may return.\n\nThe Service is designed for organisations and professional creators. Learners do not need an Account with us: they register with, and contract with, your School. Where you allow younger people to join your School, you are responsible for setting an appropriate minimum age, obtaining any required parental or guardian consent and complying with the laws that protect children (see [section 10](#schools-and-learners)).',
        },
      ],
    },
    {
      key: 'billing',
      title: 'Subscription, Billing & Refund Terms',
      description: 'How subscriptions, trials, renewals, price changes, taxes, cancellations and refunds work for our platform plans.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'scope',
          heading: '1. About these terms',
          summary:
            'These terms explain how you pay for your subscription and how cancellations and refunds work. They are part of our Terms of Service.',
          body: "These Subscription, Billing & Refund Terms (the **Billing Terms**) apply to every subscription, add-on and paid service you buy from {{company.legal_name}} (**{{company.name}}**, **we**, **us**). They form part of, and are incorporated into, our [Terms of Service](/legal/terms). Capitalised words not defined here have the meaning given in the Terms of Service.\n\nThese Billing Terms cover what you pay us for the platform. They do **not** govern the prices, refunds or taxes on your own sales to Learners: those are set by you, in your School's own refund policy and terms, and processed through your own payment account (see section 11 of the [Terms of Service](/legal/terms#payments-to-schools)).",
        },
        {
          id: 'plans-and-cycles',
          heading: '2. Plans and billing cycles',
          summary:
            'You choose a Plan and pay for it in advance every month or every year. Yearly billing is offered first and costs less per month.',
          body: '**Plans.** Our Plans, their features and their limits (for example the number of team members, courses, contacts, storage, video hours or included usage) are described on our pricing page and in your dashboard. The Plan you buy is the one described at the time of purchase.\n\n**Billing cycles.** Plans are billed in advance on a monthly or yearly cycle. At checkout the yearly cycle is preselected because it is discounted compared with paying monthly; you can choose monthly billing instead where it is offered. Your billing period starts on the day your paid subscription starts (or on the day your trial converts) and renews on the same day of each following month or year.\n\n**Fees.** Prices are shown before you buy, together with the billing cycle, the currency and whether tax will be added. The amount charged on each renewal is the price of your Plan and any recurring add-ons at that time, plus applicable taxes, minus any discount or credit that applies.\n\n**Discounts and promotions.** Promotional prices and coupons apply only for the period and on the conditions stated when they are offered. Unless stated otherwise, when a promotion ends your subscription renews at the then-current standard price for your Plan. Discounts cannot be combined unless we say so, and have no cash value.',
        },
        {
          id: 'trials',
          heading: '3. Free trials and card verification',
          summary:
            'Trials need a valid card. We place a small verification charge that is refunded straight away, and each card can be used for one trial only. If you do not cancel before the trial ends, your paid Plan starts.',
          body: '**Card required.** To start a free trial you must add a valid payment card or other accepted payment method. This helps us prevent abuse and lets your School continue without interruption when the trial ends.\n\n**Verification charge.** When you add your card we make a small verification charge to confirm that the card is valid and belongs to an account in good standing. The verification charge is refunded automatically and immediately after it succeeds; depending on your bank, the refund may take a few business days to appear on your statement. It is not a fee.\n\n**One trial per customer.** Each customer, and each payment card, is eligible for one free trial. We may decline a trial, or end it early, where we reasonably believe that the same person, organisation or card has already had one, or that the trial is being used to abuse the Service.\n\n**End of the trial.** We will remind you before your trial ends, by email and in your dashboard. Unless you cancel before the end of the trial, your subscription to the Plan and billing cycle you selected starts automatically when the trial ends and we charge your payment method for the first billing period. If you cancel during the trial, you will not be charged.\n\n**Trial limits.** Some features, such as sending campaigns to large audiences, custom sending domains, payouts or high-volume AI and SMS usage, may be limited or unavailable during a trial to prevent abuse.',
        },
      ],
    },
    {
      key: 'privacy',
      title: 'Privacy Policy',
      description:
        'How we collect, use, share and protect personal data about our customers, their teams and visitors, and the privacy rights you have.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'who-we-are',
          heading: '1. Who we are and what this policy covers',
          summary:
            "This policy explains how {{company.legal_name}} handles personal data about our customers, their teams, our website visitors and partners. Learners' data inside a school is controlled by that school.",
          body: '{{company.legal_name}} (**{{company.name}}**, **we**, **us**, **our**), {{company.address}}, provides a hosted platform that creators and organisations (**schools**, our customers) use to build branded sites and to sell and deliver online courses, memberships, communities, live classes and other learning products.\n\nThis Privacy Policy explains how we collect, use, share and protect personal data when we act as a **controller**, which is the case for:\n\n- people who create or manage a school account (owners, administrators, instructors and other team members) and their billing contacts;\n- visitors to our own websites (such as {{company.website}}), people who contact us, sign up for webinars or newsletters, or apply for our partner programme; and\n- people who use our console, support channels, community or events.\n\nIt also explains, in [section 14](#learner-data), how we handle the personal data of **learners** — people who visit, register with or buy from a school. For that data the school is the controller and we act as its processor.\n\nIf you have questions, you can contact us at {{privacy.email}}.',
        },
        {
          id: 'roles',
          heading: '2. Controller and processor roles',
          summary:
            "We decide how your account and billing data are used, so we are its controller. For learners' data, the school decides and we only process it on the school's instructions.",
          body: "Data-protection laws such as the EU and UK General Data Protection Regulation (**GDPR**) and the California Consumer Privacy Act as amended by the CPRA (**CCPA**) distinguish between organisations that decide why and how personal data is processed (**controllers**, or **businesses** under the CCPA) and organisations that process data on their behalf (**processors**, or **service providers**).\n\n| Data | Our role | Who to contact |\n|---|---|---|\n| School account, team-member, billing and support data | Controller | Us, at {{privacy.email}} |\n| Visitors to our websites, prospects, newsletter and event sign-ups | Controller | Us, at {{privacy.email}} |\n| Partner (referral) programme applicants and partners | Controller | Us, at {{privacy.email}} |\n| Learners' data, school website visitors, contacts imported by a school, and content uploaded to a school | Processor on behalf of the school | The school |\n| Security and abuse-prevention data across the platform | Controller | Us, at {{privacy.email}} |\n\nOur processing on behalf of schools is governed by our [Data Processing Agreement](/legal/dpa) with each school.",
        },
        {
          id: 'contacts',
          heading: '3. Data protection officer and representatives',
          summary: 'You can reach our data protection officer and our EU and UK representatives with any privacy question.',
          body: '- **Data protection officer:** {{privacy.dpo}}\n- **Representative in the European Union** (Article 27 GDPR): {{privacy.eu_representative}}\n- **Representative in the United Kingdom** (Article 27 UK GDPR): {{privacy.uk_representative}}\n- **Privacy team:** {{privacy.email}}\n- **Postal address:** {{company.legal_name}}, {{company.address}}',
        },
        {
          id: 'how-we-use',
          heading: '5. How we use personal data and our legal bases',
          summary:
            'We use your data to provide and secure the platform, bill you, support you, improve our service, keep you informed and meet legal obligations. Each use has a legal basis under the GDPR.',
          body: 'We use personal data for the purposes below. Where the GDPR or UK GDPR applies, we rely on the legal bases shown.\n\n| Purpose | Examples | Legal basis (GDPR Art. 6) |\n|---|---|---|\n| Provide the service | Create and run your account and school, authenticate you, process your instructions, deliver features | Performance of a contract (6(1)(b)) |\n| Billing and payments | Trials and card verification, subscriptions, invoices, usage charges, collecting overdue amounts | Contract (6(1)(b)); legal obligation for tax records (6(1)(c)) |\n| Customer support | Answer questions, troubleshoot, operate the support assistant and support desk | Contract (6(1)(b)); legitimate interests in helping users (6(1)(f)) |\n| Security and fraud prevention | Detect and prevent unauthorised access, abuse, spam, fraud, trial abuse and malware; keep audit logs | Legitimate interests in protecting our service, customers and learners (6(1)(f)); legal obligation (6(1)(c)) |\n| Service communications | Security alerts, billing notices, changes to terms, outage notices | Contract (6(1)(b)); legal obligation (6(1)(c)) |\n| Product improvement | Understand how features are used, fix bugs, measure performance, develop new features, using aggregated or pseudonymised data where possible | Legitimate interests in improving our service (6(1)(f)) |\n| Marketing to customers | Product news, tips and offers to existing customers | Legitimate interests (6(1)(f)), with an opt-out in every message; consent where required |\n| Marketing to prospects | Newsletters, webinar invitations | Consent (6(1)(a)), or legitimate interests for business contacts where permitted |\n| Partner programme | Track referrals, calculate and pay commissions | Contract (6(1)(b)); legal obligation (6(1)(c)) |\n| Legal compliance and enforcement | Respond to lawful requests, enforce our terms, handle content reports and appeals, establish or defend claims | Legal obligation (6(1)(c)); legitimate interests (6(1)(f)) |\n| Corporate transactions | Due diligence and completion of a merger, acquisition or sale | Legitimate interests (6(1)(f)) |\n\nWhere we rely on **legitimate interests**, we have balanced our interests against your rights and freedoms; you can ask us for more information and you have the right to object (see [section 12](#your-rights)). Where we rely on **consent**, you can withdraw it at any time without affecting the lawfulness of earlier processing.\n\nIf you do not provide the data we need to create your account or to bill you, we cannot provide the service.',
        },
      ],
    },
    {
      key: 'cookies',
      title: 'Cookie Policy',
      description: 'Which cookies and similar technologies our websites and dashboard use, why, and how you can control them.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'about',
          heading: '1. About this policy',
          summary:
            'This policy explains the cookies and similar technologies used on our websites and dashboard, and how you can control them.',
          body: 'This Cookie Policy explains how {{company.legal_name}} (**{{company.name}}**, **we**, **us**) uses cookies and similar technologies on our marketing website ({{company.website}}), our sign-up and sign-in pages, the school dashboard and the console (together, our **Sites**). It should be read together with our [Privacy Policy](/legal/privacy), which explains how we handle personal data more generally.\n\nThis policy does **not** cover the sites that schools build with our platform. Each school decides which cookies and trackers its own site uses and publishes its own cookie policy (see [section 6](#school-sites)).',
        },
        {
          id: 'what-are-cookies',
          heading: '2. What cookies are',
          summary:
            'Cookies are small text files a website stores in your browser so it can remember things, such as that you are signed in.',
          body: 'A **cookie** is a small text file that a website places in your browser when you visit. It lets the site recognise your browser on later requests, for example to keep you signed in or to remember a choice you made. Cookies set by the site you are visiting are **first-party cookies**; cookies set by another domain are **third-party cookies**. **Session cookies** are deleted when you close your browser, while **persistent cookies** remain until they expire or you delete them.\n\nSimilar technologies include **local storage** and **session storage** in your browser, **pixels** (tiny images that report when a page or email is opened) and **SDKs** in mobile apps. In this policy we refer to all of them as cookies.',
        },
        {
          id: 'consent',
          heading: '3. Our approach and your consent',
          summary:
            'By default we use only cookies that are strictly necessary. We ask for your consent before using anything else where the law requires it.',
          body: 'The EU ePrivacy Directive, the UK Privacy and Electronic Communications Regulations and similar laws allow a website to store or access information on your device without consent only where this is **strictly necessary** to provide a service you have requested. All other cookies require your prior, informed consent.\n\nOur approach is privacy-first:\n\n- **By default our Sites use only strictly necessary cookies.** They are needed for security, to sign you in and to complete sign-up, and they cannot be switched off.\n- **Our own visit statistics are cookieless.** We count page views on our marketing website without cookies and without identifying or tracking you across sites.\n- **Optional cookies are off until you agree.** If you are in the European Economic Area, the United Kingdom or Switzerland, the partner referral cookie (which credits a partner who referred you) and any other non-essential cookie are set only after you accept them in our cookie banner. Elsewhere we apply the choices required by local law and honour Global Privacy Control signals (see [section 8](#gpc)).\n- **We do not use advertising cookies** or allow third parties to track you across our Sites for behavioural advertising.\n\nYou can withdraw or change your consent at any time using the **Cookie settings** link in the footer of our website. Withdrawing consent does not affect the lawfulness of anything we did before you withdrew it.',
        },
        {
          id: 'cookie-list',
          heading: '5. Cookies we use',
          summary: 'The table below lists the cookies currently set on our Sites, generated from our configuration.',
          body: "The table below lists the cookies and similar technologies currently used on our Sites, with their purpose, provider, category and duration. It is generated automatically from what is actually configured, so it stays up to date.\n\n{{cookies_table}}\n\nPayment pages may set cookies from our payment processors ({{payment_processors}}) that are strictly necessary for fraud prevention and secure payment. These are governed by the processors' own cookie notices.",
        },
      ],
    },
    {
      key: 'dpa',
      title: 'Data Processing Agreement',
      description:
        'Our GDPR Article 28 data processing agreement, including Standard Contractual Clauses and security measures, for personal data we process for schools.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'parties',
          heading: '1. Parties and how this DPA applies',
          summary:
            "This agreement sets the rules for how we process your learners' and other personal data on your behalf. It applies automatically when you accept our Terms of Service.",
          body: 'This Data Processing Agreement (**DPA**) is entered into between the customer that has accepted the [Terms of Service](/legal/terms) (the **Customer**, **you**) and {{company.legal_name}}, {{company.address}} (**{{company.name}}**, **we**, **us**). It forms part of, and is incorporated by reference into, the Terms of Service or other written agreement between you and us for the provision of the Service (the **Agreement**).\n\nThis DPA takes effect on the date you accept the Agreement and requires no separate signature. Your acceptance of the Agreement, recorded electronically with the version of this DPA in force at that time, constitutes execution of this DPA and of the Standard Contractual Clauses referred to in [section 13](#transfers). If you need a countersigned copy for your records, contact {{legal.email}}.\n\nThis DPA reflects the requirements of Article 28 of the EU General Data Protection Regulation (Regulation (EU) 2016/679, **GDPR**), the UK GDPR and Data Protection Act 2018, the Swiss Federal Act on Data Protection (**FADP**), and US state privacy laws including the California Consumer Privacy Act as amended (**CCPA**).',
        },
        {
          id: 'definitions',
          heading: '2. Definitions',
          summary: 'Terms like controller, processor and personal data breach have the meaning given by data-protection law.',
          body: 'In this DPA:\n\n- **Data Protection Laws** means all laws relating to the processing of personal data that apply to a party in connection with the Agreement, including the GDPR, the UK GDPR, the FADP, the EU ePrivacy Directive as implemented nationally and the CCPA and other US state privacy laws.\n- **Customer Personal Data** means personal data contained in Customer Content (as defined in the Agreement), including Learner Data, that we process on your behalf in providing the Service.\n- **Subprocessor** means any third party we engage to process Customer Personal Data.\n- **Security Incident** or **Personal Data Breach** means a breach of security leading to the accidental or unlawful destruction, loss, alteration, unauthorised disclosure of, or access to, Customer Personal Data transmitted, stored or otherwise processed by us or our Subprocessors.\n- **Standard Contractual Clauses** or **SCCs** means the standard contractual clauses annexed to European Commission Implementing Decision (EU) 2021/914.\n- **UK Addendum** means the International Data Transfer Addendum to the EU Commission Standard Contractual Clauses issued by the UK Information Commissioner under section 119A of the Data Protection Act 2018.\n\n**Controller**, **processor**, **data subject**, **personal data**, **processing**, **supervisory authority**, **business**, **service provider**, **sell** and **share** have the meanings given in the applicable Data Protection Laws. Other capitalised terms have the meanings given in the Agreement.',
        },
        {
          id: 'roles-and-scope',
          heading: '3. Scope and roles of the parties',
          summary:
            "You are the controller of your learners' data and we are your processor. If you act for someone else, we are a sub-processor.",
          body: '**Roles.** For Customer Personal Data, you are the controller (or a processor acting on behalf of a third-party controller, in which case we are your sub-processor) and we are your processor. Details of the processing are set out in [Annex I](#annex-i).\n\n**Out of scope.** This DPA does not apply to personal data for which we are an independent controller, such as data about your Account, Authorised Users, billing and support relationship with us, data on our own websites, and data we process to secure the platform and prevent fraud and abuse. That data is described in our [Privacy Policy](/legal/privacy).\n\n**Your responsibilities.** You are responsible for: (a) the lawfulness of the processing of Customer Personal Data, including having an appropriate legal basis and giving data subjects the information required by Data Protection Laws; (b) obtaining any consents required, for example for marketing messages or for optional cookies and trackers you enable on your School; (c) the accuracy and quality of Customer Personal Data; and (d) ensuring that your instructions comply with Data Protection Laws. If you act as processor for a third-party controller, you warrant that your instructions, including the appointment of us as sub-processor, have been authorised by that controller.',
        },
        {
          id: 'annex-i',
          heading: 'Annex I – Details of processing',
          summary: 'What data we process for you, about whom, why and for how long.',
          body: "### A. List of parties\n\n- **Data exporter:** the Customer, as identified in its Account. Contact: the Account Owner and any privacy contact set in the Service. Role: controller (or processor on behalf of a third-party controller). Activities: use of the Service to operate the Customer's School.\n- **Data importer:** {{company.legal_name}}, {{company.address}}. Contact: {{privacy.email}}; data protection officer: {{privacy.dpo}}. Role: processor (or sub-processor). Activities: provision of the Service under the Agreement.\n\n### B. Description of processing\n\n| Item | Description |\n|---|---|\n| Subject matter | Provision of a hosted platform for building and operating online schools, as described in the Agreement. |\n| Duration | The term of the Agreement plus the period until deletion described in section 11 of this DPA. |\n| Frequency | Continuous. |\n| Nature of processing | Collection, recording, organisation, structuring, storage, hosting, adaptation, retrieval, consultation, transcoding, transcription, use, disclosure by transmission (including to integrations the Customer connects), alignment, combination, restriction, erasure and destruction. |\n| Purposes | Hosting and delivering the Customer's School, courses, memberships, products, communities, live classes and mobile app; processing enrolments, orders and subscriptions through the Customer's payment account; sending email, SMS, WhatsApp and push messages on the Customer's instructions; issuing certificates and assessing quizzes and assignments; providing AI Features the Customer enables; analytics and reporting for the Customer; customer support; security, backup and disaster recovery; and compliance with law. |\n| Categories of data subjects | Learners (students, members, customers, community members, live-class attendees) and prospective learners; visitors to the Customer's School site; contacts and leads the Customer imports or collects through forms; the Customer's affiliates and instructors who are not Authorised Users; other individuals whose data the Customer uploads. |\n| Categories of personal data | Identification and contact data (name, email, phone, username, profile photo); account data (hashed passwords, sign-in and SSO identifiers, preferences, language, time zone); learning data (enrolments, progress, quiz answers and scores, assignments, certificates, notes, XP and streaks); community and communications content (posts, comments, messages, live-chat and AI tutor conversations); commerce data (orders, subscriptions, invoices, coupon use, limited payment-method details from the payment provider; no full card numbers); marketing data (consents, subscription status, email and message engagement); technical data (IP address, device and browser information, approximate location, page views and events within the School); audio and video recordings where the Customer records live classes or learners upload media; any other data the Customer chooses to upload. |\n| Special categories | None intended. The Customer must not upload special categories of personal data or criminal-offence data unless necessary for its School, lawful and appropriate given the security measures in Annex II. |\n| Retention | As configured by the Customer in the Service, and in any event until deletion in accordance with section 11 of this DPA. |\n| Subprocessor transfers | As described on the Subprocessors page, for the subject matter, nature and duration described there. |\n\n### C. Competent supervisory authority\n\nThe supervisory authority determined in accordance with Clause 13 of the SCCs.",
        },
      ],
    },
    {
      key: 'subprocessors',
      title: 'Subprocessors',
      description: 'The third-party providers that help us run the platform and may process personal data on behalf of our customers.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'about',
          heading: '1. About this list',
          summary: 'These are the companies that help us run the platform and may process personal data we hold for schools.',
          body: "A **subprocessor** is a third party that {{company.legal_name}} engages to help provide the {{company.name}} service and that may process personal data on behalf of our customers (schools). This page lists our current subprocessors. It forms Annex III of our [Data Processing Agreement](/legal/dpa) and of the Standard Contractual Clauses incorporated into it.\n\nWe also use some of these providers for data we control ourselves, such as our customers' account and billing data, as described in our [Privacy Policy](/legal/privacy).",
        },
        {
          id: 'list',
          heading: '2. Current subprocessors',
          summary:
            'The table shows each provider, what it does, where it processes data and whether it applies to every school or only when a feature is used.',
          body: 'The table below is generated from the providers actually in use on our platform and is kept up to date automatically when our configuration changes.\n\n{{subprocessors_table}}\n\n**Data residency.** Where a school selects a data region (for example the EU, Frankfurt), its content is stored at rest in that region. Some providers, such as email and message delivery, payment processing and AI providers, may need to process data in other locations to deliver the specific feature; the table indicates where each provider processes data. Transfers outside the European Economic Area, the UK and Switzerland are protected by the safeguards described in section 13 of our [Data Processing Agreement](/legal/dpa#transfers).\n\n**AI providers.** Our AI providers process inputs and outputs only to provide the AI features a school uses. They are contractually prohibited from using that data to train their models and retain it, if at all, only for a short period for abuse monitoring and legal compliance.',
        },
        {
          id: 'vetting',
          heading: '3. How we choose and monitor subprocessors',
          summary:
            'Before we use a provider we check its security and privacy practices, sign a data-protection contract with it and review it regularly.',
          body: "Before engaging a subprocessor we:\n\n- assess its security, privacy and reliability, including its certifications (such as ISO/IEC 27001 or SOC 2), security documentation and incident history;\n- confirm that it only receives the minimum data needed for its function;\n- sign a written agreement that imposes data-protection obligations at least as protective as those in our Data Processing Agreement, including confidentiality, security measures, assistance, breach notification and deletion at the end of the service; and\n- put appropriate safeguards in place for any international transfer.\n\nWe review our subprocessors periodically and when their services or circumstances change. We remain responsible for our subprocessors' compliance with our obligations.",
        },
      ],
    },
    {
      key: 'acceptable-use',
      title: 'Acceptable Use Policy',
      description: 'The rules for content and conduct on our platform, how to report violations and how we enforce them.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'about',
          heading: '1. About this policy',
          summary:
            'These are the rules for what can and cannot be done on the platform. They apply to schools, their teams and their learners.',
          body: "This Acceptable Use Policy (**AUP**) sets out the rules for using the {{company.name}} platform. It forms part of our [Terms of Service](/legal/terms) and applies to every customer (school), every member of a school's team and, through each school's own terms, to learners and anyone else who uses a school site, community or app hosted on our platform.\n\nSchools are responsible for the content they publish and sell, and for moderating the content their learners post. If you see something that breaks these rules, please report it at [/report](/report).\n\nThe examples below are not exhaustive. We may act against content or conduct that is similar in nature or that we reasonably consider harmful to people, to our platform or to other customers.",
        },
        {
          id: 'illegal',
          heading: '2. Illegal content and activity',
          summary: 'Do not use the platform for anything that is illegal where you are, where your learners are or where we operate.',
          body: 'You must not use the platform to publish, sell, store or transmit content, or to carry out activity, that is illegal under applicable law, including content that:\n\n- infringes intellectual property rights, such as pirated courses, copied videos, software or e-books, resold private label rights material without the right to do so, or counterfeit goods (see our [Copyright & Takedown Policy](/legal/copyright));\n- violates privacy or data-protection rights, such as publishing personal data without a lawful basis, doxxing, or covertly recording people;\n- is defamatory, or discloses trade secrets or other confidential information without authorisation;\n- facilitates or promotes terrorism or violent extremism, or provides material support to organisations designated as terrorist; or\n- breaches sanctions or export-control laws.',
        },
        {
          id: 'child-safety',
          heading: '3. Child safety (zero tolerance)',
          summary:
            'Any content that sexualises or exploits children is banned. We remove it immediately, close the account and report it to the authorities.',
          body: 'We have **zero tolerance** for child sexual abuse material (CSAM) and for any content or conduct that sexualises, grooms, exploits or endangers children. This includes real, drawn, computer-generated and AI-generated material and any links to such material.\n\nWhen we become aware of such content we remove it, preserve the evidence as required by law, permanently terminate the associated accounts without warning and report it to the National Center for Missing & Exploited Children (NCMEC) and to the competent law-enforcement authorities. If you encounter such content, report it immediately at [/report](/report) and do not download or share it.\n\nSchools that offer courses to minors must also follow the safeguarding obligations in section 10 of our [Terms of Service](/legal/terms#schools-and-learners), including appropriate moderation of communities and messaging.',
        },
      ],
    },
    {
      key: 'copyright',
      title: 'Copyright & Takedown (DMCA) Policy',
      description:
        'How rights holders report infringing content on our platform, how schools respond, and our repeat infringer and EU notice procedures.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'about',
          heading: '1. Our approach',
          summary:
            'We respect intellectual property and remove infringing content when we receive a valid notice. Schools are responsible for having the rights to what they publish.',
          body: '{{company.legal_name}} (**{{company.name}}**, **we**) respects the intellectual property rights of others and requires the schools that use our platform to do the same. Schools are responsible for ensuring they own or have licensed everything they publish and sell, including course videos, slides, e-books, images, music, fonts and software.\n\nThis policy explains how rights holders can tell us about content they believe infringes their copyright or other rights, how schools can respond, and how we deal with repeat infringers. It applies to content hosted on our platform, including school sites, courses, communities and mobile apps. It is part of our [Terms of Service](/legal/terms) and our [Acceptable Use Policy](/legal/acceptable-use).\n\n**Contact the school first.** Because each school controls its own content, it is often quickest to contact the school directly, through its support page or the contact details in its legal notice. If that does not resolve the issue, or you prefer not to, send us a notice as described below.',
        },
        {
          id: 'dmca-notice',
          heading: '2. How to submit a copyright notice (DMCA)',
          summary:
            'Send a written notice to our copyright agent that includes all of the information required by law, so that we can act on it.',
          body: "If you believe that content on our platform infringes your copyright, you may send a written notice under the US Digital Millennium Copyright Act (17 U.S.C. § 512(c)(3)) to our designated agent. To be effective, the notice must include:\n\n1. a physical or electronic signature of the copyright owner or a person authorised to act on their behalf;\n2. identification of the copyrighted work claimed to have been infringed, or, if multiple works are covered by a single notice, a representative list of such works;\n3. identification of the material claimed to be infringing, with information reasonably sufficient for us to locate it — **please provide the specific URL(s)** of the course, lesson, page or file, not only the school's home page;\n4. your contact information, including your name, postal address, telephone number and email address;\n5. a statement that you have a good-faith belief that use of the material in the manner complained of is not authorised by the copyright owner, its agent or the law; and\n6. a statement that the information in the notice is accurate and, under penalty of perjury, that you are the copyright owner or authorised to act on the owner's behalf.\n\nYou can submit a notice through our report form at [/report](/report), or send it to our designated copyright agent:\n\n- **Designated agent:** {{copyright.agent}}\n- **Email:** {{copyright.email}}\n\nNotices that do not substantially comply with these requirements may not be acted on. Please note that we forward a copy of each notice, including your name and contact details, to the affected school, and we may share notices with the Lumen database or similar transparency projects with personal contact details removed.",
        },
        {
          id: 'what-happens',
          heading: '3. What happens after we receive a notice',
          summary:
            'We review the notice, remove or disable access to the content if it is valid, and tell the school why and how it can respond.',
          body: "When we receive a valid notice, we will:\n\n1. review the notice and, if it is complete, act expeditiously to remove or disable access to the identified material;\n2. notify the affected school, provide a copy of the notice and a statement of the reasons for our action, and explain how it can submit a counter-notice or appeal; and\n3. record the notice against the school's account for the purposes of our repeat infringer policy.\n\nWhere the school itself has removed the content after being contacted, we will confirm this to you. We do not decide disputes about the ownership of intellectual property; where the facts are disputed, the parties may need to resolve the matter in court.",
        },
      ],
    },
    {
      key: 'accessibility',
      title: 'Accessibility Statement',
      description: 'Our commitment to accessibility, the standard we aim to meet, known limitations and how to report a barrier.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'commitment',
          heading: '1. Our commitment',
          summary:
            'We want everyone, including people with disabilities, to be able to use our websites, dashboard and the school sites built on our platform.',
          body: '{{company.legal_name}} is committed to making the {{company.name}} platform accessible to as many people as possible, including people with visual, hearing, motor, speech and cognitive disabilities. This statement applies to our marketing website ({{company.website}}), the sign-up and sign-in pages, the school dashboard and console, our mobile apps, and the standard school site, learner area and course player that schools build with our platform.',
        },
        {
          id: 'status',
          heading: '2. Conformance status',
          summary: 'We aim to meet {{accessibility.standard}}. Our platform is currently {{accessibility.status}} with that standard.',
          body: 'We aim to conform to the Web Content Accessibility Guidelines (WCAG): our target is **{{accessibility.standard}}**, which also forms the basis of the European standard EN 301 549. Based on our latest assessment, the platform is **{{accessibility.status}}** with this standard, which means that some parts may not yet fully meet it. The known limitations are listed in [section 4](#limitations).',
        },
        {
          id: 'measures',
          heading: '3. What we do',
          summary: 'Accessibility is part of how we design, build and test the platform.',
          body: '- **Design:** sufficient colour contrast in light and dark themes, visible focus indicators, text that can be resized to 200% and reflowed at narrow widths without loss of content, and support for reduced-motion preferences (our animations respect the "reduce motion" setting).\n- **Build:** semantic HTML, landmarks and logical heading structure, labelled form fields with clear error messages, ARIA only where native elements are not enough, full keyboard operation with skip links, and accessible names for controls.\n- **Media:** the course player supports captions and transcripts, keyboard controls and adjustable playback speed; schools can generate captions automatically with our AI captioning and edit them.\n- **Authoring tools for schools:** prompts and fields for image alternative text, heading structure in the page and lesson editors, accessible default themes and contrast checks, so schools can create accessible content.\n- **Testing:** automated accessibility checks in our development pipeline, manual keyboard and screen-reader testing of key journeys (sign-up, checkout, course player, community) and review of new features before release.\n- **People:** accessibility guidance and training for our design, engineering and support teams.',
        },
      ],
    },
    {
      key: 'imprint',
      title: 'Legal Notice (Imprint)',
      description: 'Provider identification and contact details for our website, as required by German and EU law.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'provider',
          heading: 'Service provider',
          summary: '',
          body: 'Information pursuant to § 5 of the German Digital Services Act (DDG) and Article 5 of the EU Electronic Commerce Directive (2000/31/EC):\n\n**{{company.legal_name}}**, {{company.address}}\n\n**Represented by:** {{company.representative}}',
        },
        {
          id: 'contact',
          heading: 'Contact',
          summary: '',
          body: '- **Email:** {{support.email}}\n- **Phone:** {{company.phone}}\n- **Website:** {{company.website}}\n- **Contact form:** [/contact](/contact)',
        },
        {
          id: 'register',
          heading: 'Register and tax details',
          summary: '',
          body: '- **Company register entry:** {{company.registration_number}}\n- **VAT identification number:** {{company.vat_id}}\n- **Country of establishment:** {{company.country}}',
        },
      ],
    },
  ],
  template: [
    {
      key: 'terms',
      title: 'Terms of Use',
      description:
        'The terms that apply when you learn with {{school.name}}: accounts, purchases, subscriptions, refunds, course access, certificates and conduct.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'about-these-terms',
          heading: '1. About these terms',
          summary:
            'These terms are the agreement between you and {{company.name}} when you use this site, buy from us or learn with us. By creating an account, buying or using the site you accept them.',
          body: 'These Terms of Use ("**Terms**") govern your use of the {{school.name}} website at {{school.url}}, our mobile app, and every course, membership, product, live session, community space and other service we offer through them (together, the "**Services**").\n\nThe Services are provided by **{{company.legal_name}}** (trading as {{company.name}}), {{company.address}} ("**we**", "**us**", "**our**"). "**You**" means the person who uses the Services or, where you buy on behalf of someone else or an organisation, both you and that person or organisation.\n\nBy creating an account, completing a purchase or otherwise using the Services, you confirm that you have read and accept these Terms, our [Privacy Policy](/privacy), our [Refund Policy](/refund-policy), our [Cookie Policy](/cookie-policy) and, where you use our community features, our [Community Guidelines](/community-guidelines). Those documents form part of these Terms. All of our legal documents are collected on our [legal page](/legal).\n\nIf you do not agree with these Terms, please do not use the Services.\n\nThis version of the Terms is version {{document.version}} and takes effect on {{effective_date}}.',
        },
        {
          id: 'who-provides-the-services',
          heading: '2. Who provides the Services',
          summary: 'We are the school and the seller. {{platform.name}} provides the technology that runs this site on our behalf.',
          body: "We create, sell and are responsible for the courses and other Services offered on this site. When you buy from us, your contract is with {{company.legal_name}}, not with anyone else.\n\nThis site is built and hosted on **{{platform.name}}**, a course platform operated by {{platform.legal_name}}. {{platform.name}} provides the software, hosting, payment integration and security of the site and processes personal data on our behalf, as our processor. {{platform.name}} is not the seller of our courses and is not a party to your contract with us. The platform's own terms are available at {{platform.terms_url}} and its privacy policy at {{platform.privacy_url}}.\n\nIf you have a question about a course, a purchase or your account, contact us — not {{platform.name}} — at {{support.email}} or through our [contact page](/contact).",
        },
        {
          id: 'eligibility-and-minors',
          heading: '3. Eligibility and minors',
          summary:
            'You must be at least {{min_age}} to create an account. Younger learners may only use the Services with the consent and supervision of a parent or guardian.',
          body: "You must be at least **{{min_age}} years old** to create an account and to buy from us on your own.\n\nIf you are under {{min_age}} (or under the age of majority where you live), you may use the Services only:\n\n- with the consent of your parent or legal guardian, who must agree to these Terms on your behalf; and\n- under their supervision, with any purchase made by them or with their permission.\n\nA parent or guardian who allows a minor to use the Services is responsible for the minor's use of them, including any purchases and content they post. If we learn that an account was created by a person under {{min_age}} without that consent, we may suspend the account and ask for confirmation, or close it and delete the personal data in line with our [Privacy Policy](/privacy).\n\nYou also confirm that you are not barred from receiving the Services under the laws that apply to you, including sanctions laws.",
        },
      ],
    },
    {
      key: 'privacy',
      title: 'Privacy Policy',
      description: 'How {{school.name}} collects, uses, shares and protects your personal data, and how to exercise your privacy rights.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'who-we-are',
          heading: '1. Who we are',
          summary:
            '{{company.legal_name}} decides how your personal data is used on this site and is responsible for it. {{platform.name}} runs the site for us as our processor.',
          body: 'This Privacy Policy explains how **{{company.legal_name}}** (trading as {{company.name}}), {{company.address}} ("**we**", "**us**"), collects, uses and protects personal data when you visit {{school.url}}, use our mobile app, create an account, buy from us or learn with us.\n\nWe are the **controller** of your personal data: we decide why and how it is used. Our site and app are hosted and operated by **{{platform.name}}** ({{platform.legal_name}}), which processes personal data only on our instructions under a data processing agreement, as our **processor**. {{platform.name}}\'s own privacy policy ({{platform.privacy_url}}) covers only the limited data it handles for its own purposes, such as keeping the platform secure.\n\nThis policy applies together with our [Terms of Use](/terms) and our [Cookie Policy](/cookie-policy). It was last updated on {{last_updated}}.',
        },
        {
          id: 'how-to-contact-us-about-privacy',
          heading: '2. How to contact us about privacy',
          summary: 'Write to {{privacy.email}} with any privacy question or request.',
          body: '- Privacy contact: {{privacy.email}}\n- Data Protection Officer: {{privacy.dpo}}\n- Postal address: {{company.legal_name}}, {{company.address}}\n- Representative in the European Union (GDPR Art. 27), where required: {{privacy.eu_representative}}\n- Representative in the United Kingdom (UK GDPR Art. 27), where required: {{privacy.uk_representative}}\n\nYou can also download your data and manage your privacy choices yourself at {{privacy.request_url}}.',
        },
        {
          id: 'the-personal-data-we-collect',
          heading: '3. The personal data we collect',
          summary:
            'We collect what you give us (account, purchases, coursework, messages), what is created as you learn (progress, certificates) and limited technical data. Card details go straight to the payment provider.',
          body: "### Information you give us\n\n- **Account and profile:** name, email address, password (stored only as a secure hash), optional profile photo, display name, bio, time zone, language and notification preferences. If you sign in with Google, Apple, Microsoft or your organisation's single sign-on, we receive your name, email address and an identifier from that provider.\n- **Purchases and billing:** what you bought, prices, coupons and gift cards used, billing name and address, country, tax ID if you give one, and invoices. The payment provider gives us limited card information (such as card brand, last four digits and expiry) and the payment status. **We never receive your full card number or security code.**\n- **Coursework:** quiz answers and scores, assignment and project submissions, peer reviews you give and receive, notes, and questions you ask in lessons.\n- **Community and communications:** discussion posts, comments, reviews and ratings, messages to instructors or other learners, community profile information, and reports you make.\n- **AI tutor conversations:** the questions you ask the AI tutor and the answers it gives.\n- **Live sessions:** your registration and RSVPs, bookings, and — if you turn on your camera or microphone or use the chat in a recorded session — your image, voice and chat messages in the recording.\n- **Support:** messages and attachments you send to our support team, and survey or feedback responses (for example satisfaction scores).\n- **Marketing preferences:** whether you agreed to receive our newsletters or SMS/WhatsApp messages, and when.\n- **Forms and events:** information you enter in sign-up forms, waiting lists or webinar registrations.\n\n### Information created as you use the Services\n\n- **Learning records:** enrolments, lessons started and completed, time spent, progress, streaks and points, grades and instructor feedback, and certificates issued (with their verification code).\n- **Attendance:** when you joined and left live sessions.\n- **Email engagement:** whether our emails were delivered and, where you allow images, opened or clicked, so we can avoid sending emails that do not reach you.\n\n### Technical and device information\n\n- **Device and connection:** IP address, browser and operating system type, device identifiers (in our mobile app, including a push-notification token if you allow notifications), language, and approximate location derived from the IP address (country or city).\n- **Security logs:** sign-in times, active sessions and security events, so we can protect your account.\n- **Site usage:** pages visited and how you arrived (for example from a search engine or a partner link). Our built-in statistics count page views **without cookies** and without building a profile of you.\n- **Cookies and similar technologies:** see our [Cookie Policy](/cookie-policy). Optional analytics and advertising tools run only if you agree.\n\n### Information from others\n\n- **Your organisation**, if it gives you access to our courses (for example your name, email and group).\n- **Affiliates and partners** who referred you, so we can credit them (we receive only the referral, not their data about you).\n- **Payment providers**, about payment status, fraud signals and disputes.\n- **Other learners**, for example when they mention you in a post or review your assignment.\n\nWe do not ask for special category data (such as health information) and ask you not to share it in public spaces. If you choose to share it, for example to ask for an accessibility adjustment, we use it only for that purpose.",
        },
        {
          id: 'how-we-use-your-data-and-our-legal-bases',
          heading: '4. How we use your data and our legal bases',
          summary:
            'We use your data to provide the courses you signed up for, take payments, keep the site secure, meet legal duties and — only with your consent where required — send marketing and use optional analytics.',
          body: 'Under the EU and UK General Data Protection Regulation ("**GDPR**"), we must have a legal basis for each use of your personal data. The table below sets out our purposes and the bases we rely on.\n\n| Purpose | Data used | Legal basis |\n|---|---|---|\n| Create and manage your account, sign you in, provide courses, track progress, grade work and issue certificates | Account, learning records, coursework | Performance of our contract with you |\n| Process orders, payments, subscriptions, payment plans, gift cards and refunds | Purchases and billing, account | Performance of contract |\n| Keep invoices and accounting records, calculate and report taxes | Purchases and billing | Legal obligation |\n| Run live sessions, bookings and recordings | Live session data, account | Performance of contract; legitimate interests (making replays available to learners who missed a session) |\n| Host discussions, community spaces, reviews and peer review | Community content, coursework | Performance of contract |\n| Provide the AI tutor | AI tutor conversations, course content | Performance of contract |\n| Answer support requests and resolve complaints | Support messages, account | Performance of contract; legitimate interests |\n| Send service messages (receipts, access, security alerts, course updates, changes to our terms) | Account, email | Performance of contract; legal obligation |\n| Send study reminders and course recommendations to learners | Account, learning records | Legitimate interests (helping you finish what you started); you can turn them off at any time |\n| Send newsletters and promotional emails, SMS or WhatsApp messages | Contact details, preferences | Consent, or where the law allows, legitimate interests for similar products you bought (soft opt-in) — you can always opt out |\n| Protect accounts, prevent fraud, abuse and cheating, enforce our terms | Technical and security data, account | Legitimate interests (security and integrity of the Services); legal obligation |\n| Measure and improve our courses and site with cookieless statistics, surveys and aggregated learning data | Usage and learning records (aggregated where possible) | Legitimate interests (improving our teaching) |\n| Optional analytics and advertising pixels | Cookie and device identifiers, events | Consent (through the cookie banner) |\n| Credit affiliates who referred you | Referral data, purchase | Legitimate interests (paying our partners correctly) |\n| Comply with legal requests and defend legal claims | Any relevant data | Legal obligation; legitimate interests |\n\nWhere we rely on **legitimate interests**, we have weighed our interests against your rights and you can object at any time (see section 11). Where we rely on **consent**, you can withdraw it at any time without affecting what we did before.\n\nWhere we need data to perform our contract with you (for example your email address to create an account), we cannot provide the Services without it.',
        },
      ],
    },
    {
      key: 'refund',
      title: 'Refund Policy',
      description:
        'When and how you can get a refund from {{school.name}} for courses, subscriptions, payment plans, bundles, live sessions and gift cards.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'our-promise',
          heading: '1. Our promise',
          summary: '',
          body: '{{refund.policy_summary}}\n\nThis policy explains when and how you can get your money back from {{company.name}}. It forms part of our [Terms of Use](/terms) and **does not limit your statutory rights** as a consumer, including your right to a repair, replacement or refund when something you bought is faulty or not as described.',
        },
        {
          id: 'the-refund-window',
          heading: '2. The refund window',
          summary: 'You can ask for a refund within {{refund.window_days}} days of purchase, subject to the conditions below.',
          body: 'For one-off purchases of courses, bundles and digital products, you can request a refund within **{{refund.window_days}} days** of the date of purchase shown on your receipt.\n\n### Money-back guarantees\n\nSome courses carry their own **money-back guarantee**, shown on the course page and at checkout (for example a longer guarantee period, or a guarantee that applies if you complete the work and do not get the promised result). A course guarantee applies **in addition to** the standard refund window, on the conditions stated on the course page at the time you bought it. Where the two differ, the one that is more favourable to you applies.',
        },
        {
          id: 'when-a-refund-may-be-limited',
          heading: '3. When a refund may be limited',
          summary:
            'The window exists so you can try a course, not complete it for free. Refunds may be refused where most of a course has been consumed or a certificate has been issued.',
          body: 'We want you to be able to try a course with confidence. To keep this fair for everyone, we may decline or reduce a refund where:\n\n- you have **completed or downloaded a substantial part** of the course or product — for example most of its lessons or its downloadable files;\n- a **certificate of completion has been issued** for the course;\n- the request shows a **pattern of buying, consuming and refunding** courses, or the account has been used in breach of our [Terms of Use](/terms) (for example account sharing or copying content);\n- you have already received a refund for the same course before; or\n- the purchase was made with a **coupon or gift card** that cannot be reissued, in which case the refund is limited to the amount you actually paid.\n\nWe look at every request individually and will explain our decision. None of these limits applies where the course was faulty, not as described or not provided, or where the law gives you a right to a refund.',
        },
      ],
    },
    {
      key: 'cookies',
      title: 'Cookie Policy',
      description: 'Which cookies and similar technologies {{school.name}} uses, why, and how to change your choice at any time.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'what-cookies-are-and-why-we-use-them',
          heading: '1. What cookies are and why we use them',
          summary: 'Cookies are small files that help the site work. We use essential ones always and optional ones only if you agree.',
          body: 'Cookies are small text files that a website stores in your browser. Similar technologies — such as local storage, session storage, pixels and SDKs in our mobile app — work in a comparable way. In this policy we call them all "cookies".\n\n{{company.name}} uses cookies on {{school.url}} to:\n\n- keep you signed in and keep your account secure;\n- remember your cart, checkout and preferences;\n- understand, in aggregate, how the site is used; and\n- if you agree, measure our advertising and show you relevant ads on other sites.\n\nThis policy explains each category and how to control it. It complements our [Privacy Policy](/privacy).',
        },
        {
          id: 'your-choice-and-the-cookie-banner',
          heading: '2. Your choice and the cookie banner',
          summary: 'On your first visit a banner asks which optional cookies you accept. Nothing optional runs until you choose.',
          body: 'When you first visit the site, a banner lets you **accept all**, **reject all** or **choose** cookies by category. Rejecting is as easy as accepting. Until you make a choice, only essential cookies are used and no optional analytics or advertising tools are loaded.\n\n| Category | What it does | Needs your consent? |\n|---|---|---|\n| **Essential** | Sign-in, security, fraud prevention, cart and checkout, remembering your cookie choice, load balancing | No — the site cannot work without them |\n| **Analytics** | Helps us understand how visitors use the site so we can improve it (for example Google Analytics or Microsoft Clarity, where we use them) | Yes |\n| **Marketing** | Measures the results of our advertising and lets advertising platforms show you relevant ads (for example Meta, TikTok, LinkedIn, Google Ads or Yandex pixels, where we use them) | Yes |\n\nOur **built-in statistics** count page views without cookies and without identifying you, so they run for every visitor. They record the page, the referring site and the approximate country, and are only ever shown to us in aggregate.\n\nWe record your choice so that we do not ask on every page, and we ask again when we add new optional tools or after twelve months.',
        },
        {
          id: 'the-cookies-we-use',
          heading: '3. The cookies we use',
          summary: 'This list is generated from the tools actually enabled on this site.',
          body: 'The table below lists the cookies set on this site. It is generated automatically from the tools we have enabled, so it stays up to date:\n\n{{cookies_table}}\n\nThird-party tools listed in the analytics and marketing categories set their cookies only after you accept that category.',
        },
      ],
    },
    {
      key: 'accessibility',
      title: 'Accessibility Statement',
      description:
        'How {{school.name}} makes its site and courses accessible, current conformance, known limitations and how to ask for help.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'our-commitment',
          heading: '1. Our commitment',
          summary: 'We want everyone to be able to learn with us, including people with disabilities.',
          body: '{{company.name}} is committed to making {{school.url}}, our mobile app and our courses accessible to as many people as possible, including people who use assistive technologies such as screen readers, screen magnifiers, voice control or keyboard-only navigation.\n\nWe treat accessibility as an ongoing responsibility, not a one-off project, and we welcome your feedback.',
        },
        {
          id: 'standard-and-conformance-status',
          heading: '2. Standard and conformance status',
          summary: 'We aim to meet {{accessibility.standard}}. This site is currently {{accessibility.status}}.',
          body: 'We aim to conform to the **{{accessibility.standard}}** of the Web Content Accessibility Guidelines, published by the World Wide Web Consortium (W3C), which is also the reference for the European standard EN 301 549 and the European Accessibility Act.\n\nThe site is currently **{{accessibility.status}}** with this standard. "Partially conformant" means that some parts of the content do not yet fully conform, as described in section 4.\n\nThe site runs on {{platform.name}}, which designs and tests the platform\'s pages and components — navigation, sign-in, checkout, the course player, community and account pages — against the same standard.',
        },
        {
          id: 'accessibility-features',
          heading: '3. Accessibility features',
          summary: '',
          body: '- **Keyboard access** to all main functions, with visible focus indicators and a "skip to content" link.\n- **Screen reader support** through semantic structure, headings, landmarks, labelled forms and buttons, and text alternatives for interface images.\n- **Video player** with keyboard controls, **captions and transcripts where the instructor provides them**, and adjustable **playback speed**.\n- **Accessibility preferences** in your learning settings, such as a **high-contrast** mode and a **dyslexia-friendly font**, remembered on your device, alongside your browser\'s own text-size and zoom settings.\n- **Reduced motion:** animations are reduced or removed when your device asks for reduced motion.\n- **Zoom and reflow:** pages work at up to 400% zoom and on small screens without horizontal scrolling.\n- **Colour contrast** that meets the standard for text and controls, and information never conveyed by colour alone.\n- **Time limits:** timed quizzes show the remaining time, and we can extend them as a reasonable adjustment.',
        },
      ],
    },
    {
      key: 'imprint',
      title: 'Legal Notice (Imprint)',
      description: 'Provider identification for {{school.name}}: legal entity, address, contact details, registration and VAT numbers.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'provider',
          heading: 'Provider',
          summary: '',
          body: 'This website is provided by:\n\n**{{company.legal_name}}**, {{company.address}}\n\n- Represented by: {{company.representative}}\n- Email: {{support.email}}\n- Phone: {{company.phone}}\n- Commercial register / registration number: {{company.registration_number}}\n- VAT identification number: {{company.vat_id}}\n- Country of establishment: {{company.country}}',
        },
        {
          id: 'responsible-for-content',
          heading: 'Responsible for content',
          summary: '',
          body: 'Responsible for the editorial content of this website: {{company.representative}}, {{company.address}}.\n\nLegal notices may be sent to {{legal.email}}.',
        },
        {
          id: 'platform',
          heading: 'Platform',
          summary: '',
          body: 'This website is operated using {{platform.name}}, provided by {{platform.legal_name}}, which hosts it on our behalf. {{platform.name}} is not responsible for the courses and content offered here; please direct questions about them to us.',
        },
      ],
    },
    {
      key: 'community',
      title: 'Community Guidelines',
      description: 'How to take part in the {{school.name}} community: respect, privacy, academic integrity, reporting and moderation.',
      effectiveAt: '2026-11-23',
      sections: [
        {
          id: 'why-we-have-these-guidelines',
          heading: '1. Why we have these guidelines',
          summary: 'Our community is a place to learn together. These guidelines keep it safe, useful and welcoming.',
          body: 'The discussions, comments, community spaces, live sessions and peer reviews at {{school.name}} are places to ask questions, share progress and help each other learn. These guidelines describe what we expect from everyone who takes part — learners, instructors and our own team.\n\nThey apply wherever you can post or interact on our Services, including the [community](/community), lesson comments, reviews, direct messages, assignments shared for peer review and live-session chat. They form part of our [Terms of Use](/terms).',
        },
        {
          id: 'be-respectful-and-constructive',
          heading: '2. Be respectful and constructive',
          summary: 'Treat others the way you would in a good classroom. Disagree with ideas, not people.',
          body: '- **Be kind and patient.** People are here at different levels. There are no stupid questions.\n- **Disagree respectfully.** Challenge ideas with reasons and evidence; never attack the person.\n- **Give useful feedback.** In peer reviews and comments, be specific, balanced and actionable — say what works as well as what could improve.\n- **Stay on topic.** Post in the right space or lesson, and start a new thread for a new question.\n- **Search first.** Your question may already have an answer in the course, the [help centre](/help) or an earlier thread.\n- **Assume good intent** and help newcomers find their way.',
        },
        {
          id: 'no-harassment-hate-or-threats',
          heading: '3. No harassment, hate or threats',
          summary: "We do not tolerate harassment, hate speech, threats, sexual content or sharing other people's private information.",
          body: "You must not post or send anything that:\n\n- **harasses, bullies, intimidates or threatens** anyone, including repeated unwanted contact, pile-ons or encouraging others to target someone;\n- **attacks people for who they are**, including on the basis of race, ethnicity, nationality, religion, caste, sex, gender identity, sexual orientation, age, disability or serious illness;\n- is **sexually explicit**, sexualises anyone, or contains unwanted sexual advances — and never anything sexualising minors, which we report to the authorities;\n- **glorifies or incites violence**, self-harm or terrorism, or is graphic or shocking without educational reason;\n- **doxxes** anyone — shares someone's private information such as their home address, phone number, documents or private messages without permission;\n- **impersonates** another person, an instructor, our team or {{platform.name}}.\n\nIf someone is in immediate danger, contact your local emergency services first.",
        },
      ],
    },
  ],
};
