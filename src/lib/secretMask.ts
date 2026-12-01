/**
 * How a saved, write-only secret is shown (Stripe-style): dots then the last 4 characters, e.g. "••••••••••••EufU".
 * Only ever used as an input's placeholder, never its value: the secret itself is never sent back to the browser,
 * and an untouched (empty) field keeps the stored one.
 */
export const SECRET_DOTS = '••••••••••••';

export const maskedSecret = (last4: string | null | undefined) => `${SECRET_DOTS}${last4 ?? ''}`;
