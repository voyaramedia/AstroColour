import React, { useState } from 'react';
import { Check, CreditCard, X } from 'lucide-react';
import type { MembershipPlan, MembershipTierId, PaymentRecord, PublicUser } from '../types.ts';

interface MembershipViewProps {
  plans: MembershipPlan[];
  user: PublicUser | null;
  wardrobeCount: number;
  onOpenAuth: () => void;
  onCheckout: (
    planId: MembershipTierId,
    method: PaymentRecord['method']
  ) => Promise<PaymentRecord>;
}

export const MembershipView: React.FC<MembershipViewProps> = ({
  plans,
  user,
  wardrobeCount,
  onOpenAuth,
  onCheckout,
}) => {
  const [checkoutPlan, setCheckoutPlan] = useState<MembershipPlan | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentRecord['method']>('Razorpay UPI');
  const [processing, setProcessing] = useState(false);
  const [receipt, setReceipt] = useState<PaymentRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currentPlan = plans.find((p) => p.id === (user?.membershipTier || 'free')) || plans[0];

  const handleConfirmPayment = async () => {
    if (!checkoutPlan) return;
    setProcessing(true);
    setError(null);
    try {
      const payment = await onCheckout(checkoutPlan.id, paymentMethod);
      setReceipt(payment);
      setCheckoutPlan(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E6DFD3] dark:border-[#2C2721] pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-[#6B635B] dark:text-[#A89F91]">
            Membership Plans · Managed by Master Owner
          </p>
          <h1 className="font-display text-3xl lg:text-4xl font-semibold">
            AstroColour Memberships
          </h1>
        </div>

        {user && currentPlan && (
          <div className="text-xs text-[#575049] dark:text-[#C8BFB0] tabular-nums">
            Active Plan: <strong className="text-[#1C1917] dark:text-[#C5A059]">{currentPlan.name}</strong> ·{' '}
            Wardrobe {wardrobeCount}/
            {currentPlan.maxWardrobeItems === -1 ? 'Unlimited' : currentPlan.maxWardrobeItems} ·{' '}
            AI Today {user.aiCallsToday}/
            {currentPlan.maxDailyAiCalls === -1 ? 'Unlimited' : currentPlan.maxDailyAiCalls}
          </div>
        )}
      </div>

      {receipt && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between">
          <span>
            Payment Confirmed — Upgraded to <strong>{receipt.planName}</strong> (₹{receipt.amountInr}) · Ref:{' '}
            <span className="font-mono">{receipt.referenceId}</span>
          </span>
          <button type="button" onClick={() => setReceipt(null)} aria-label="Dismiss receipt">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {plans.map((plan) => {
          const isCurrent = user?.membershipTier === plan.id;
          const effectivePrice =
            plan.discountPercent > 0
              ? Math.round(plan.priceInr * (1 - plan.discountPercent / 100))
              : plan.priceInr;

          return (
            <article
              key={plan.id}
              className={`bg-white dark:bg-[#1A1815] border rounded-lg p-6 flex flex-col justify-between space-y-6 ${
                plan.id === 'premium'
                  ? 'border-[#C5A059]'
                  : 'border-[#E6DFD3] dark:border-[#2C2721]'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-display text-3xl font-semibold">{plan.name}</h2>
                  <span className="text-xs text-[#6B635B] dark:text-[#A89F91]">
                    {plan.durationLabel}
                  </span>
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="font-display text-4xl font-semibold tabular-nums">
                    ₹{effectivePrice}
                  </span>
                  {plan.priceInr > 0 && (
                    <span className="text-xs text-[#6B635B] dark:text-[#A89F91]">
                      / {plan.billingCycle === 'annual' ? 'year' : 'month'}
                    </span>
                  )}
                  {plan.discountPercent > 0 && (
                    <span className="text-xs text-[#9B6B1E] dark:text-[#C5A059] font-medium">
                      {plan.discountPercent}% off
                    </span>
                  )}
                </div>

                <p className="text-xs text-[#6B635B] dark:text-[#A89F91] tabular-nums">
                  {plan.maxWardrobeItems === -1
                    ? 'Unlimited wardrobe items'
                    : `Up to ${plan.maxWardrobeItems} wardrobe items`}{' '}
                  ·{' '}
                  {plan.maxDailyAiCalls === -1
                    ? 'Unlimited daily AI styling'
                    : `${plan.maxDailyAiCalls} daily AI calls`}
                </p>

                <ul className="space-y-2.5 pt-3 border-t border-[#E6DFD3] dark:border-[#2C2721] text-xs">
                  {plan.features.map((feat, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[#C5A059] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent}
                onClick={() => {
                  if (!user) {
                    onOpenAuth();
                    return;
                  }
                  setError(null);
                  setCheckoutPlan(plan);
                }}
                className={`w-full py-2.5 text-xs font-semibold rounded-md transition-opacity ${
                  isCurrent
                    ? 'bg-[#F3EFE6] dark:bg-[#24201B] text-[#6B635B] dark:text-[#A89F91] cursor-default'
                    : 'bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] hover:opacity-90'
                }`}
              >
                {isCurrent ? 'Current Plan' : plan.priceInr === 0 ? 'Switch to Free' : `Upgrade to ${plan.name}`}
              </button>
            </article>
          );
        })}
      </div>

      {/* Razorpay-Ready Checkout Modal */}
      {checkoutPlan && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#E6DFD3] dark:border-[#2C2721] pb-3">
              <div>
                <p className="text-[11px] text-[#9B6B1E] dark:text-[#C5A059]">Razorpay Checkout</p>
                <h3 className="font-display text-2xl font-semibold">
                  {checkoutPlan.name} Membership
                </h3>
              </div>
              <button type="button" onClick={() => setCheckoutPlan(null)} aria-label="Close checkout">
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <p className="p-2.5 text-xs bg-red-50 text-red-700 border border-red-200 rounded">
                {error}
              </p>
            )}

            <div className="flex items-baseline justify-between text-sm">
              <span>Amount Due</span>
              <span className="font-display text-3xl font-semibold tabular-nums">
                ₹
                {checkoutPlan.discountPercent > 0
                  ? Math.round(checkoutPlan.priceInr * (1 - checkoutPlan.discountPercent / 100))
                  : checkoutPlan.priceInr}
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <p className="font-medium">Payment Method</p>
              {(['Razorpay UPI', 'Razorpay Card', 'Razorpay Netbanking'] as PaymentRecord['method'][]).map(
                (m) => (
                  <label
                    key={m}
                    className="flex items-center justify-between p-3 border border-[#E6DFD3] dark:border-[#2C2721] rounded cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <CreditCard className="w-3.5 h-3.5 text-[#C5A059]" />
                      <span>{m}</span>
                    </span>
                    <input
                      type="radio"
                      name="pay-method"
                      checked={paymentMethod === m}
                      onChange={() => setPaymentMethod(m)}
                      className="accent-[#C5A059]"
                    />
                  </label>
                )
              )}
            </div>

            <p className="text-[11px] text-[#6B635B] dark:text-[#A89F91]">
              Test-mode Razorpay checkout records your subscription in the AstroColour database immediately without charging a real card.
            </p>

            <button
              type="button"
              disabled={processing}
              onClick={handleConfirmPayment}
              className="w-full py-2.5 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded-md"
            >
              {processing ? 'Confirming Payment...' : 'Complete Subscription'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
