import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Unlock,
  Upload,
  Wallet,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { STUDIOS_CATALOG } from '../../data/presets';
import type { EntitlementState, PaymentVerificationRequest } from '../../types/license';
import {
  activateLicenseKeyApi,
  fetchMyPaymentsApi,
  submitPaymentRequestApi,
} from '../../utils/licenseApi';
import {
  buildWhatsAppPaymentUrl,
  formatNprPrice,
  formatSecondsClock,
  getPlanDurationLabel,
  isPremiumPackagePurchasable,
} from '../../utils/licenseLogic';
import { compressImageForFirestore } from '../../utils/deviceIdentity';
import {
  mirrorPaymentRequestToFirestore,
  signInWithGoogle,
  signOutGoogle,
} from '../../utils/firebaseClient';

interface LicenseSubscriptionViewProps {
  entitlement: EntitlementState;
  firebaseUser: User | null;
  onEntitlementUpdated: (next: EntitlementState) => void;
  onOpenStudios?: () => void;
}

export function LicenseSubscriptionView({
  entitlement,
  firebaseUser,
  onEntitlementUpdated,
  onOpenStudios,
}: LicenseSubscriptionViewProps) {
  const [licenseInput, setLicenseInput] = useState('');
  const [actCustomerName, setActCustomerName] = useState('');
  const [actCustomerPhone, setActCustomerPhone] = useState('');
  const [activating, setActivating] = useState(false);
  const [activationMsg, setActivationMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Subscription Checkout State
  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    entitlement.plans[0]?.id || 'plan-1m'
  );
  const [subName, setSubName] = useState(firebaseUser?.displayName || '');
  const [subPhone, setSubPhone] = useState('');
  const [subMethod, setSubMethod] = useState('eSewa');
  const [subTxnId, setSubTxnId] = useState('');
  const [subScreenshot, setSubScreenshot] = useState('');
  const [submittingSub, setSubmittingSub] = useState(false);
  const [subMsg, setSubMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
    whatsappUrl?: string;
  } | null>(null);

  // Separate 18 Premium Features Checkout State
  const [premName, setPremName] = useState(firebaseUser?.displayName || '');
  const [premPhone, setPremPhone] = useState('');
  const [premMethod, setPremMethod] = useState('eSewa');
  const [premTxnId, setPremTxnId] = useState('');
  const [premScreenshot, setPremScreenshot] = useState('');
  const [submittingPrem, setSubmittingPrem] = useState(false);
  const [premMsg, setPremMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
    whatsappUrl?: string;
  } | null>(null);

  const [myPayments, setMyPayments] = useState<PaymentVerificationRequest[]>([]);

  useEffect(() => {
    void fetchMyPaymentsApi().then(setMyPayments).catch(() => {});
  }, [firebaseUser?.uid]);

  useEffect(() => {
    if (firebaseUser?.displayName) {
      if (!subName) setSubName(firebaseUser.displayName);
      if (!premName) setPremName(firebaseUser.displayName);
    }
  }, [firebaseUser?.displayName, premName, subName]);

  useEffect(() => {
    if (entitlement.plans.length > 0 && !entitlement.plans.some((p) => p.id === selectedPlanId)) {
      setSelectedPlanId(entitlement.plans[0].id);
    }
  }, [entitlement.plans, selectedPlanId]);

  const handleActivate = async (e: FormEvent, overrideKey?: string) => {
    e.preventDefault();
    const key = (overrideKey ?? licenseInput).trim();
    if (!key) {
      setActivationMsg({ type: 'err', text: 'Please enter a License Key.' });
      return;
    }
    setActivating(true);
    setActivationMsg(null);
    try {
      const res = await activateLicenseKeyApi({
        key,
        customerName: actCustomerName.trim() || undefined,
        customerPhone: actCustomerPhone.trim() || undefined,
      });
      if (!res.ok || !res.entitlement) {
        setActivationMsg({ type: 'err', text: res.error || 'Activation failed.' });
      } else {
        setActivationMsg({ type: 'ok', text: res.message || 'Subscription activated successfully!' });
        setLicenseInput(key);
        onEntitlementUpdated(res.entitlement);
      }
    } catch {
      setActivationMsg({ type: 'err', text: 'Network error while activating license.' });
    } finally {
      setActivating(false);
    }
  };

  const handleScreenshotPick = async (
    file: File | null,
    target: 'subscription' | 'premium'
  ) => {
    if (!file) return;
    try {
      const compressed = await compressImageForFirestore(file, 120000);
      if (target === 'subscription') setSubScreenshot(compressed);
      else setPremScreenshot(compressed);
    } catch {
      const err = { type: 'err' as const, text: 'Could not process screenshot image.' };
      if (target === 'subscription') setSubMsg(err);
      else setPremMsg(err);
    }
  };

  const handleSubscriptionSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingSub(true);
    setSubMsg(null);
    const chosenPlan =
      entitlement.plans.find((p) => p.id === selectedPlanId) || entitlement.plans[0];
    if (!chosenPlan) {
      setSubMsg({ type: 'err', text: 'No active subscription plan selected.' });
      setSubmittingSub(false);
      return;
    }

    try {
      const res = await submitPaymentRequestApi({
        purchaseType: 'subscription',
        customerName: subName.trim(),
        phoneNumber: subPhone.trim(),
        planId: chosenPlan.id,
        expectedAmountNpr: chosenPlan.priceNpr,
        paymentMethod: subMethod,
        transactionId: subTxnId.trim(),
        screenshotDataUrl: subScreenshot,
      });
      if (!res.ok || !res.request) {
        setSubMsg({ type: 'err', text: res.error || 'Submission failed.' });
      } else {
        void mirrorPaymentRequestToFirestore(res.request).catch(() => {});
        setMyPayments((prev) => [res.request!, ...prev]);
        if (res.entitlement) onEntitlementUpdated(res.entitlement);
        setSubTxnId('');
        setSubScreenshot('');
        setSubMsg({
          type: 'ok',
          text: 'Subscription payment submitted (Pending Admin Verification). Subscription activates only after verification.',
          whatsappUrl: res.whatsappUrl,
        });
      }
    } catch {
      setSubMsg({ type: 'err', text: 'Network error submitting subscription payment.' });
    } finally {
      setSubmittingSub(false);
    }
  };

  const handlePremiumFeaturesSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingPrem(true);
    setPremMsg(null);

    const premPkg = entitlement.premiumPackage;
    if (!isPremiumPackagePurchasable(premPkg) || premPkg.priceNpr === null) {
      setPremMsg({
        type: 'err',
        text: '18 Premium Features package price is not configured or enabled by Admin yet.',
      });
      setSubmittingPrem(false);
      return;
    }

    try {
      const res = await submitPaymentRequestApi({
        purchaseType: 'premium_features',
        customerName: premName.trim(),
        phoneNumber: premPhone.trim(),
        planId: premPkg.id,
        expectedAmountNpr: premPkg.priceNpr,
        paymentMethod: premMethod,
        transactionId: premTxnId.trim(),
        screenshotDataUrl: premScreenshot,
      });
      if (!res.ok || !res.request) {
        setPremMsg({ type: 'err', text: res.error || 'Submission failed.' });
      } else {
        void mirrorPaymentRequestToFirestore(res.request).catch(() => {});
        setMyPayments((prev) => [res.request!, ...prev]);
        if (res.entitlement) onEntitlementUpdated(res.entitlement);
        setPremTxnId('');
        setPremScreenshot('');
        setPremMsg({
          type: 'ok',
          text: '18 Premium Features payment submitted (Pending Admin Verification). Features unlock only after verification.',
          whatsappUrl: res.whatsappUrl,
        });
      }
    } catch {
      setPremMsg({ type: 'err', text: 'Network error submitting 18 Premium Features payment.' });
    } finally {
      setSubmittingPrem(false);
    }
  };

  const subStatus = entitlement.subscriptionStatus;
  const premStatus = entitlement.premiumFeaturesStatus;
  const premPackage = entitlement.premiumPackage;
  const premPurchasable = isPremiumPackagePurchasable(premPackage);
  const trial = entitlement.trial;
  const trialPct = Math.min(
    100,
    Math.round((trial.totalUsedSeconds / Math.max(1, trial.limitSeconds)) * 100)
  );
  const selectedPlan =
    entitlement.plans.find((p) => p.id === selectedPlanId) || entitlement.plans[0];

  const subStatusBadgeColor =
    subStatus.status === 'active'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
      : subStatus.status === 'pending'
      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
      : subStatus.status === 'expired' || subStatus.status === 'revoked'
      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
      : 'bg-slate-500/15 text-slate-700 dark:text-slate-300';

  const premStatusBadgeColor = premStatus.hasAccess
    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
    : premStatus.purchaseStatus === 'pending'
    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300';

  return (
    <div
      data-testid="license-subscription-view"
      className="max-w-3xl mx-auto px-3.5 pt-2 pb-28 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-blue-600" />
            Subscription &amp; Premium Access
          </h1>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            AI Assistant Subscriptions &amp; Separate 18 Premium Features Purchase
          </p>
        </div>

        {firebaseUser ? (
          <button
            type="button"
            onClick={() => void signOutGoogle()}
            className="neu-pill px-3 py-1.5 rounded-full text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3 h-3" />
            Sign out
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="neu-pill px-3 py-1.5 rounded-full text-[11px] font-bold text-blue-700 dark:text-sky-300 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-3 h-3" />
            Google Sync
          </button>
        )}
      </div>

      {/* USER DASHBOARD: Subscription Status + Separate 18 Premium Features Access Status */}
      <section
        data-testid="user-subscription-dashboard"
        className="neu-card rounded-3xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Your Account Dashboard
          </h2>
          <span
            data-testid="subscription-status-badge"
            className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${subStatusBadgeColor}`}
          >
            Sub: {subStatus.status.replace('_', ' ')}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
          <div className="neu-inset rounded-2xl p-2.5">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Current Plan</div>
            <div className="font-extrabold text-slate-900 dark:text-white truncate">
              {subStatus.planName || 'None'}
            </div>
          </div>
          <div className="neu-inset rounded-2xl p-2.5">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Subscription Price</div>
            <div className="font-mono font-extrabold text-slate-900 dark:text-white">
              {subStatus.priceNpr > 0 ? formatNprPrice(subStatus.priceNpr) : '—'}
            </div>
          </div>
          <div className="neu-inset rounded-2xl p-2.5">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Remaining Days</div>
            <div className="font-mono font-extrabold text-slate-900 dark:text-white">
              {subStatus.status === 'active'
                ? subStatus.isLifetime
                  ? 'Lifetime'
                  : `${subStatus.remainingDays ?? 0} days`
                : '0 days'}
            </div>
          </div>
          <div className="neu-inset rounded-2xl p-2.5">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Start Date</div>
            <div className="font-mono font-bold text-slate-800 dark:text-slate-100">
              {subStatus.activatedAtIso
                ? new Date(subStatus.activatedAtIso).toLocaleDateString()
                : '—'}
            </div>
          </div>
          <div className="neu-inset rounded-2xl p-2.5">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Expiry Date</div>
            <div className="font-mono font-bold text-slate-800 dark:text-slate-100">
              {subStatus.status === 'active' && subStatus.isLifetime
                ? 'Never expires'
                : subStatus.expiresAtIso
                ? new Date(subStatus.expiresAtIso).toLocaleDateString()
                : '—'}
            </div>
          </div>
          <div className="neu-inset rounded-2xl p-2.5">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">18 Premium Features</div>
            <div
              data-testid="premium-access-status"
              className={`font-extrabold ${
                premStatus.hasAccess
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {premStatus.hasAccess ? 'Unlocked' : 'Locked'}
            </div>
          </div>
        </div>

        {/* Separate 18 Premium Features Status Bar */}
        <div className="neu-inset rounded-2xl p-3 flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              {premStatus.hasAccess ? (
                <Unlock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-rose-500 shrink-0" />
              )}
              <span>18 Premium Features Status</span>
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
              Purchase: {premStatus.purchaseStatus.replace(/_/g, ' ').toUpperCase()}
              {premStatus.unlockedAtIso
                ? ` · Unlocked ${new Date(premStatus.unlockedAtIso).toLocaleDateString()}`
                : ' · Separate from Subscriptions'}
            </div>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${premStatusBadgeColor}`}>
            {premStatus.hasAccess ? 'UNLOCKED' : 'LOCKED'}
          </span>
        </div>

        {/* Free Trial Status when not actively subscribed */}
        {subStatus.status !== 'active' && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-blue-700 dark:text-sky-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                {trial.isExhausted
                  ? 'Daily 10-Min Free Trial Used'
                  : 'Daily Free Trial (Voice & Chat Only)'}
              </span>
              <span
                data-testid="trial-remaining-clock"
                className="font-mono font-extrabold tabular-nums text-slate-900 dark:text-white"
              >
                {trial.formattedRemaining}
              </span>
            </div>
            <div className="w-full h-2 rounded-full neu-inset overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  trial.isExhausted ? 'bg-rose-500' : 'bg-blue-600'
                }`}
                style={{ width: `${Math.max(4, 100 - trialPct)}%` }}
              />
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              Voice: {formatSecondsClock(trial.voiceSeconds)} · Text: {formatSecondsClock(trial.textSeconds)} · Reset: {trial.dateKey}
            </div>
          </div>
        )}

        <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Device ID: {entitlement.deviceHash}</span>
        </div>
      </section>

      {/* SECTION 1: 6 SUBSCRIPTION PLANS (Does NOT include 18 Premium Features) */}
      <section data-testid="subscription-plans-section" className="neu-card rounded-3xl p-4 space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-4 h-4 text-blue-600" />
              Subscription Plans (NPR)
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Unlocks unlimited Voice Command &amp; Chat plus Markets, Documents, Terminal, Browser &amp; BHAPUMA Home. Free users get 10 min/day Voice &amp; Chat only. 18 Premium Features require separate purchase below.
            </p>
          </div>
        </div>

        {entitlement.plans.length === 0 ? (
          <div className="neu-inset rounded-2xl p-3 text-xs text-slate-500">
            All subscription plans are currently disabled by Admin.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {entitlement.plans.map((plan) => {
              const active = selectedPlan?.id === plan.id;
              const durationLabel = getPlanDurationLabel(plan);
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlanId(plan.id)}
                  data-testid={`plan-card-${plan.id}`}
                  className={`rounded-2xl p-3 text-left transition cursor-pointer ${
                    active
                      ? 'neu-btn-blue text-white'
                      : 'neu-inset text-slate-800 dark:text-slate-100'
                  }`}
                >
                  <div className="text-xs font-extrabold">{durationLabel}</div>
                  <div className="text-base font-extrabold tabular-nums mt-0.5">
                    {formatNprPrice(plan.priceNpr)}
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 ${
                      active ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {plan.isLifetime ? 'Never expires' : `${plan.durationDays} days`}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Subscription Payment Form */}
        {entitlement.plans.length > 0 && (
          <form onSubmit={(e) => void handleSubscriptionSubmit(e)} className="space-y-2.5 pt-2 border-t border-slate-300/40 dark:border-slate-700/50">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {subStatus.status === 'active'
                ? 'Renew / Upgrade Subscription Payment'
                : 'Purchase Subscription Plan'}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                placeholder="Full Name *"
                data-testid="sub-pay-name-input"
                className="neu-inset rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="text"
                required
                value={subPhone}
                onChange={(e) => setSubPhone(e.target.value)}
                placeholder="Phone Number *"
                data-testid="sub-pay-phone-input"
                className="neu-inset rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={selectedPlan?.id || selectedPlanId}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                aria-label="Subscription Plan"
                data-testid="payment-plan-select"
                className="neu-inset rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                {entitlement.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatNprPrice(p.priceNpr)}
                  </option>
                ))}
              </select>

              <select
                value={subMethod}
                onChange={(e) => setSubMethod(e.target.value)}
                aria-label="Subscription Payment Method"
                className="neu-inset rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="eSewa">eSewa</option>
                <option value="Khalti">Khalti</option>
                <option value="Fonepay / Bank QR">Fonepay / Bank QR</option>
                <option value="IME Pay">IME Pay</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <input
              type="text"
              required
              value={subTxnId}
              onChange={(e) => setSubTxnId(e.target.value)}
              placeholder="Subscription Transaction / Reference ID *"
              data-testid="sub-pay-txn-input"
              className="neu-inset w-full rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
            />

            <label className="neu-inset rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <span className="flex items-center gap-2 truncate">
                <Upload className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="truncate">
                  {subScreenshot ? 'Subscription screenshot attached' : 'Upload Payment Screenshot'}
                </span>
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleScreenshotPick(e.target.files?.[0] ?? null, 'subscription')}
              />
            </label>

            {selectedPlan && (
              <div
                data-testid="checkout-summary-bar"
                className="neu-inset rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                  {selectedPlan.name} ({selectedPlan.isLifetime ? 'Never expires' : `${selectedPlan.durationDays} days`})
                </span>
                <span className="font-mono font-extrabold text-blue-700 dark:text-sky-300 shrink-0">
                  {formatNprPrice(selectedPlan.priceNpr)}
                </span>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={submittingSub || !selectedPlan}
                data-testid="submit-subscription-payment-btn"
                className="neu-btn-blue flex-1 py-2.5 px-4 rounded-2xl text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {submittingSub
                  ? 'Submitting...'
                  : `Submit Subscription Request (${selectedPlan ? formatNprPrice(selectedPlan.priceNpr) : ''})`}
              </button>

              <a
                href={buildWhatsAppPaymentUrl({
                  customerName: subName || 'Customer',
                  phoneNumber: subPhone || 'Not provided',
                  planName: selectedPlan?.name || '1 Month',
                  amountNpr: selectedPlan?.priceNpr ?? 0,
                  paymentMethod: subMethod,
                  transactionId: subTxnId || 'Pending',
                  purchaseType: 'subscription',
                })}
                target="_blank"
                rel="noreferrer"
                className="neu-pill px-3.5 py-2.5 rounded-2xl text-xs font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5"
              >
                WhatsApp
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </form>
        )}

        {subMsg && (
          <div
            data-testid="subscription-payment-feedback"
            className={`rounded-2xl p-3 text-xs space-y-1.5 ${
              subMsg.type === 'ok'
                ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
            }`}
          >
            <div className="font-semibold">{subMsg.text}</div>
            {subMsg.whatsappUrl && (
              <a
                href={subMsg.whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-bold underline"
              >
                Send Screenshot on WhatsApp
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}
      </section>

      {/* SECTION 2: SEPARATE 18 PREMIUM FEATURES PACKAGE */}
      <section
        id="premium-features-section"
        data-testid="premium-features-purchase-section"
        className="neu-card rounded-3xl p-4 space-y-3.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              18 Premium Features Package (Separate Purchase)
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              All 18 Creation Studios are locked until this separate package is purchased and verified by Admin.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
              premStatus.hasAccess
                ? 'bg-emerald-500/15 text-emerald-700'
                : 'bg-amber-500/15 text-amber-700'
            }`}
          >
            {premStatus.hasAccess ? 'Unlocked' : 'Separate Add-On'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px]">
          {STUDIOS_CATALOG.map((st) => (
            <div
              key={st.id}
              className="neu-inset rounded-xl px-2.5 py-1.5 flex items-center gap-1.5 text-slate-700 dark:text-slate-200"
            >
              {premStatus.hasAccess ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
              ) : (
                <Lock className="w-3 h-3 text-rose-500 shrink-0" />
              )}
              <span className="truncate font-semibold">{st.shortTitle}</span>
            </div>
          ))}
        </div>

        {premStatus.hasAccess ? (
          <div className="neu-inset rounded-2xl p-3 flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-emerald-700 dark:text-emerald-400">
              All 18 Premium Features are unlocked for your account!
            </span>
            {onOpenStudios && (
              <button
                type="button"
                onClick={onOpenStudios}
                className="neu-btn-blue px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer shrink-0"
              >
                Open Studios
              </button>
            )}
          </div>
        ) : premStatus.purchaseStatus === 'pending' ? (
          <div
            data-testid="premium-pending-banner"
            className="rounded-2xl bg-amber-500/15 text-amber-800 dark:text-amber-200 p-3 text-xs font-semibold"
          >
            Your 18 Premium Features payment is currently Pending Admin Verification. Access will unlock automatically once approved.
          </div>
        ) : !premPurchasable || premPackage.priceNpr === null ? (
          <div
            data-testid="premium-unconfigured-notice"
            className="neu-inset rounded-2xl p-3.5 text-xs text-slate-700 dark:text-slate-200 space-y-1"
          >
            <div className="font-bold text-slate-900 dark:text-white">
              Price Not Configured Yet
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Admin has not set and enabled a price for the 18 Premium Features package yet. Purchase is unavailable until Admin configures the price in Admin Panel.
            </p>
          </div>
        ) : (
          <form onSubmit={(e) => void handlePremiumFeaturesSubmit(e)} className="space-y-2.5 pt-2 border-t border-slate-300/40 dark:border-slate-700/50">
            <div className="neu-inset rounded-2xl px-3.5 py-2.5 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-900 dark:text-white">
                {premPackage.name} (One-Time / Separate Unlock)
              </span>
              <span
                data-testid="premium-package-price"
                className="font-mono font-extrabold text-amber-600 dark:text-amber-400"
              >
                {formatNprPrice(premPackage.priceNpr)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={premName}
                onChange={(e) => setPremName(e.target.value)}
                placeholder="Full Name *"
                data-testid="prem-pay-name-input"
                className="neu-inset rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="text"
                required
                value={premPhone}
                onChange={(e) => setPremPhone(e.target.value)}
                placeholder="Phone Number *"
                data-testid="prem-pay-phone-input"
                className="neu-inset rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={premMethod}
                onChange={(e) => setPremMethod(e.target.value)}
                aria-label="18 Features Payment Method"
                className="neu-inset rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="eSewa">eSewa</option>
                <option value="Khalti">Khalti</option>
                <option value="Fonepay / Bank QR">Fonepay / Bank QR</option>
                <option value="IME Pay">IME Pay</option>
                <option value="Other">Other</option>
              </select>

              <input
                type="text"
                required
                value={premTxnId}
                onChange={(e) => setPremTxnId(e.target.value)}
                placeholder="Transaction ID *"
                data-testid="prem-pay-txn-input"
                className="neu-inset rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <label className="neu-inset rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <span className="flex items-center gap-2 truncate">
                <Upload className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="truncate">
                  {premScreenshot ? '18-Features screenshot attached' : 'Upload Payment Screenshot'}
                </span>
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleScreenshotPick(e.target.files?.[0] ?? null, 'premium')}
              />
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={submittingPrem}
                data-testid="submit-premium-payment-btn"
                className="neu-btn-blue flex-1 py-2.5 px-4 rounded-2xl text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {submittingPrem
                  ? 'Submitting...'
                  : `Buy 18 Premium Features (${formatNprPrice(premPackage.priceNpr)})`}
              </button>

              <a
                href={buildWhatsAppPaymentUrl({
                  customerName: premName || 'Customer',
                  phoneNumber: premPhone || 'Not provided',
                  planName: premPackage.name,
                  amountNpr: premPackage.priceNpr,
                  paymentMethod: premMethod,
                  transactionId: premTxnId || 'Pending',
                  purchaseType: 'premium_features',
                })}
                target="_blank"
                rel="noreferrer"
                className="neu-pill px-3.5 py-2.5 rounded-2xl text-xs font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5"
              >
                WhatsApp
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </form>
        )}

        {premMsg && (
          <div
            data-testid="premium-payment-feedback"
            className={`rounded-2xl p-3 text-xs space-y-1.5 ${
              premMsg.type === 'ok'
                ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
            }`}
          >
            <div className="font-semibold">{premMsg.text}</div>
          </div>
        )}
      </section>

      {/* Activate License Key Card (Unlocks ALL Features) */}
      <section className="neu-card rounded-3xl p-4 space-y-3">
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            Activate License Key (Unlocks All Features)
          </h2>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            Have an Admin-issued License Key? Activate it here to unlock everything: unlimited Voice &amp; Chat, Markets, Documents, Terminal, Browser, BHAPUMA Home, and all 18 Creation Studios.
          </p>
        </div>
        <form onSubmit={(e) => void handleActivate(e)} className="space-y-2.5">
          <input
            type="text"
            value={licenseInput}
            onChange={(e) => setLicenseInput(e.target.value.toUpperCase())}
            placeholder="ROSHNI-XXXX-XXXX-XXXX"
            data-testid="license-key-input"
            className="neu-inset w-full rounded-2xl px-3.5 py-2.5 text-sm font-mono uppercase text-slate-900 dark:text-white"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={actCustomerName}
              onChange={(e) => setActCustomerName(e.target.value)}
              placeholder="Your Name (optional)"
              className="neu-inset rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={actCustomerPhone}
              onChange={(e) => setActCustomerPhone(e.target.value)}
              placeholder="Phone (optional)"
              className="neu-inset rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={activating}
            data-testid="activate-license-btn"
            className="neu-btn-blue w-full py-2.5 rounded-2xl text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {activating ? 'Verifying Key...' : 'Activate Subscription Key'}
          </button>
        </form>
        {activationMsg && (
          <div
            data-testid="activation-feedback"
            className={`rounded-2xl px-3.5 py-2.5 text-xs font-semibold ${
              activationMsg.type === 'ok'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
            }`}
          >
            {activationMsg.text}
          </div>
        )}
      </section>

      {/* PAYMENT HISTORY (Separate Subscription vs 18 Premium Features) */}
      {myPayments.length > 0 && (
        <section data-testid="user-payment-history" className="neu-card rounded-3xl p-4 space-y-2.5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Your Payment History
          </h2>
          {myPayments.map((p) => (
            <div
              key={p.id}
              className="neu-inset rounded-2xl p-3 text-xs flex items-center justify-between gap-2"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${
                      p.purchaseType === 'premium_features'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'bg-blue-500/15 text-blue-700 dark:text-sky-300'
                    }`}
                  >
                    {p.purchaseType === 'premium_features' ? '18 Features' : 'Subscription'}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white truncate">
                    {p.planName} · {formatNprPrice(p.amountNpr)}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-slate-500 truncate">
                  TXN: {p.transactionId} · {p.paymentMethod} · {new Date(p.createdAt).toLocaleDateString()} · {p.status.toUpperCase()}
                </div>
                {p.assignedLicenseKey && (
                  <div className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    Key: {p.assignedLicenseKey}
                  </div>
                )}
              </div>
              {p.status === 'approved' && p.assignedLicenseKey && p.purchaseType !== 'premium_features' && (
                <button
                  type="button"
                  onClick={(e) => void handleActivate(e, p.assignedLicenseKey)}
                  className="neu-btn-blue px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 cursor-pointer"
                >
                  Apply Key
                </button>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
