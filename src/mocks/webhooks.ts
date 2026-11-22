// Webhook setup on connection cards, as the backend describes it (backend-golang internal/modules/platformconn/webhooks.go,
// docs/connections.md → Webhook setup). The mock's webhook origin is a placeholder host, never a real one.
import type { ConnectionWebhook, WebhookAuth } from '@/features/media/types';

/** WEBHOOK_BASE_URL in the mock. */
export const MOCK_WEBHOOK_BASE = 'https://api.example.com';
/** STRIPE_API_VERSION in the mock. */
export const MOCK_STRIPE_API_VERSION = '2024-06-20';

export interface WebhookDef {
  id: string;
  label: string;
  route: string;
  query?: string;
  events: string[];
  notes?: { label: string; value: string }[];
  auth: WebhookAuth;
  authNote: string;
  secretField: string;
  optional?: boolean;
  optionalNote?: string;
  setupUrl: string;
  steps: string[];
}

const stripeNotes = (from: string) => [
  { label: 'Events from', value: from },
  { label: 'API version', value: MOCK_STRIPE_API_VERSION },
  { label: 'Payload style', value: 'Snapshot' },
];
const stripeAuth =
  'Stripe signs each delivery (Stripe-Signature, HMAC-SHA256 of the timestamped body, 5-minute window); a delivery that doesn’t verify is refused (401).';

/** The console connections that receive webhooks. */
export const WEBHOOKS: Record<string, WebhookDef[]> = {
  stripe: [
    {
      id: 'stripe',
      label: 'Platform account',
      route: 'stripe',
      events: [
        'payment_intent.succeeded',
        'invoice.paid',
        'invoice.payment_failed',
        'customer.subscription.deleted',
        'charge.refunded',
        'charge.dispute.created',
        'charge.dispute.closed',
        'checkout.session.completed',
        'checkout.session.async_payment_succeeded',
        'checkout.session.async_payment_failed',
        'checkout.session.expired',
        'transfer.created',
        'transfer.reversed',
      ],
      notes: stripeNotes('Your account'),
      auth: 'signature',
      authNote: stripeAuth,
      secretField: 'webhook_secret',
      setupUrl: 'https://dashboard.stripe.com/webhooks',
      steps: [
        'Stripe Dashboard → Developers → Webhooks → Add destination.',
        `Events from: Your account · API version ${MOCK_STRIPE_API_VERSION} · Payload style: Snapshot.`,
        'Select the events listed here, then choose Webhook endpoint and paste this URL.',
        'Open the destination, reveal its signing secret (whsec_…) and paste it into “Webhook signing secret”.',
      ],
    },
    {
      id: 'stripe_connect',
      label: 'Connected accounts (schools’ sales, partner payouts)',
      route: 'stripe-connect',
      events: [
        'payment_intent.succeeded',
        'payment_intent.payment_failed',
        'setup_intent.succeeded',
        'setup_intent.setup_failed',
        'charge.refunded',
        'charge.dispute.created',
        'charge.dispute.updated',
        'charge.dispute.closed',
        'payout.created',
        'payout.paid',
        'payout.failed',
        'payout.canceled',
        'payment_method.attached',
        'customer.updated',
        'account.updated',
        'account.application.deauthorized',
      ],
      notes: stripeNotes('Connected accounts'),
      auth: 'signature',
      authNote: `${stripeAuth} While rolling the secret, both may be pasted comma-separated.`,
      secretField: 'connect_webhook_secret',
      setupUrl: 'https://dashboard.stripe.com/webhooks',
      steps: [
        'Add a second destination: Developers → Webhooks → Add destination.',
        `Events from: Connected accounts · API version ${MOCK_STRIPE_API_VERSION} · Payload style: Snapshot.`,
        'Select the events listed here, then paste this URL as the endpoint.',
        'Paste its own signing secret (whsec_…) into “Connect webhook signing secret”.',
      ],
    },
  ],
  paddle: [
    {
      id: 'paddle',
      label: 'Notification destination',
      route: 'paddle',
      events: [
        'subscription.created',
        'subscription.activated',
        'subscription.trialing',
        'subscription.updated',
        'subscription.past_due',
        'subscription.paused',
        'subscription.resumed',
        'subscription.canceled',
        'subscription.imported',
        'transaction.completed',
        'transaction.payment_failed',
      ],
      notes: [{ label: 'Type', value: 'Webhook' }],
      auth: 'signature',
      authNote:
        'Paddle signs each delivery (Paddle-Signature, HMAC-SHA256 with the destination’s secret key, 5-minute window); unsigned or stale deliveries are refused.',
      secretField: 'webhook_secret',
      setupUrl: 'https://vendors.paddle.com/notifications-v2',
      steps: [
        'Paddle → Developer tools → Notifications → New destination (sandbox: sandbox-vendors.paddle.com).',
        'Type: Webhook; URL: this URL; select the events listed here.',
        'Save, open the destination and copy its secret key (pdl_ntfset_…) into “Webhook secret key”.',
      ],
    },
  ],
  lemon_squeezy: [
    {
      id: 'lemon_squeezy',
      label: 'Store webhook',
      route: 'lemon-squeezy',
      events: [
        'subscription_created',
        'subscription_updated',
        'subscription_cancelled',
        'subscription_resumed',
        'subscription_expired',
        'subscription_paused',
        'subscription_unpaused',
        'subscription_plan_changed',
        'subscription_payment_success',
        'subscription_payment_recovered',
        'subscription_payment_failed',
      ],
      auth: 'signature',
      authNote:
        'Lemon Squeezy signs each delivery (X-Signature, HMAC-SHA256 of the body with the signing secret you choose); events of other stores are ignored.',
      secretField: 'webhook_secret',
      setupUrl: 'https://app.lemonsqueezy.com/settings/webhooks',
      steps: [
        'Lemon Squeezy → Settings → Webhooks → +.',
        'Callback URL: this URL; choose a signing secret (6–40 characters) and tick the events listed here.',
        'Paste the same signing secret into “Webhook signing secret”.',
      ],
    },
  ],
  paypal_payouts: [
    {
      id: 'paypal_payouts',
      label: 'Payout item events',
      route: 'paypal-payouts',
      query: 'scope=platform',
      events: [
        'PAYMENT.PAYOUTS-ITEM.SUCCEEDED',
        'PAYMENT.PAYOUTS-ITEM.UNCLAIMED',
        'PAYMENT.PAYOUTS-ITEM.RETURNED',
        'PAYMENT.PAYOUTS-ITEM.REFUNDED',
        'PAYMENT.PAYOUTS-ITEM.FAILED',
        'PAYMENT.PAYOUTS-ITEM.BLOCKED',
        'PAYMENT.PAYOUTS-ITEM.DENIED',
        'PAYMENT.PAYOUTS-ITEM.CANCELED',
      ],
      auth: 'provider_verified',
      authNote:
        'PayPal signs each event; Coursiva checks the signature with PayPal’s certificate and this app’s Webhook ID (5-minute window). Without the Webhook ID every delivery is refused.',
      secretField: 'webhook_id',
      setupUrl: 'https://developer.paypal.com/dashboard/applications',
      steps: [
        'PayPal Developer → Apps & Credentials → this REST app (Live or Sandbox, matching Mode) → Webhooks → Add webhook.',
        'Webhook URL: this URL; select the events listed here.',
        'Copy the webhook’s ID into “Webhook ID”.',
      ],
    },
  ],
  daily: [
    {
      id: 'daily',
      label: 'Room events',
      route: 'daily',
      events: ['participant.joined', 'participant.left', 'recording.ready-to-download', 'meeting.ended'],
      auth: 'signature',
      authNote:
        'Daily signs each delivery (X-Webhook-Signature, HMAC-SHA256 with the webhook’s base64 secret); without a secret every delivery is refused.',
      secretField: 'webhook_secret',
      setupUrl: 'https://docs.daily.co/reference/rest-api/webhooks',
      steps: [
        'Daily webhooks are created through its API: after connecting Daily, run `platform daily-webhook` on the API server (it subscribes this URL to the events listed here).',
        'Paste the HMAC secret it prints (base64) into “Webhook HMAC secret (base64)”.',
      ],
    },
  ],
  mux: [
    {
      id: 'mux',
      label: 'Asset events',
      route: 'mux',
      events: ['video.asset.ready', 'video.asset.errored', 'video.asset.deleted'],
      auth: 'signature',
      authNote:
        'Mux signs each delivery (Mux-Signature, HMAC-SHA256 of the timestamped body, 5-minute window); without a secret every delivery is refused.',
      secretField: 'webhook_secret',
      optional: true,
      optionalNote: 'Optional: without it, transcodes still settle by polling Mux, only more slowly.',
      setupUrl: 'https://dashboard.mux.com/settings/webhooks',
      steps: [
        'Mux Dashboard → Settings → Webhooks → pick the environment of these tokens → Create new webhook.',
        'URL to notify: this URL (Mux sends every event; only the ones listed here are acted on).',
        'Show the webhook’s signing secret and paste it into “Webhook signing secret”.',
      ],
    },
  ],
  postmark: [
    {
      id: 'postmark',
      label: 'Bounces & complaints',
      route: 'postmark',
      events: ['Bounce', 'SpamComplaint', 'Delivery', 'Open', 'Click', 'SubscriptionChange'],
      notes: [{ label: 'Basic auth username', value: 'coursiva' }],
      auth: 'basic_auth',
      authNote:
        'Postmark doesn’t sign webhooks, so it sends HTTP Basic auth: the password must match (any username); otherwise the delivery is refused.',
      secretField: 'webhook_password',
      setupUrl: 'https://account.postmarkapp.com/servers',
      steps: [
        'Choose a password of 24+ characters (e.g. `openssl rand -hex 24`) and save it in “Webhook password (Basic auth)”.',
        'Postmark → Servers → this server → the outbound message stream → Webhooks → Add webhook.',
        'Webhook URL: this URL; Add basic auth credentials: username coursiva, the same password.',
        'Tick the events listed here.',
      ],
    },
  ],
};

/** The card's webhooks: status from whether the secret field is filled (values never leave the mock server). */
export function webhookViews(
  key: string,
  fields: { key: string; label: string }[],
  values: Record<string, string> | undefined,
): ConnectionWebhook[] {
  return (WEBHOOKS[key] ?? []).map((w) => ({
    id: w.id,
    label: w.label,
    url: `${MOCK_WEBHOOK_BASE}/api/v1/webhooks/${w.route}${w.query ? `?${w.query}` : ''}`,
    events: [...w.events],
    notes: [...(w.notes ?? [])],
    auth: w.auth,
    authNote: w.authNote,
    secretField: w.secretField,
    secretFieldLabel: fields.find((f) => f.key === w.secretField)?.label ?? null,
    optional: !!w.optional,
    optionalNote: w.optionalNote ?? null,
    automatic: false,
    status: values?.[w.secretField] ? 'set' : w.optional ? 'optional' : 'missing',
    setupUrl: w.setupUrl,
    steps: [...w.steps],
    lastDeliveryAt: null,
  }));
}
