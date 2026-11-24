import type { User } from 'firebase/auth';
import type {
  AdminOverviewData,
  BrandingConfig,
  EntitlementState,
  LicenseRecord,
  PaymentSettingsConfig,
  PaymentVerificationRequest,
  PremiumFeaturesConfig,
  PurchaseType,
  SubscriptionPlan,
  UserSummaryRecord,
} from '../types/license';
import { getDeviceDisplayLabel, getPersistentDeviceId } from './deviceIdentity';
import { getFreshIdToken } from './firebaseClient';
import { resolveApiUrl } from './serverConnection';

export async function buildAuthHeaders(
  extra?: Record<string, string>,
  explicitUser?: User | null,
  forceTokenRefresh = false
): Promise<Record<string, string>> {
  const [deviceHash, idToken] = await Promise.all([
    getPersistentDeviceId(),
    getFreshIdToken(forceTokenRefresh, explicitUser).catch(() => null),
  ]);
  const headers: Record<string, string> = {
    'X-Roshni-Device': deviceHash,
    'X-Roshni-Device-Label': getDeviceDisplayLabel(),
    ...(extra || {}),
  };
  if (idToken) {
    headers['Authorization'] = `Bearer ${idToken}`;
  }
  return headers;
}

export async function fetchEntitlement(
  explicitUser?: User | null,
  forceTokenRefresh = false
): Promise<EntitlementState> {
  const headers = await buildAuthHeaders(undefined, explicitUser, forceTokenRefresh);
  const res = await fetch(resolveApiUrl('/api/entitlement'), {
    method: 'GET',
    headers,
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Could not verify entitlement status.');
  }
  const data = (await res.json().catch(() => null)) as EntitlementState | null;
  if (!data || typeof data.canUseAi !== 'boolean' || !data.trial) {
    throw new Error('Invalid entitlement response.');
  }
  return data;
}

export async function recordTrialHeartbeat(
  mode: 'voice' | 'text',
  deltaSeconds: number
): Promise<EntitlementState | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(resolveApiUrl('/api/license/usage/heartbeat'), {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify({ mode, deltaSeconds }),
  });
  if (!res.ok && res.status !== 402) {
    return null;
  }
  const data = await res.json().catch(() => null);
  if (!data || typeof data.canUseAi !== 'boolean' || !data.trial) {
    return null;
  }
  return data;
}

export async function activateLicenseKeyApi(params: {
  key: string;
  customerName?: string;
  customerPhone?: string;
}): Promise<{ ok: boolean; error?: string; entitlement?: EntitlementState; message?: string }> {
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const deviceLabel = getDeviceDisplayLabel();
  const res = await fetch(resolveApiUrl('/api/license/activate'), {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify({
      ...params,
      deviceLabel,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    return { ok: false, error: data?.error || 'License activation failed.' };
  }
  return { ok: true, entitlement: data.entitlement, message: data.message };
}

export async function submitPaymentRequestApi(payload: {
  purchaseType: PurchaseType;
  customerName: string;
  phoneNumber: string;
  planId: string;
  expectedAmountNpr?: number;
  paymentMethod: string;
  transactionId: string;
  screenshotDataUrl: string;
}): Promise<{
  ok: boolean;
  error?: string;
  request?: PaymentVerificationRequest;
  whatsappUrl?: string;
  entitlement?: EntitlementState;
}> {
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(resolveApiUrl('/api/payments/request'), {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    return { ok: false, error: data?.error || 'Payment request submission failed.' };
  }
  return {
    ok: true,
    request: data.request,
    whatsappUrl: data.whatsappUrl,
    entitlement: data.entitlement,
  };
}

export async function fetchMyPaymentsApi(): Promise<PaymentVerificationRequest[]> {
  const headers = await buildAuthHeaders();
  const res = await fetch(resolveApiUrl('/api/payments/my'), {
    method: 'GET',
    headers,
    credentials: 'include',
  });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data.payments) ? data.payments : [];
}

// --- Authorized Admin APIs (Protected by Firebase Auth ID Token on server) ---

export async function fetchAdminOverviewApi(): Promise<AdminOverviewData> {
  const headers = await buildAuthHeaders(undefined, undefined, false);
  const res = await fetch(resolveApiUrl('/api/admin/overview'), {
    method: 'GET',
    headers,
    credentials: 'include',
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !Array.isArray(data.allPlans)) {
    throw new Error(data?.error || 'Admin server unavailable.');
  }
  return data;
}

export async function adminGenerateKeysApi(payload: {
  planId: string;
  maxDevices: number;
  quantity: number;
  assignedToName?: string;
  assignedToPhone?: string;
}): Promise<{ keys: LicenseRecord[] }> {
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(resolveApiUrl('/api/admin/keys/generate'), {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Failed to generate keys.');
  return data;
}

export async function adminUpdateKeyApi(
  key: string,
  patch: {
    status?: 'active' | 'revoked' | 'unused' | 'expired';
    expiresAtIso?: string;
    isLifetime?: boolean;
    maxDevices?: number;
    resetDevices?: boolean;
    assignedToName?: string;
    assignedToPhone?: string;
    reassign?: {
      assignedToName?: string;
      assignedToPhone?: string;
      ownerUid?: string;
      ownerEmail?: string;
      resetDeviceBinding?: boolean;
    };
  }
): Promise<{ license: LicenseRecord }> {
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(resolveApiUrl(`/api/admin/keys/${encodeURIComponent(key)}`), {
    method: 'PATCH',
    headers,
    credentials: 'include',
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Failed to update license.');
  return data;
}

export async function adminDecidePaymentApi(
  paymentId: string,
  decision: {
    action: 'approve' | 'reject';
    licenseKey?: string;
    maxDevices?: number;
    adminNote?: string;
  }
): Promise<{ payment: PaymentVerificationRequest; license?: LicenseRecord }> {
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(resolveApiUrl(`/api/admin/payments/${encodeURIComponent(paymentId)}/decision`), {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify(decision),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Failed to update payment.');
  return data;
}

export async function adminSavePlanApi(plan: {
  id: string;
  priceNpr: number;
  isActive: boolean;
  description?: string;
}): Promise<{
  plan: SubscriptionPlan;
  plans: SubscriptionPlan[];
}> {
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(resolveApiUrl('/api/admin/plans'), {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify(plan),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Failed to update subscription plan.');
  return data;
}

export async function adminSavePremiumPackageApi(payload: {
  priceNpr: number | null;
  isEnabled: boolean;
  description?: string;
}): Promise<{ premiumPackage: PremiumFeaturesConfig }> {
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(resolveApiUrl('/api/admin/premium-package'), {
    method: 'PUT',
    headers,
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Failed to update 18 Premium Features package.');
  return data;
}

export async function adminManageUserSubscriptionApi(
  subjectKey: string,
  payload: {
    action: 'activate' | 'extend' | 'revoke';
    planId?: string;
    extendDays?: number;
  }
): Promise<{ ok: boolean; users: UserSummaryRecord[] }> {
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(resolveApiUrl(`/api/admin/users/${encodeURIComponent(subjectKey)}/subscription`), {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Failed to update user subscription.');
  return data;
}

export async function adminManageUserPremiumApi(
  subjectKey: string,
  payload: { action: 'grant' | 'revoke' }
): Promise<{ ok: boolean; users: UserSummaryRecord[] }> {
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(resolveApiUrl(`/api/admin/users/${encodeURIComponent(subjectKey)}/premium-features`), {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Failed to update 18 Premium Features access.');
  return data;
}

export async function adminSaveBrandingApi(branding: Partial<BrandingConfig>): Promise<{
  branding: BrandingConfig;
}> {
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(resolveApiUrl('/api/admin/branding'), {
    method: 'PUT',
    headers,
    credentials: 'include',
    body: JSON.stringify(branding),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Failed to update branding.');
  return data;
}

export async function adminSavePaymentSettingsApi(
  payload: Partial<PaymentSettingsConfig> & { resetToDefault?: boolean }
): Promise<{ paymentSettings: PaymentSettingsConfig }> {
  const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(resolveApiUrl('/api/admin/payment-settings'), {
    method: 'PUT',
    headers,
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Failed to update payment QR settings.');
  return data;
}
