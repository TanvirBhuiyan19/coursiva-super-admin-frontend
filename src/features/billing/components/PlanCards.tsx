import { Badge } from '@/components/ui';
import { money, moneyExact } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { staffSeatsText, storageText, studentsText } from '../format';
import { t as tBilling, useT } from '../i18n';
import type { PlanPricing } from '../types';
import { annualPrice, draftNumber, type PricingForm, type PricingFormIn } from './pricingForm';

function bullets(p: PlanPricing) {
  const { staffSeats, students, storageGb, liveRoomMinutes } = p.limits;
  return [
    staffSeatsText(staffSeats),
    studentsText(students),
    storageText(storageGb),
    liveRoomMinutes > 0 ? tBilling('planCards.liveRoomMinutes', { minutes: liveRoomMinutes }) : tBilling('planCards.liveRoomExternal'),
  ];
}

interface Props {
  plans: PlanPricing[];
  /** The saved discount: the fallback while the draft one is empty or invalid. */
  annualDiscountPct: number;
  form: PricingForm;
  canManage: boolean;
}

export function PlanCards({ plans, annualDiscountPct, form, canManage }: Props) {
  const t = useT();
  const tc = useCommonT();
  const errors = form.formState.errors.prices;
  // Undefined until the server values are loaded into the form.
  const draftPrices = form.watch('prices') as PricingFormIn['prices'] | undefined;
  const discount = Math.min(60, Math.floor(draftNumber(form.watch('annualDiscountPct'), annualDiscountPct)));
  return (
    <div className="grid-3" style={{ alignItems: 'stretch' }}>
      {plans.map((p) => {
        const error = errors?.[p.plan]?.message;
        const errId = `price-${p.plan}-error`;
        const planLabel = tc(`enums.plan.${p.plan}`);
        // Live from the draft list price and discount, so the operator sees what a school is charged before saving.
        const yearly = annualPrice(draftNumber(draftPrices?.[p.plan], p.price), discount);
        return (
          <section key={p.plan} className="card stack" style={{ borderRadius: 14, gap: 12 }} aria-labelledby={`plan-${p.plan}`}>
            <div className="hstack" style={{ gap: 10 }}>
              <h2 id={`plan-${p.plan}`} className="display" style={{ fontWeight: 700, fontSize: 16, flex: 1, margin: 0 }}>
                {planLabel}
              </h2>
              {p.highlight && (
                <Badge tone="accent" pill>
                  {t('planCards.recommended')}
                </Badge>
              )}
              <Badge tone="flat" pill>
                {t('planCards.tenants', { count: p.tenants })}
              </Badge>
            </div>
            <div>
              <div className="hstack" style={{ gap: 6 }}>
                <span className="display" style={{ fontSize: 20, fontWeight: 800 }} aria-hidden="true">
                  $
                </span>
                <input
                  className="input display"
                  style={{ width: 96, padding: '7px 10px', fontSize: 20, fontWeight: 800 }}
                  inputMode="decimal"
                  aria-label={t('planCards.monthlyPrice', { plan: planLabel })}
                  readOnly={!canManage}
                  {...(error ? { 'aria-invalid': true, 'aria-describedby': errId } : {})}
                  {...form.register(`prices.${p.plan}`)}
                />
                <span className="muted" style={{ fontSize: 13 }}>
                  {t('perMonth')}
                </span>
              </div>
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }} data-testid={`billed-yearly-${p.plan}`}>
                {t('planCards.billedYearly', { perMonth: moneyExact(yearly.perMonth), perYear: moneyExact(yearly.perYear) })}
              </div>
              {error && (
                <div id={errId} className="field-error" role="alert">
                  {error}
                </div>
              )}
            </div>
            <ul className="stack plain-list" style={{ gap: 7, flex: 1 }}>
              {bullets(p).map((b) => (
                <li key={b} style={{ fontSize: 12.5, color: 'var(--tx2)', display: 'flex', gap: 8 }}>
                  <span className="fg-good" style={{ fontWeight: 800 }} aria-hidden="true">
                    ✓
                  </span>
                  {b}
                </li>
              ))}
            </ul>
            <div className="muted" style={{ fontSize: 12 }}>
              {t('planCards.mrrFromPlan')} <b style={{ color: 'var(--tx)' }}>{money(p.mrr)}</b>
            </div>
          </section>
        );
      })}
    </div>
  );
}
