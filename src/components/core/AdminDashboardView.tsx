import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  FileText,
  KeyRound,
  Lock,
  LogOut,
  Palette,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  Unlock,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AdminOverviewData,
  BrandingConfig,
  EntitlementState,
  LicenseRecord,
  LicenseStatus,
  PaymentSettingsConfig,
  SubscriptionPlan,
  UserSummaryRecord,
} from '../../types/license';
import {
  adminDecidePaymentApi,
  adminGenerateKeysApi,
  adminManageUserPremiumApi,
  adminManageUserSubscriptionApi,
  adminSaveBrandingApi,
  adminSavePaymentSettingsApi,
  adminSavePlanApi,
  adminUpdateKeyApi,
  fetchAdminOverviewApi,
} from '../../utils/licenseApi';
import {
  adminDecidePaymentInFirestore,
  adminGenerateKeysInFirestore,
  adminUpdateKeyInFirestore,
  fetchAdminOverviewFromFirestore,
  mirrorAdminActivationToFirestore,
  mirrorAdminBrandingToFirestore,
  mirrorAdminLicenseToFirestore,
  mirrorAdminPaymentSettingsToFirestore,
  mirrorAdminPlanToFirestore,
  signOutGoogle,
} from '../../utils/firebaseClient';
import { compressImageForFirestore } from '../../utils/deviceIdentity';
import {
  canShowSuperAdminPanel,
  DEFAULT_PAYMENT_SETTINGS,
  formatNprPrice,
  formatSecondsClock,
  validatePaymentSettingsUpdate,
} from '../../utils/licenseLogic';

interface AdminDashboardViewProps {
  firebaseUser: User | null;
  entitlement: EntitlementState;
  onRefreshEntitlement: () => Promise<void>;
}

type AdminTab = 'overview' | 'plans' | 'payments' | 'users' | 'keys' | 'payment_qr' | 'audit' | 'branding';

export function AdminDashboardView({
  firebaseUser,
  entitlement,
  onRefreshEntitlement,
}: AdminDashboardViewProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'subscription' | 'premium_features'>('all');
  const [licenseStatusFilter, setLicenseStatusFilter] = useState<'all' | LicenseStatus>('all');

  // Plan price drafts keyed by planId
  const [planPriceDrafts, setPlanPriceDrafts] = useState<Record<string, string>>({});
  const [planActiveDrafts, setPlanActiveDrafts] = useState<Record<string, boolean>>({});

  // Key generator state (strictly 1 Key = 1 Device)
  const [genPlanId, setGenPlanId] = useState('plan-1m');
  const [genQty, setGenQty] = useState(1);
  const [genName, setGenName] = useState('');
  const [genPhone, setGenPhone] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Branding & Payment QR editor states
  const [brandingDraft, setBrandingDraft] = useState<BrandingConfig>(entitlement.branding);
  const [paymentQrDraft, setPaymentQrDraft] = useState<PaymentSettingsConfig>(
    entitlement.paymentSettings || DEFAULT_PAYMENT_SETTINGS
  );

  const syncDraftsFromOverview = useCallback((data: AdminOverviewData) => {
    const prices: Record<string, string> = {};
    const actives: Record<string, boolean> = {};
    for (const p of data.allPlans) {
      prices[p.id] = String(p.priceNpr);
      actives[p.id] = p.isActive;
    }
    setPlanPriceDrafts(prices);
    setPlanActiveDrafts(actives);
    setBrandingDraft(data.branding);
    setPaymentQrDraft(data.paymentSettings || DEFAULT_PAYMENT_SETTINGS);
  }, []);

  const [syncSource, setSyncSource] = useState<'server' | 'firestore'>('server');

  const isAuthorizedSuperAdmin = canShowSuperAdminPanel({
    user: firebaseUser,
    entitlement,
  });

  const loadOverview = useCallback(async () => {
    if (!firebaseUser || !isAuthorizedSuperAdmin) {
      setOverview(null);
      setAuthError(
        firebaseUser
          ? 'Only the sole owner Super Admin account can access the Super Admin Control Center.'
          : null
      );
      return;
    }
    setLoading(true);
    setAuthError(null);
    try {
      const data = await fetchAdminOverviewApi();
      setOverview(data);
      setSyncSource('server');
      syncDraftsFromOverview(data);
    } catch (serverErr) {
      try {
        const fsData = await fetchAdminOverviewFromFirestore();
        setOverview(fsData);
        setSyncSource('firestore');
        syncDraftsFromOverview(fsData);
      } catch (fsErr) {
        setOverview(null);
        setAuthError(
          fsErr instanceof Error
            ? fsErr.message
            : serverErr instanceof Error
            ? serverErr.message
            : 'Super Admin authorization required.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, isAuthorizedSuperAdmin, syncDraftsFromOverview]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSavePlan = async (plan: SubscriptionPlan) => {
    setStatusMsg(null);
    const priceNpr = Number(planPriceDrafts[plan.id] ?? plan.priceNpr);
    const isActive = planActiveDrafts[plan.id] ?? plan.isActive;
    try {
      const res = await adminSavePlanApi({
        id: plan.id,
        priceNpr,
        isActive,
        description: plan.description,
      });
      void mirrorAdminPlanToFirestore(res.plan).catch(() => {});
      setStatusMsg(
        `Updated "${res.plan.name}" -> ${formatNprPrice(res.plan.priceNpr)} (${
          res.plan.isActive ? 'Enabled' : 'Disabled'
        }). Applies to future purchases only.`
      );
      await loadOverview();
      await onRefreshEntitlement();
    } catch {
      try {
        const updatedPlan: SubscriptionPlan = {
          ...plan,
          priceNpr: Number.isFinite(priceNpr) && priceNpr > 0 ? Math.round(priceNpr) : plan.priceNpr,
          isActive,
          updatedAt: new Date().toISOString(),
        };
        await mirrorAdminPlanToFirestore(updatedPlan);
        setStatusMsg(`Saved "${updatedPlan.name}" (${formatNprPrice(updatedPlan.priceNpr)}) to Firestore.`);
        await loadOverview();
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'Could not update plan.');
      }
    }
  };

  const handlePaymentDecision = async (paymentId: string, action: 'approve' | 'reject') => {
    setStatusMsg(null);
    try {
      const res = await adminDecidePaymentApi(paymentId, { action, maxDevices: 1 });
      if (res.license) {
        void mirrorAdminLicenseToFirestore(res.license).catch(() => {});
      }
      const isPrem = res.payment.purchaseType === 'premium_features';
      setStatusMsg(
        action === 'approve'
          ? isPrem
            ? `Approved 18 Premium Features payment for ${res.payment.customerName} (Unlocked).`
            : `Approved Subscription payment for ${res.payment.customerName} (Key: ${res.license?.key}).`
          : `Rejected ${isPrem ? '18 Premium Features' : 'Subscription'} payment request.`
      );
      await loadOverview();
      await onRefreshEntitlement();
    } catch {
      try {
        const target = overview?.payments.find((p) => p.id === paymentId);
        if (!target) throw new Error('Payment record not found.');
        const matchingPlan = overview?.allPlans.find((pl) => pl.id === target.planId);
        const fsRes = await adminDecidePaymentInFirestore({ payment: target, action, plan: matchingPlan });
        setStatusMsg(
          action === 'approve'
            ? `Approved via Firestore for ${fsRes.payment.customerName}${fsRes.license ? ` (Key: ${fsRes.license.key})` : ''}.`
            : `Rejected payment via Firestore.`
        );
        await loadOverview();
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'Decision failed.');
      }
    }
  };

  const handleUserSubAction = async (
    subjectKey: string,
    payload: Parameters<typeof adminManageUserSubscriptionApi>[1],
    label: string
  ) => {
    setStatusMsg(null);
    try {
      await adminManageUserSubscriptionApi(subjectKey, payload);
      setStatusMsg(`${subjectKey}: ${label}`);
      await loadOverview();
      await onRefreshEntitlement();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'User subscription update failed.');
    }
  };

  const handleUserPremAction = async (
    subjectKey: string,
    action: 'grant' | 'revoke'
  ) => {
    setStatusMsg(null);
    try {
      await adminManageUserPremiumApi(subjectKey, { action });
      setStatusMsg(
        `${subjectKey}: ${
          action === 'grant' ? '18 Premium Features Granted' : '18 Premium Features Revoked'
        }`
      );
      await loadOverview();
      await onRefreshEntitlement();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '18 Premium Features update failed.');
    }
  };

  const handleGenerateKeys = async (e: FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      const res = await adminGenerateKeysApi({
        planId: genPlanId,
        maxDevices: 1,
        quantity: Number(genQty) || 1,
        assignedToName: genName.trim() || undefined,
        assignedToPhone: genPhone.trim() || undefined,
      });
      for (const lic of res.keys) {
        void mirrorAdminLicenseToFirestore(lic).catch(() => {});
      }
      setStatusMsg(`Generated ${res.keys.length} 1-device subscription license key(s): ${res.keys[0]?.key || ''}`);
      setGenName('');
      setGenPhone('');
      await loadOverview();
    } catch {
      try {
        const selectedPlan = overview?.allPlans.find((p) => p.id === genPlanId) || overview?.allPlans[0];
        if (!selectedPlan) throw new Error('Select a valid subscription plan.');
        const keys = await adminGenerateKeysInFirestore({
          plan: selectedPlan,
          quantity: Number(genQty) || 1,
          assignedToName: genName.trim() || undefined,
          assignedToPhone: genPhone.trim() || undefined,
        });
        setStatusMsg(`Generated ${keys.length} key(s) in Firestore: ${keys[0]?.key || ''}`);
        setGenName('');
        setGenPhone('');
        await loadOverview();
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'Failed to generate keys.');
      }
    }
  };

  const handlePatchKey = async (
    lic: LicenseRecord,
    patch: Parameters<typeof adminUpdateKeyApi>[1],
    label: string
  ) => {
    setStatusMsg(null);
    try {
      const res = await adminUpdateKeyApi(lic.key, patch);
      void mirrorAdminLicenseToFirestore(res.license).catch(() => {});
      void mirrorAdminActivationToFirestore({
        id: `act_${Date.now()}`,
        licenseKey: lic.key,
        deviceHash: lic.boundDevices[0]?.deviceHash || '',
        customerName: res.license.assignedToName || lic.assignedToName || 'Customer',
        action: patch.resetDevices
          ? 'device_reset'
          : patch.reassign
          ? 'reassigned'
          : patch.status === 'revoked'
          ? 'revoked'
          : 'reactivated',
        detail: label,
        createdAt: new Date().toISOString(),
      }).catch(() => {});
      setStatusMsg(`${lic.key}: ${label}`);
      await loadOverview();
      await onRefreshEntitlement();
    } catch {
      try {
        await adminUpdateKeyInFirestore(lic, patch);
        setStatusMsg(`${lic.key}: ${label} (Firestore)`);
        await loadOverview();
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'Key update failed.');
      }
    }
  };

  const handleSavePaymentQr = async (e: FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      const res = await adminSavePaymentSettingsApi(paymentQrDraft);
      void mirrorAdminPaymentSettingsToFirestore(res.paymentSettings).catch(() => {});
      setPaymentQrDraft(res.paymentSettings);
      setStatusMsg('Official Payment QR & payment settings updated successfully.');
      await loadOverview();
      await onRefreshEntitlement();
    } catch {
      try {
        const validated = validatePaymentSettingsUpdate(
          paymentQrDraft,
          overview?.paymentSettings || DEFAULT_PAYMENT_SETTINGS
        );
        if (!validated.ok) throw new Error(validated.error);
        await mirrorAdminPaymentSettingsToFirestore({
          ...validated.settings,
          updatedByEmail: firebaseUser?.email || validated.settings.updatedByEmail,
        });
        setPaymentQrDraft(validated.settings);
        setStatusMsg('Official Payment QR saved to Firestore.');
        await loadOverview();
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'Failed to update payment QR settings.');
      }
    }
  };

  const handleRestoreOfficialQr = async () => {
    setStatusMsg(null);
    try {
      const res = await adminSavePaymentSettingsApi({ resetToDefault: true });
      void mirrorAdminPaymentSettingsToFirestore(res.paymentSettings).catch(() => {});
      setPaymentQrDraft(res.paymentSettings);
      setStatusMsg('Restored your exact original official Payment QR image.');
      await loadOverview();
      await onRefreshEntitlement();
    } catch {
      try {
        await mirrorAdminPaymentSettingsToFirestore(DEFAULT_PAYMENT_SETTINGS);
        setPaymentQrDraft(DEFAULT_PAYMENT_SETTINGS);
        setStatusMsg('Restored official Payment QR in Firestore.');
        await loadOverview();
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'Failed to restore official QR.');
      }
    }
  };

  const handleSaveBranding = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await adminSaveBrandingApi(brandingDraft);
      void mirrorAdminBrandingToFirestore(res.branding).catch(() => {});
      setStatusMsg('Live Custom Branding updated across BHAPUMA.');
      await loadOverview();
      await onRefreshEntitlement();
    } catch {
      try {
        await mirrorAdminBrandingToFirestore(brandingDraft);
        setStatusMsg('Branding saved to Firestore.');
        await loadOverview();
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'Failed to save branding.');
      }
    }
  };

  if (!firebaseUser || !isAuthorizedSuperAdmin) {
    return null;
  }

  const q = search.trim().toLowerCase();
  const allLicenses = overview?.licenses || [];
  const licenses = allLicenses.filter((l) => {
    if (licenseStatusFilter !== 'all' && l.status !== licenseStatusFilter) return false;
    if (!q) return true;
    return (
      l.key.toLowerCase().includes(q) ||
      l.assignedToName.toLowerCase().includes(q) ||
      l.assignedToPhone.toLowerCase().includes(q) ||
      (l.ownerEmail || '').toLowerCase().includes(q) ||
      (l.ownerUid || '').toLowerCase().includes(q) ||
      l.boundDevices.some(
        (d) =>
          d.deviceHash.toLowerCase().includes(q) ||
          d.deviceLabel.toLowerCase().includes(q)
      ) ||
      l.planName.toLowerCase().includes(q)
    );
  });
  const auditLogs = (overview?.activations || []).filter(
    (a) =>
      !q ||
      a.licenseKey.toLowerCase().includes(q) ||
      a.customerName.toLowerCase().includes(q) ||
      a.action.toLowerCase().includes(q) ||
      (a.detail || '').toLowerCase().includes(q) ||
      (a.actorEmail || '').toLowerCase().includes(q) ||
      (a.deviceHash || '').toLowerCase().includes(q)
  );
  const payments = (overview?.payments || []).filter((p) => {
    if (paymentFilter !== 'all' && p.purchaseType !== paymentFilter) return false;
    if (!q) return true;
    return (
      p.customerName.toLowerCase().includes(q) ||
      p.phoneNumber.toLowerCase().includes(q) ||
      p.transactionId.toLowerCase().includes(q) ||
      p.planName.toLowerCase().includes(q)
    );
  });
  const users = (overview?.users || []).filter(
    (u) =>
      !q ||
      u.customerName.toLowerCase().includes(q) ||
      u.customerEmail.toLowerCase().includes(q) ||
      u.customerPhone.toLowerCase().includes(q) ||
      u.subjectKey.toLowerCase().includes(q) ||
      u.subscription.planName.toLowerCase().includes(q)
  );

  const pendingSubCount = (overview?.payments || []).filter(
    (p) => p.status === 'pending' && p.purchaseType !== 'premium_features'
  ).length;
  const pendingPremCount = (overview?.payments || []).filter(
    (p) => p.status === 'pending' && p.purchaseType === 'premium_features'
  ).length;

  return (
    <div
      data-testid="admin-dashboard-view"
      className="max-w-4xl mx-auto px-3.5 pt-2 pb-28 space-y-3.5"
    >
      {/* Top Super Admin Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
            <span className="truncate">Super Admin Control Center</span>
          </h1>
          <p className="text-[11px] font-mono text-slate-500 truncate">
            {firebaseUser.email} · Sole Owner (Delegation Disabled)
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void loadOverview()}
            aria-label="Refresh admin data"
            className="neu-circle-btn w-8 h-8 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => void signOutGoogle()}
            aria-label="Sign out admin"
            className="neu-circle-btn w-8 h-8 rounded-full flex items-center justify-center text-rose-600 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'keys', label: `Keys (${allLicenses.length})` },
            { id: 'payments', label: `Payments (${pendingSubCount + pendingPremCount})` },
            { id: 'payment_qr', label: 'Payment QR' },
            { id: 'audit', label: `Audit Logs (${overview?.activations.length || 0})` },
            { id: 'users', label: `Users (${overview?.users.length || 0})` },
            { id: 'plans', label: 'Plans' },
            { id: 'branding', label: 'Branding' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            data-testid={`admin-tab-${t.id}`}
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap cursor-pointer ${
              tab === t.id
                ? 'neu-btn-blue text-white'
                : 'neu-pill text-slate-700 dark:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {syncSource === 'firestore' && overview && (
        <div className="rounded-2xl bg-blue-500/10 text-blue-800 dark:text-sky-200 px-3.5 py-2 text-[11px] font-semibold">
          Connected via Direct Cloud Firestore Sync ({firebaseUser.email})
        </div>
      )}

      {authError && !overview && (
        <div
          data-testid="admin-error-banner"
          className="neu-card rounded-3xl p-4 space-y-2 border border-rose-500/30"
        >
          <div className="text-xs font-bold text-rose-700 dark:text-rose-300">
            {authError}
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="neu-btn-blue px-3.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer"
          >
            Retry Admin Load
          </button>
        </div>
      )}

      {loading && !overview && (
        <div className="neu-card rounded-3xl p-5 text-center text-xs font-semibold text-slate-600 dark:text-slate-300">
          Loading Super Admin Control Center...
        </div>
      )}

      {statusMsg && (
        <div className="rounded-2xl bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 px-3.5 py-2.5 text-xs font-semibold">
          {statusMsg}
        </div>
      )}

      {/* Search Bar */}
      {(tab === 'overview' || tab === 'users' || tab === 'keys' || tab === 'payments' || tab === 'audit') && (
        <div className="neu-inset rounded-full px-3.5 py-2 flex items-center gap-2">
          <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, email, device ID, TXN ID, license key..."
            className="bg-transparent w-full text-xs text-slate-900 dark:text-white focus:outline-none"
          />
        </div>
      )}

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && overview && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="neu-card rounded-2xl p-3">
              <div className="text-[11px] text-slate-500">Subscription Revenue</div>
              <div
                data-testid="admin-sub-revenue"
                className="text-lg font-extrabold text-blue-600 tabular-nums"
              >
                {formatNprPrice(overview.revenue.subscriptionRevenueNpr)}
              </div>
              <div className="text-[10px] text-slate-500">
                {overview.revenue.approvedSubscriptionCount} approved
              </div>
            </div>
            <div className="neu-card rounded-2xl p-3">
              <div className="text-[11px] text-slate-500">18 Features Revenue</div>
              <div
                data-testid="admin-premium-revenue"
                className="text-lg font-extrabold text-amber-600 tabular-nums"
              >
                {formatNprPrice(overview.revenue.premiumFeaturesRevenueNpr)}
              </div>
              <div className="text-[10px] text-slate-500">
                {overview.revenue.approvedPremiumCount} approved
              </div>
            </div>
            <div className="neu-card rounded-2xl p-3 col-span-2 sm:col-span-1">
              <div className="text-[11px] text-slate-500">Total Verified Revenue</div>
              <div className="text-lg font-extrabold text-emerald-600 tabular-nums">
                {formatNprPrice(overview.revenue.totalRevenueNpr)}
              </div>
              <div className="text-[10px] text-slate-500">Combined NPR</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="neu-card rounded-2xl p-3">
              <div className="text-[11px] text-slate-500">Active Subscriptions</div>
              <div className="text-xl font-extrabold text-emerald-600 tabular-nums">
                {overview.users.filter((u) => u.subscription.status === 'active').length}
              </div>
            </div>
            <div className="neu-card rounded-2xl p-3">
              <div className="text-[11px] text-slate-500">18 Features Unlocked Users</div>
              <div className="text-xl font-extrabold text-amber-600 tabular-nums">
                {overview.users.filter((u) => u.premiumFeatures.hasAccess).length}
              </div>
            </div>
            <div className="neu-card rounded-2xl p-3">
              <div className="text-[11px] text-slate-500">Pending Sub / Premium</div>
              <div className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {pendingSubCount} / {pendingPremCount}
              </div>
            </div>
            <div className="neu-card rounded-2xl p-3">
              <div className="text-[11px] text-slate-500">Free Trial Devices Today</div>
              <div className="text-xl font-extrabold text-blue-600 tabular-nums">
                {overview.usageRecords.length}
              </div>
            </div>
          </div>

          <div className="neu-card rounded-3xl p-4 space-y-2">
            <h2 className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
              All-Inclusive Plan Policy
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Every Subscription Plan (NPR 111–9,631) and License Key now automatically unlocks all 18+ Creation Studios, Markets, Documents, Terminal, Browser, and BHAPUMA Home with no separate add-on charge.
            </p>
          </div>
        </div>
      )}

      {/* TAB: PLANS & 18-FEATURES PRICING */}
      {tab === 'plans' && overview && (
        <div className="space-y-3">
          {/* 6 Official Subscription Plans Editor */}
          <div className="neu-card rounded-3xl p-4 space-y-3" data-testid="admin-pricing-catalog">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                6 Subscription Plans Pricing &amp; Toggles (NPR)
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Edit any plan&apos;s price or enable/disable it. Changes affect future purchases only (existing payments stay intact).
              </p>
            </div>

            <div className="space-y-2.5">
              {overview.allPlans.map((plan) => (
                <div
                  key={plan.id}
                  data-testid={`admin-plan-row-${plan.id}`}
                  className="neu-inset rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-[120px]">
                    <div className="font-extrabold text-slate-900 dark:text-white">
                      {plan.name}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {plan.isLifetime ? 'Never expires' : `${plan.durationDays} days`}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="flex items-center gap-1 text-[11px] font-mono">
                      <span>NPR</span>
                      <input
                        type="number"
                        min={1}
                        max={1000000}
                        value={planPriceDrafts[plan.id] ?? String(plan.priceNpr)}
                        onChange={(e) =>
                          setPlanPriceDrafts((prev) => ({ ...prev, [plan.id]: e.target.value }))
                        }
                        aria-label={`${plan.name} NPR Price`}
                        className="neu-card w-24 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 dark:text-white"
                      />
                    </label>

                    <label className="flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={planActiveDrafts[plan.id] ?? plan.isActive}
                        onChange={(e) =>
                          setPlanActiveDrafts((prev) => ({
                            ...prev,
                            [plan.id]: e.target.checked,
                          }))
                        }
                        className="accent-blue-600"
                      />
                      Active
                    </label>

                    <button
                      type="button"
                      onClick={() => void handleSavePlan(plan)}
                      className="neu-btn-blue px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Daily Trial Usage & Audit Logs */}
          <div className="neu-card rounded-3xl p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
              Today&apos;s Daily Trial Usage Logs
            </h3>
            {overview.usageRecords.length === 0 ? (
              <div className="text-xs text-slate-500">No usage recorded today yet.</div>
            ) : (
              overview.usageRecords.slice(0, 15).map((u) => (
                <div key={u.id} className="neu-inset rounded-xl px-3 py-2 text-[11px] flex justify-between font-mono">
                  <span className="truncate max-w-[180px]">{u.subjectKey}</span>
                  <span>
                    V:{formatSecondsClock(u.voiceSeconds)} + T:{formatSecondsClock(u.textSeconds)} ={' '}
                    {formatSecondsClock(u.totalSeconds)}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="neu-card rounded-3xl p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
              Audit History
            </h3>
            {overview.activations.slice(0, 15).map((a) => (
              <div key={a.id} className="neu-inset rounded-xl px-3 py-2 text-[11px]">
                <div className="font-mono font-bold text-slate-900 dark:text-white">
                  {a.licenseKey} · {a.action.toUpperCase()}
                </div>
                <div className="text-slate-500 truncate">
                  {a.customerName} {a.detail ? `· ${a.detail}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: PAYMENTS (SEPARATE SUBSCRIPTION vs 18 PREMIUM FEATURES APPROVAL) */}
      {tab === 'payments' && (
        <div className="space-y-3">
          <div className="flex gap-1.5 flex-wrap">
            {(
              [
                { id: 'all', label: 'All Requests' },
                { id: 'subscription', label: `Subscription (${pendingSubCount} pending)` },
                { id: 'premium_features', label: `18 Premium Features (${pendingPremCount} pending)` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPaymentFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${
                  paymentFilter === f.id
                    ? 'neu-btn-blue text-white'
                    : 'neu-pill text-slate-700 dark:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {payments.length === 0 ? (
            <div className="neu-card rounded-3xl p-5 text-center text-xs text-slate-500">
              No payment verification requests in this category.
            </div>
          ) : (
            payments.map((pay) => {
              const isPrem = pay.purchaseType === 'premium_features';
              return (
                <div key={pay.id} className="neu-card rounded-3xl p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${
                            isPrem
                              ? 'bg-amber-500/15 text-amber-700'
                              : 'bg-blue-500/15 text-blue-700'
                          }`}
                        >
                          {isPrem ? '18 Premium Features' : 'Subscription'}
                        </span>
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {pay.customerName} · {pay.phoneNumber}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {pay.planName} ({formatNprPrice(pay.amountNpr)}) via <strong>{pay.paymentMethod}</strong>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        TXN: {pay.transactionId} · {new Date(pay.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                        pay.status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-700'
                          : pay.status === 'rejected'
                          ? 'bg-rose-500/15 text-rose-700'
                          : 'bg-amber-500/15 text-amber-700'
                      }`}
                    >
                      {pay.status}
                    </span>
                  </div>

                  {pay.screenshotDataUrl && (
                    <img
                      src={pay.screenshotDataUrl}
                      alt="Customer payment screenshot"
                      className="w-full max-h-44 object-contain rounded-2xl neu-inset p-1"
                    />
                  )}

                  {pay.assignedLicenseKey && (
                    <div className="neu-inset rounded-xl px-3 py-2 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      Issued Key: {pay.assignedLicenseKey}
                    </div>
                  )}

                  {pay.status === 'pending' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handlePaymentDecision(pay.id, 'approve')}
                        className="neu-btn-blue flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {isPrem ? 'Approve & Unlock 18 Features' : 'Approve Subscription'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePaymentDecision(pay.id, 'reject')}
                        className="neu-pill px-4 py-2 rounded-xl text-xs font-bold text-rose-600 flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB: USERS & SUBSCRIBERS MANAGEMENT */}
      {tab === 'users' && overview && (
        <div className="space-y-2.5">
          {users.length === 0 ? (
            <div className="neu-card rounded-3xl p-5 text-center text-xs text-slate-500">
              No users tracked yet. Users appear automatically once they open the app or submit a request.
            </div>
          ) : (
            users.map((u) => (
              <UserAdminCard
                key={u.subjectKey}
                user={u}
                plans={overview.allPlans}
                onSubAction={(payload, label) => void handleUserSubAction(u.subjectKey, payload, label)}
                onPremAction={(action) => void handleUserPremAction(u.subjectKey, action)}
              />
            ))
          )}
        </div>
      )}

      {/* TAB: KEYS & DEVICE MANAGEMENT (STRICT ONE KEY = ONE DEVICE) */}
      {tab === 'keys' && (
        <div className="space-y-3">
          <form onSubmit={(e) => void handleGenerateKeys(e)} className="neu-card rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-blue-600" />
                Generate License Keys
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-sky-300 text-[10px] font-extrabold uppercase inline-flex items-center gap-1">
                <Lock className="w-3 h-3" />
                1 Key = 1 Device &amp; Account
              </span>
            </div>

            <select
              value={genPlanId}
              onChange={(e) => setGenPlanId(e.target.value)}
              className="neu-inset w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              {(overview?.allPlans || entitlement.plans).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatNprPrice(p.priceNpr)} ({p.isLifetime ? 'Never expires' : `${p.durationDays}d`})
                </option>
              ))}
            </select>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="text-[11px] space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Binding Policy</span>
                <div className="neu-inset w-full rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold text-blue-700 dark:text-sky-300">
                  1 Device Only
                </div>
              </div>
              <label className="text-[11px] space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Quantity</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={genQty}
                  onChange={(e) => setGenQty(Number(e.target.value))}
                  className="neu-inset w-full rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                />
              </label>
              <label className="text-[11px] space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Customer Name</span>
                <input
                  type="text"
                  value={genName}
                  onChange={(e) => setGenName(e.target.value)}
                  placeholder="Optional"
                  className="neu-inset w-full rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </label>
              <label className="text-[11px] space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Phone</span>
                <input
                  type="text"
                  value={genPhone}
                  onChange={(e) => setGenPhone(e.target.value)}
                  placeholder="Optional"
                  className="neu-inset w-full rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                />
              </label>
            </div>

            <button
              type="submit"
              data-testid="admin-generate-key-btn"
              className="neu-btn-blue w-full py-2.5 rounded-2xl text-xs font-bold cursor-pointer"
            >
              Generate 1-Device License Key(s)
            </button>
          </form>

          {/* Status Filter Bar: Unused, Active, Revoked, Expired */}
          <div className="flex gap-1.5 flex-wrap">
            {(
              [
                { id: 'all', label: `All (${allLicenses.length})` },
                { id: 'unused', label: `Unused (${allLicenses.filter((l) => l.status === 'unused').length})` },
                { id: 'active', label: `Active (${allLicenses.filter((l) => l.status === 'active').length})` },
                { id: 'revoked', label: `Revoked (${allLicenses.filter((l) => l.status === 'revoked').length})` },
                { id: 'expired', label: `Expired (${allLicenses.filter((l) => l.status === 'expired').length})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setLicenseStatusFilter(f.id)}
                data-testid={`license-filter-${f.id}`}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${
                  licenseStatusFilter === f.id
                    ? 'neu-btn-blue text-white'
                    : 'neu-pill text-slate-700 dark:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            {licenses.length === 0 ? (
              <div className="neu-card rounded-3xl p-5 text-center text-xs text-slate-500">
                No license keys match the current filter.
              </div>
            ) : (
              licenses.map((lic) => (
                <LicenseRowCard
                  key={lic.key}
                  license={lic}
                  copied={copiedKey === lic.key}
                  onCopy={() => {
                    void navigator.clipboard?.writeText(lic.key);
                    setCopiedKey(lic.key);
                    window.setTimeout(() => setCopiedKey(null), 1500);
                  }}
                  onPatch={(patch, label) => void handlePatchKey(lic, patch, label)}
                />
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB: OFFICIAL PAYMENT QR & SETTINGS (SUPER ADMIN ONLY) */}
      {tab === 'payment_qr' && (
        <form onSubmit={(e) => void handleSavePaymentQr(e)} className="neu-card rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <QrCode className="w-4 h-4 text-blue-600" />
              Official Payment QR &amp; Settings (Super Admin Only)
            </h2>
            <button
              type="button"
              onClick={() => void handleRestoreOfficialQr()}
              data-testid="restore-official-qr-btn"
              className="neu-pill px-3 py-1.5 rounded-full text-[11px] font-bold text-blue-700 dark:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Restore Original QR
            </button>
          </div>

          <div className="bg-white rounded-2xl p-2 w-fit mx-auto shadow-sm">
            <img
              src={paymentQrDraft.qrImageUrl}
              alt={paymentQrDraft.paymentTitle}
              data-testid="admin-qr-preview"
              className="w-52 h-52 object-contain block mx-auto"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Payment Card Title</span>
              <input
                type="text"
                value={paymentQrDraft.paymentTitle}
                onChange={(e) => setPaymentQrDraft((p) => ({ ...p, paymentTitle: e.target.value }))}
                className="neu-inset w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Recipient Name</span>
              <input
                type="text"
                value={paymentQrDraft.paymentRecipient}
                onChange={(e) => setPaymentQrDraft((p) => ({ ...p, paymentRecipient: e.target.value }))}
                className="neu-inset w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs sm:col-span-2">
              <span className="font-semibold text-slate-600 dark:text-slate-300">WhatsApp Proof Number (digits only)</span>
              <input
                type="text"
                value={paymentQrDraft.whatsappNumber}
                onChange={(e) => setPaymentQrDraft((p) => ({ ...p, whatsappNumber: e.target.value }))}
                className="neu-inset w-full rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs sm:col-span-2">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Payment Instructions</span>
              <textarea
                rows={2}
                value={paymentQrDraft.paymentInstructions}
                onChange={(e) => setPaymentQrDraft((p) => ({ ...p, paymentInstructions: e.target.value }))}
                className="neu-inset w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </label>
          </div>

          <label className="neu-inset rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer">
            <span className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-blue-600" />
              <span>Upload Replacement QR Image (Optional)</span>
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const compressed = await compressImageForFirestore(file, 200000);
                setPaymentQrDraft((p) => ({ ...p, qrImageUrl: compressed }));
              }}
            />
          </label>

          <button type="submit" className="neu-btn-blue w-full py-2.5 rounded-2xl text-xs font-bold cursor-pointer">
            Save Payment QR &amp; Settings
          </button>
        </form>
      )}

      {/* TAB: IMMUTABLE AUDIT LOGS */}
      {tab === 'audit' && (
        <div data-testid="admin-audit-logs-tab" className="neu-card rounded-3xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-blue-600" />
              Immutable Administrative &amp; Security Audit Logs
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold uppercase">
              Append-Only · Uneditable
            </span>
          </div>

          {auditLogs.length === 0 ? (
            <div className="text-xs text-slate-500 py-4 text-center">No audit events recorded yet.</div>
          ) : (
            <div className="space-y-2">
              {auditLogs.slice(0, 100).map((a) => (
                <div key={a.id} className="neu-inset rounded-2xl p-3 text-[11px] space-y-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                      {a.action.toUpperCase()} · {a.licenseKey}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {new Date(a.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-slate-700 dark:text-slate-200">{a.detail || a.customerName}</div>
                  <div className="flex flex-wrap gap-2 text-[10px] font-mono text-slate-500">
                    {a.actorEmail && <span>Actor: {a.actorEmail}</span>}
                    {a.accountEmail && <span>Account: {a.accountEmail}</span>}
                    {a.deviceHash && <span>Device: {a.deviceHash}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: LIVE CUSTOM BRANDING */}
      {tab === 'branding' && (
        <form onSubmit={(e) => void handleSaveBranding(e)} className="neu-card rounded-3xl p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Palette className="w-4 h-4 text-blue-600" />
            Live App Custom Branding
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">AI Assistant Name</span>
              <input
                type="text"
                value={brandingDraft.assistantName}
                onChange={(e) => setBrandingDraft((b) => ({ ...b, assistantName: e.target.value }))}
                className="neu-inset w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">App Profile Name</span>
              <input
                type="text"
                value={brandingDraft.profileName}
                onChange={(e) => setBrandingDraft((b) => ({ ...b, profileName: e.target.value }))}
                className="neu-inset w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Branding Tagline</span>
              <input
                type="text"
                value={brandingDraft.brandTagline}
                onChange={(e) => setBrandingDraft((b) => ({ ...b, brandTagline: e.target.value }))}
                className="neu-inset w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Welcome Message</span>
              <input
                type="text"
                value={brandingDraft.welcomeMessage}
                onChange={(e) => setBrandingDraft((b) => ({ ...b, welcomeMessage: e.target.value }))}
                className="neu-inset w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Primary Theme Color</span>
              <div className="flex gap-2">
                <input
                  type="color"
                  value={brandingDraft.primaryColor}
                  onChange={(e) => setBrandingDraft((b) => ({ ...b, primaryColor: e.target.value }))}
                  className="w-10 h-9 rounded-lg cursor-pointer"
                />
                <input
                  type="text"
                  value={brandingDraft.primaryColor}
                  onChange={(e) => setBrandingDraft((b) => ({ ...b, primaryColor: e.target.value }))}
                  className="neu-inset flex-1 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Accent Color</span>
              <div className="flex gap-2">
                <input
                  type="color"
                  value={brandingDraft.accentColor}
                  onChange={(e) => setBrandingDraft((b) => ({ ...b, accentColor: e.target.value }))}
                  className="w-10 h-9 rounded-lg cursor-pointer"
                />
                <input
                  type="text"
                  value={brandingDraft.accentColor}
                  onChange={(e) => setBrandingDraft((b) => ({ ...b, accentColor: e.target.value }))}
                  className="neu-inset flex-1 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Footer Branding Text</span>
            <input
              type="text"
              value={brandingDraft.footerText}
              onChange={(e) => setBrandingDraft((b) => ({ ...b, footerText: e.target.value }))}
              className="neu-inset w-full rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="neu-inset rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer">
            <span className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-blue-600" />
              <span>Upload Custom AI Logo / Avatar</span>
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const compressed = await compressImageForFirestore(file, 90000);
                setBrandingDraft((b) => ({ ...b, logoUrl: compressed }));
              }}
            />
          </label>

          {brandingDraft.logoUrl && (
            <div className="flex items-center gap-3">
              <img src={brandingDraft.logoUrl} alt="Logo preview" className="w-12 h-12 rounded-2xl object-cover" />
              <button
                type="button"
                onClick={() => setBrandingDraft((b) => ({ ...b, logoUrl: '' }))}
                className="text-xs font-semibold text-rose-600 cursor-pointer"
              >
                Reset Logo to Default
              </button>
            </div>
          )}

          <button type="submit" className="neu-btn-blue w-full py-2.5 rounded-2xl text-xs font-bold cursor-pointer">
            Save &amp; Apply Live Branding
          </button>
        </form>
      )}
    </div>
  );
}

function UserAdminCard({
  user,
  plans,
  onSubAction,
  onPremAction,
}: {
  user: UserSummaryRecord;
  plans: SubscriptionPlan[];
  onSubAction: (payload: Parameters<typeof adminManageUserSubscriptionApi>[1], label: string) => void;
  onPremAction: (action: 'grant' | 'revoke') => void;
}) {
  const [selectedPlanId, setSelectedPlanId] = useState(user.subscription.planId || plans[0]?.id || 'plan-1m');

  return (
    <div className="neu-card rounded-3xl p-4 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="truncate">{user.customerName}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 truncate">
            {user.customerEmail || user.subjectKey}
            {user.customerPhone ? ` · ${user.customerPhone}` : ''}
          </div>
        </div>
        <div className="flex gap-1 shrink-0">
          <span
            className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${
              user.subscription.status === 'active'
                ? 'bg-emerald-500/15 text-emerald-700'
                : 'bg-slate-500/15 text-slate-700'
            }`}
          >
            Sub: {user.subscription.status}
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${
              user.premiumFeatures.hasAccess
                ? 'bg-amber-500/15 text-amber-700'
                : 'bg-rose-500/15 text-rose-700'
            }`}
          >
            {user.premiumFeatures.hasAccess ? '18-Feat: ON' : '18-Feat: OFF'}
          </span>
        </div>
      </div>

      <div className="neu-inset rounded-2xl p-2.5 text-[11px] grid grid-cols-2 gap-2">
        <div>
          <span className="text-slate-500">Plan:</span>{' '}
          <strong className="text-slate-900 dark:text-white">{user.subscription.planName}</strong>
        </div>
        <div>
          <span className="text-slate-500">Expiry:</span>{' '}
          <strong className="text-slate-900 dark:text-white">
            {user.subscription.status === 'active'
              ? user.subscription.isLifetime
                ? 'Lifetime'
                : user.subscription.expiresAtIso
                ? `${new Date(user.subscription.expiresAtIso).toLocaleDateString()} (${
                    user.subscription.remainingDays ?? 0
                  }d)`
                : 'Active'
              : '—'}
          </strong>
        </div>
      </div>

      {/* Subscription Controls */}
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          value={selectedPlanId}
          onChange={(e) => setSelectedPlanId(e.target.value)}
          aria-label="Select Plan for User"
          className="neu-inset rounded-xl px-2.5 py-1.5 text-[11px] text-slate-900 dark:text-white"
        >
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({formatNprPrice(p.priceNpr)})
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() =>
            onSubAction({ action: 'activate', planId: selectedPlanId }, `Activated ${selectedPlanId}`)
          }
          className="neu-btn-blue px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer"
        >
          Activate Plan
        </button>

        {user.subscription.status !== 'not_purchased' && !user.subscription.isLifetime && (
          <button
            type="button"
            onClick={() =>
              onSubAction({ action: 'extend', extendDays: 30 }, 'Extended subscription +30 days')
            }
            className="neu-pill px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer"
          >
            +30d Extend
          </button>
        )}

        {user.subscription.status === 'active' && (
          <button
            type="button"
            onClick={() => onSubAction({ action: 'revoke' }, 'Subscription revoked')}
            className="neu-pill px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-rose-600 cursor-pointer"
          >
            Revoke Sub
          </button>
        )}
      </div>

      {/* Independent 18 Premium Features Access Controls */}
      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-300/30 dark:border-slate-700/40">
        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
          {user.premiumFeatures.hasAccess ? (
            <Unlock className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <Lock className="w-3.5 h-3.5 text-rose-500" />
          )}
          18 Premium Features Access (Separate)
        </span>
        {user.premiumFeatures.hasAccess ? (
          <button
            type="button"
            onClick={() => onPremAction('revoke')}
            className="neu-pill px-3 py-1 rounded-xl text-[11px] font-bold text-rose-600 cursor-pointer"
          >
            Revoke 18 Features
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onPremAction('grant')}
            className="neu-btn-blue px-3 py-1 rounded-xl text-[11px] font-bold cursor-pointer"
          >
            Grant 18 Features
          </button>
        )}
      </div>
    </div>
  );
}

function LicenseRowCard({
  license,
  copied,
  onCopy,
  onPatch,
}: {
  license: LicenseRecord;
  copied: boolean;
  onCopy: () => void;
  onPatch: (patch: Parameters<typeof adminUpdateKeyApi>[1], label: string) => void;
}) {
  const [expiryDate, setExpiryDate] = useState(
    license.expiresAtIso ? license.expiresAtIso.slice(0, 10) : ''
  );
  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignName, setReassignName] = useState(license.assignedToName || '');
  const [reassignPhone, setReassignPhone] = useState(license.assignedToPhone || '');
  const [reassignEmail, setReassignEmail] = useState(license.ownerEmail || '');
  const [reassignUid, setReassignUid] = useState(license.ownerUid || '');
  const [clearOldDevice, setClearOldDevice] = useState(true);

  const boundDev = license.boundDevices[0];
  const statusColors: Record<LicenseStatus, string> = {
    unused: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
    active: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    revoked: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    expired: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  };

  return (
    <div data-testid={`license-card-${license.key}`} className="neu-card rounded-3xl p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-mono text-xs font-extrabold text-slate-900 dark:text-white">
              {license.key}
            </span>
            <span
              data-testid={`license-status-${license.key}`}
              className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${statusColors[license.status]}`}
            >
              {license.status}
            </span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300">
            {license.planName} · {formatNprPrice(license.priceNpr)} · 1 Device Limit
          </div>
        </div>

        <button
          type="button"
          onClick={onCopy}
          className="neu-pill px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
        >
          <Copy className="w-3 h-3" />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      {/* Linked Account & Permanently Bound Device Details */}
      <div className="neu-inset rounded-2xl p-2.5 text-[11px] grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
            <UserCheck className="w-3 h-3 text-blue-600" />
            Linked Account
          </div>
          <div className="font-bold text-slate-900 dark:text-white truncate">
            {license.assignedToName || 'Unassigned Holder'}
          </div>
          <div className="font-mono text-[10px] text-slate-500 truncate">
            {license.ownerEmail || license.ownerUid || 'Not bound to account yet'}
            {license.assignedToPhone ? ` · ${license.assignedToPhone}` : ''}
          </div>
        </div>

        <div className="space-y-0.5 min-w-0">
          <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
            <Smartphone className="w-3 h-3 text-emerald-600" />
            Bound Device ({Math.min(1, license.boundDevices.length)}/1)
          </div>
          {boundDev ? (
            <>
              <div className="font-bold text-slate-900 dark:text-white truncate">
                {boundDev.deviceLabel}
              </div>
              <div className="font-mono text-[10px] text-slate-500 truncate">
                ID: {boundDev.deviceHash} · {new Date(boundDev.boundAt).toLocaleDateString()}
              </div>
            </>
          ) : (
            <div className="text-[11px] text-slate-500">No device bound yet (awaiting first activation)</div>
          )}
        </div>
      </div>

      {!license.isLifetime && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <input
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            aria-label="Expiry date"
            className="neu-inset rounded-lg px-2 py-1 text-[11px] font-mono text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={() =>
              expiryDate &&
              onPatch({ expiresAtIso: `${expiryDate}T23:59:59.000Z` }, `Expiry -> ${expiryDate}`)
            }
            className="neu-pill px-2.5 py-1 rounded-lg font-bold cursor-pointer"
          >
            Update Expiry
          </button>
        </div>
      )}

      {/* Super Admin Control Actions: Revoke, Reset, Reassign */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() =>
            onPatch(
              { status: license.status === 'revoked' ? 'active' : 'revoked' },
              license.status === 'revoked' ? 'Reactivated' : 'Revoked'
            )
          }
          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
            license.status === 'revoked'
              ? 'neu-btn-blue text-white'
              : 'neu-pill text-rose-600'
          }`}
        >
          {license.status === 'revoked' ? 'Activate Key' : 'Revoke Key'}
        </button>

        <button
          type="button"
          onClick={() =>
            onPatch({ resetDevices: true }, 'Reset device & account binding')
          }
          className="neu-pill px-3 py-1.5 rounded-xl text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          Reset Binding
        </button>

        <button
          type="button"
          onClick={() => setReassignOpen((v) => !v)}
          className="neu-pill px-3 py-1.5 rounded-xl text-[11px] font-bold text-blue-700 dark:text-sky-300 cursor-pointer"
        >
          {reassignOpen ? 'Close Reassign' : 'Reassign Key'}
        </button>
      </div>

      {reassignOpen && (
        <div className="neu-inset rounded-2xl p-3 space-y-2 text-xs">
          <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
            Reassign License Key to Another Account / Holder
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={reassignName}
              onChange={(e) => setReassignName(e.target.value)}
              placeholder="New Holder Name"
              className="neu-card rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={reassignPhone}
              onChange={(e) => setReassignPhone(e.target.value)}
              placeholder="Phone Number"
              className="neu-card rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
            />
            <input
              type="email"
              value={reassignEmail}
              onChange={(e) => setReassignEmail(e.target.value)}
              placeholder="Google Account Email (optional)"
              className="neu-card rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={reassignUid}
              onChange={(e) => setReassignUid(e.target.value)}
              placeholder="Firebase Account UID (optional)"
              className="neu-card rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>
          <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={clearOldDevice}
              onChange={(e) => setClearOldDevice(e.target.checked)}
              className="accent-blue-600"
            />
            Unbind previous device so new user can activate on their 1 device
          </label>
          <button
            type="button"
            onClick={() => {
              onPatch(
                {
                  reassign: {
                    assignedToName: reassignName.trim(),
                    assignedToPhone: reassignPhone.trim(),
                    ownerEmail: reassignEmail.trim(),
                    ownerUid: reassignUid.trim(),
                    resetDeviceBinding: clearOldDevice,
                  },
                },
                `Reassigned to ${reassignName.trim() || reassignEmail.trim() || 'new user'}`
              );
              setReassignOpen(false);
            }}
            className="neu-btn-blue px-4 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer"
          >
            Confirm Reassign
          </button>
        </div>
      )}
    </div>
  );
}
