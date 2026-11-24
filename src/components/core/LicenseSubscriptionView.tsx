import { useEffect, useState, type FormEvent } from 'react';
import {
  Clock,
  ExternalLink,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Maximize2,
  MessageCircle,
  QrCode,
  ShieldCheck,
  Smartphone,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { EntitlementState, PaymentVerificationRequest } from '../../types/license';
import {
  activateLicenseKeyApi,
  fetchMyPaymentsApi,
  submitPaymentRequestApi,
} from '../../utils/licenseApi';
import {
  buildWhatsAppPaymentUrl,
  canShowSuperAdminPanel,
  DEFAULT_PAYMENT_SETTINGS,
  formatNprPrice,
  formatSecondsClock,
  getPlanDurationLabel,
} from '../../utils/licenseLogic';
import {
  mirrorPaymentRequestToFirestore,
  signInWithGoogle,
  signOutGoogle,
} from '../../utils/firebaseClient';

interface LicenseSubscriptionViewProps {
  entitlement: EntitlementState;
  firebaseUser: User | null;
  onEntitlementUpdated: (next: EntitlementState) => void;
  onRefreshEntitlement?: (user?: User | null) => Promise<void>;
  onOpenStudios?: () => void;
  onOpenAdmin?: () => void;
}

export function LicenseSubscriptionView({
  entitlement,
  firebaseUser,
  onEntitlementUpdated,
  onRefreshEntitlement,
  onOpenStudios,
  onOpenAdmin,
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
  const [submittingSub, setSubmittingSub] = useState(false);
  const [subMsg, setSubMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
    whatsappUrl?: string;
  } | null>(null);

  const [myPayments, setMyPayments] = useState<PaymentVerificationRequest[]>([]);
  const [qrZoomOpen, setQrZoomOpen] = useState(false);
  const [googleAuthBusy, setGoogleAuthBusy] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);

  const handleGoogleSync = async () => {
    if (googleAuthBusy) return;
    setGoogleAuthBusy(true);
    setGoogleAuthError(null);
    try {
      const signedInUser = await signInWithGoogle();
      if (onRefreshEntitlement) {
        await onRefreshEntitlement(signedInUser ?? undefined);
      }
    } catch (err) {
      setGoogleAuthError(
        err instanceof Error ? err.message : 'Google Sign-In असफल भयो।'
      );
    } finally {
      setGoogleAuthBusy(false);
    }
  };

  const canShowAdmin = canShowSuperAdminPanel({
    user: firebaseUser,
    entitlement,
  });

  const paymentSettings = entitlement.paymentSettings || DEFAULT_PAYMENT_SETTINGS;

  useEffect(() => {
    void fetchMyPaymentsApi().then(setMyPayments).catch(() => {});
  }, [firebaseUser?.uid]);

  useEffect(() => {
    if (firebaseUser?.displayName && !subName) {
      setSubName(firebaseUser.displayName);
    }
  }, [firebaseUser?.displayName, subName]);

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
        screenshotDataUrl: '',
      });
      if (!res.ok || !res.request) {
        setSubMsg({ type: 'err', text: res.error || 'Submission failed.' });
      } else {
        void mirrorPaymentRequestToFirestore(res.request).catch(() => {});
        setMyPayments((prev) => [res.request!, ...prev]);
        if (res.entitlement) onEntitlementUpdated(res.entitlement);
        setSubTxnId('');
        setSubMsg({
          type: 'ok',
          text: 'Subscription request saved (Pending Admin Verification). Send your payment proof on WhatsApp only so Admin can verify & activate your plan.',
          whatsappUrl: res.whatsappUrl,
        });
      }
    } catch {
      setSubMsg({ type: 'err', text: 'Network error submitting subscription payment.' });
    } finally {
      setSubmittingSub(false);
    }
  };

  const subStatus = entitlement.subscriptionStatus;
  const premStatus = entitlement.premiumFeaturesStatus;
  const allStudiosUnlocked = Boolean(
    entitlement.hasActiveSubscription || premStatus.hasAccess
  );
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

  const premStatusBadgeColor = allStudiosUnlocked
    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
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
            All-Inclusive Subscription Plans &amp; License Keys (Includes all 18+ Creation Studios)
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
            disabled={googleAuthBusy}
            onClick={() => void handleGoogleSync()}
            data-testid="license-google-sync-btn"
            className="neu-pill px-3 py-1.5 rounded-full text-[11px] font-bold text-blue-700 dark:text-sky-300 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <LogIn className="w-3 h-3" />
            {googleAuthBusy ? 'Signing in...' : 'Google Sync'}
          </button>
        )}
      </div>

      {googleAuthError && (
        <div
          data-testid="license-google-auth-error"
          className="rounded-2xl bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300"
        >
          {googleAuthError}
        </div>
      )}

      {canShowAdmin && onOpenAdmin && (
        <section
          data-testid="license-admin-card"
          className="neu-card rounded-3xl p-4 border border-emerald-500/35 flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Super Admin Panel</span>
            </div>
            <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate">
              {firebaseUser?.email} · Sole Owner Access
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenAdmin}
            data-testid="license-open-admin-btn"
            className="px-3.5 py-2 rounded-2xl bg-emerald-600 text-white text-xs font-extrabold shadow-md shrink-0 cursor-pointer"
          >
            Open Admin Panel
          </button>
        </section>
      )}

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
            <div className="text-[10px] text-slate-500 dark:text-slate-400">18 Creation Studios</div>
            <div
              data-testid="premium-access-status"
              className={`font-extrabold ${
                allStudiosUnlocked
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {allStudiosUnlocked ? 'Unlocked' : 'Locked'}
            </div>
          </div>
        </div>

        {/* All 18 Creation Studios Access Bar */}
        <div className="neu-inset rounded-2xl p-3 flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              {allStudiosUnlocked ? (
                <Unlock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-rose-500 shrink-0" />
              )}
              <span>All 18+ Creation Studios</span>
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
              {allStudiosUnlocked
                ? 'Included & Unlocked with your plan'
                : 'Included free with any Subscription Plan or License Key'}
            </div>
          </div>
          {allStudiosUnlocked && onOpenStudios ? (
            <button
              type="button"
              onClick={onOpenStudios}
              className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase shrink-0 cursor-pointer ${premStatusBadgeColor}`}
            >
              OPEN STUDIOS
            </button>
          ) : (
            <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${premStatusBadgeColor}`}>
              {allStudiosUnlocked ? 'UNLOCKED' : 'LOCKED'}
            </span>
          )}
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
              Every Subscription Plan unlocks everything: unlimited Voice Command &amp; Chat, all 18+ Creation Studios, Markets, Documents, Terminal, Browser &amp; BHAPUMA Home — no extra payment required. Free users get 10 min/day Voice &amp; Chat only.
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

        {/* OFFICIAL PAYMENT QR CARD (Uncropped Original Image · Preserves Embedded Payment Destination) */}
        <div
          data-testid="payment-qr-card"
          className="neu-inset rounded-3xl p-4 space-y-3 border border-blue-500/15"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-blue-600 shrink-0" />
                <span>{paymentSettings.paymentTitle}</span>
              </h3>
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                Recipient: {paymentSettings.paymentRecipient}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setQrZoomOpen(true)}
              data-testid="zoom-payment-qr-btn"
              className="neu-pill px-2.5 py-1 rounded-full text-[10px] font-bold text-blue-700 dark:text-sky-300 inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
              Enlarge QR
            </button>
          </div>

          <div className="bg-white rounded-2xl p-2 shadow-sm w-fit mx-auto">
            <img
              src={paymentSettings.qrImageUrl}
              alt={paymentSettings.paymentTitle}
              data-testid="official-payment-qr-img"
              className="w-56 h-56 sm:w-64 sm:h-64 object-contain block mx-auto"
            />
          </div>

          <p className="text-[11px] text-slate-600 dark:text-slate-300 text-center leading-relaxed">
            {paymentSettings.paymentInstructions}
          </p>

          {selectedPlan && (
            <div className="text-center text-xs font-mono font-extrabold text-blue-700 dark:text-sky-300">
              Selected Amount: {formatNprPrice(selectedPlan.priceNpr)} ({selectedPlan.name})
            </div>
          )}
        </div>

        {/* Subscription Payment Form */}
        {entitlement.plans.length > 0 && (
          <form onSubmit={(e) => void handleSubscriptionSubmit(e)} className="space-y-2.5 pt-2 border-t border-slate-300/40 dark:border-slate-700/50">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {subStatus.status === 'active'
                ? 'Renew / Upgrade Subscription Payment'
                : 'Submit Payment Transaction & WhatsApp Proof'}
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

            <div
              data-testid="whatsapp-proof-only-box"
              className="neu-inset rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>Payment Proof: WhatsApp Only</span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Send your payment screenshot / proof directly on WhatsApp (+977 9704227689).
                </div>
              </div>
            </div>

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
                  : `Submit Order (${selectedPlan ? formatNprPrice(selectedPlan.priceNpr) : ''})`}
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
                data-testid="whatsapp-proof-btn"
                className="neu-pill px-3.5 py-2.5 rounded-2xl text-xs font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Send Proof on WhatsApp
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
                data-testid="feedback-whatsapp-proof-link"
                className="inline-flex items-center gap-1 font-bold underline"
              >
                Send Proof on WhatsApp
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}
      </section>

      {/* Activate License Key Card (One Key = One Device & Account Security) */}
      <section className="neu-card rounded-3xl p-4 space-y-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              Activate License Key (Unlocks All Features)
            </h2>
            <span
              data-testid="one-key-one-device-badge"
              className="px-2.5 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-sky-300 text-[10px] font-extrabold uppercase inline-flex items-center gap-1"
            >
              <Lock className="w-3 h-3" />
              One Key = One Device
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            Each key permanently binds to your <strong>first activated account and single device (1/1)</strong>. Keys cannot be shared, reused on a second device, or self-transferred. Only BHAPUMA Super Admin can reset or reassign a license key.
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
      {/* QR Zoom Modal */}
      {qrZoomOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Official BHAPUMA Payment QR"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setQrZoomOpen(false)}
        >
          <div
            className="neu-card rounded-3xl p-5 max-w-sm w-full space-y-3 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                {paymentSettings.paymentTitle}
              </div>
              <button
                type="button"
                onClick={() => setQrZoomOpen(false)}
                aria-label="Close QR zoom"
                className="neu-circle-btn w-8 h-8 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-white rounded-2xl p-2 w-fit mx-auto">
              <img
                src={paymentSettings.qrImageUrl}
                alt={paymentSettings.paymentTitle}
                className="w-72 h-72 sm:w-80 sm:h-80 object-contain block mx-auto"
              />
            </div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {paymentSettings.paymentRecipient}
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300">
              {paymentSettings.paymentInstructions}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
