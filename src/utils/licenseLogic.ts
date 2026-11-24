import type {
  AdminRevenueSummary,
  BrandingConfig,
  DailyTrialStatus,
  EntitlementState,
  LicenseRecord,
  PaymentSettingsConfig,
  PaymentVerificationRequest,
  PremiumFeaturesConfig,
  PurchaseType,
  SubscriptionPlan,
  UserSubscriptionRecord,
} from '../types/license';

export const DAILY_FREE_TRIAL_SECONDS = 600; // 10 minutes shared daily Voice + Basic Text
export const BOOTSTRAP_ADMIN_EMAIL = 'brt.pun.mgr@gmail.com';
export const SUPER_ADMIN_EMAIL = BOOTSTRAP_ADMIN_EMAIL;
export const ADMIN_DELEGATION_ENABLED = false as const;
export const SUPPORT_WHATSAPP_NUMBER = '9779704227689';
export const LIFETIME_DAILY_FAIR_USE_REQUESTS = 1500;
export const SUBSCRIPTION_CATALOG_VERSION = 2;
export const ONE_KEY_ONE_DEVICE_LIMIT = 1 as const;
export const OFFICIAL_PAYMENT_QR_URL = '/assets/aistudio/20261104_003252_c78fd2ab.jpg';

export function isSingleSuperAdmin(
  user: { email?: string | null; emailVerified?: boolean | null } | null | undefined
): boolean {
  if (!user || user.emailVerified !== true || typeof user.email !== 'string') {
    return false;
  }
  return user.email.trim().toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
}

export function isAdminDelegationAllowed(): boolean {
  return ADMIN_DELEGATION_ENABLED;
}

export function canShowSuperAdminPanel(params: {
  user: { email?: string | null; emailVerified?: boolean | null } | null | undefined;
  entitlement?: { isAdmin?: boolean; role?: string } | null;
}): boolean {
  if (!isSingleSuperAdmin(params.user)) return false;
  return Boolean(params.entitlement?.isAdmin && params.entitlement?.role === 'super_admin');
}

export const PREMIUM_FEATURES_PACKAGE_ID = 'premium-18-features' as const;

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'plan-1m',
    name: '1 Month',
    priceNpr: 111,
    durationDays: 30,
    isLifetime: false,
    isActive: true,
    description: 'Full Access AI Subscription for 30 days (includes all 18+ Creation Studios, Markets, Docs & Terminal).',
    updatedAt: '2026-11-17T00:00:00.000Z',
  },
  {
    id: 'plan-3m',
    name: '3 Months',
    priceNpr: 333,
    durationDays: 90,
    isLifetime: false,
    isActive: true,
    description: 'Full Access AI Subscription for 90 days (includes all 18+ Creation Studios, Markets, Docs & Terminal).',
    updatedAt: '2026-11-17T00:00:00.000Z',
  },
  {
    id: 'plan-6m',
    name: '6 Months',
    priceNpr: 666,
    durationDays: 180,
    isLifetime: false,
    isActive: true,
    description: 'Full Access AI Subscription for 180 days (includes all 18+ Creation Studios, Markets, Docs & Terminal).',
    updatedAt: '2026-11-17T00:00:00.000Z',
  },
  {
    id: 'plan-9m',
    name: '9 Months',
    priceNpr: 999,
    durationDays: 270,
    isLifetime: false,
    isActive: true,
    description: 'Full Access AI Subscription for 270 days (includes all 18+ Creation Studios, Markets, Docs & Terminal).',
    updatedAt: '2026-11-17T00:00:00.000Z',
  },
  {
    id: 'plan-1y',
    name: '1 Year',
    priceNpr: 1111,
    durationDays: 365,
    isLifetime: false,
    isActive: true,
    description: 'Full Access AI Subscription for 365 days (includes all 18+ Creation Studios, Markets, Docs & Terminal).',
    updatedAt: '2026-11-17T00:00:00.000Z',
  },
  {
    id: 'plan-life',
    name: 'Lifetime',
    priceNpr: 9631,
    durationDays: 0,
    isLifetime: true,
    isActive: true,
    description: 'Lifetime Full Access AI Subscription (never expires · includes all 18+ Creation Studios).',
    updatedAt: '2026-11-17T00:00:00.000Z',
  },
];

export const OFFICIAL_PLAN_IDS = new Set(DEFAULT_SUBSCRIPTION_PLANS.map((p) => p.id));

// Never invent or hardcode a default price for the 18 Premium Features Package.
// Admin must configure a valid price (> 0) and enable it in the Admin Panel.
export const DEFAULT_PREMIUM_PACKAGE: PremiumFeaturesConfig = {
  id: PREMIUM_FEATURES_PACKAGE_ID,
  name: '18 Premium Features Package',
  priceNpr: null,
  isEnabled: false,
  description:
    'Separate standalone purchase unlocking all 18 Creation Studio Premium Features. Excluded from all subscription plans.',
  updatedAt: '2026-11-17T00:00:00.000Z',
};

export function formatNprPrice(amountNpr: number): string {
  const numeric = Number.isFinite(Number(amountNpr)) ? Math.max(0, Math.round(Number(amountNpr))) : 0;
  return `NPR ${numeric.toLocaleString('en-US')}`;
}

export function getPlanDurationLabel(
  plan: Pick<SubscriptionPlan, 'name' | 'durationDays' | 'isLifetime'>
): string {
  if (plan.isLifetime || plan.durationDays <= 0) return 'Lifetime';
  if (plan.durationDays === 30) return '1 Month';
  if (plan.durationDays === 90) return '3 Months';
  if (plan.durationDays === 180) return '6 Months';
  if (plan.durationDays === 270) return '9 Months';
  if (plan.durationDays === 365) return '1 Year';
  return plan.name || `${plan.durationDays} Days`;
}

/**
 * Migrates any legacy 15-plan catalog to the clean 6-plan catalog (v2).
 * Once on v2, Admin-edited plan prices and enable/disable toggles are preserved.
 */
export function migrateCatalogToV2(
  existingPlans: SubscriptionPlan[] | undefined,
  existingVersion?: number
): SubscriptionPlan[] {
  if (existingVersion === SUBSCRIPTION_CATALOG_VERSION && Array.isArray(existingPlans)) {
    const byId = new Map<string, SubscriptionPlan>();
    for (const p of existingPlans) {
      if (p && typeof p.id === 'string' && OFFICIAL_PLAN_IDS.has(p.id)) {
        byId.set(p.id, p);
      }
    }
    return DEFAULT_SUBSCRIPTION_PLANS.map((def) => {
      const saved = byId.get(def.id);
      if (!saved) return { ...def };
      const numericPrice = Number(saved.priceNpr);
      return {
        ...def,
        name: def.name,
        durationDays: def.durationDays,
        isLifetime: def.isLifetime,
        priceNpr:
          Number.isFinite(numericPrice) && numericPrice >= 0 ? Math.round(numericPrice) : def.priceNpr,
        isActive: typeof saved.isActive === 'boolean' ? saved.isActive : def.isActive,
        description: saved.description || def.description,
        updatedAt: saved.updatedAt || def.updatedAt,
      };
    });
  }

  return DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({ ...p }));
}

export function validatePlanPriceUpdate(rawPrice: unknown): { ok: true; priceNpr: number } | { ok: false; error: string } {
  const numeric = Number(rawPrice);
  if (!Number.isFinite(numeric) || numeric <= 0 || numeric > 1_000_000) {
    return { ok: false, error: 'Plan price must be between NPR 1 and NPR 1,000,000.' };
  }
  return { ok: true, priceNpr: Math.round(numeric) };
}

export function validatePremiumPackageConfig(params: {
  priceNpr: number | null;
  isEnabled: boolean;
}): { ok: true; priceNpr: number | null; isEnabled: boolean } | { ok: false; error: string } {
  if (params.priceNpr !== null) {
    const numeric = Number(params.priceNpr);
    if (!Number.isFinite(numeric) || numeric <= 0 || numeric > 1_000_000) {
      return {
        ok: false,
        error: '18 Premium Features price must be a positive number (NPR 1 to 1,000,000) or unset.',
      };
    }
    return { ok: true, priceNpr: Math.round(numeric), isEnabled: Boolean(params.isEnabled) };
  }
  if (params.isEnabled) {
    return {
      ok: false,
      error: 'Set a valid NPR price before enabling the 18 Premium Features Package for purchase.',
    };
  }
  return { ok: true, priceNpr: null, isEnabled: false };
}

export function isPremiumPackagePurchasable(config: PremiumFeaturesConfig): boolean {
  return (
    config.isEnabled === true &&
    typeof config.priceNpr === 'number' &&
    Number.isFinite(config.priceNpr) &&
    config.priceNpr > 0
  );
}

export function verifyPaymentOrderPrice(
  plan: Pick<SubscriptionPlan, 'id' | 'name' | 'priceNpr'>,
  submittedAmountNpr?: unknown
): { ok: true; authoritativeAmountNpr: number } | { ok: false; error: string } {
  const authoritativeAmountNpr = Number(plan.priceNpr);
  if (!Number.isFinite(authoritativeAmountNpr) || authoritativeAmountNpr <= 0) {
    return { ok: false, error: 'Selected plan does not have a valid configured price.' };
  }
  if (submittedAmountNpr !== undefined && submittedAmountNpr !== null && submittedAmountNpr !== '') {
    const parsedSubmitted = Number(submittedAmountNpr);
    if (!Number.isFinite(parsedSubmitted) || Math.round(parsedSubmitted) !== Math.round(authoritativeAmountNpr)) {
      return {
        ok: false,
        error: `Price verification mismatch for ${plan.name}. Official price is ${formatNprPrice(authoritativeAmountNpr)}.`,
      };
    }
  }
  return { ok: true, authoritativeAmountNpr: Math.round(authoritativeAmountNpr) };
}

export function verifyPremiumPackageOrderPrice(
  config: PremiumFeaturesConfig,
  submittedAmountNpr?: unknown
): { ok: true; authoritativeAmountNpr: number } | { ok: false; error: string } {
  if (config.priceNpr === null || !Number.isFinite(config.priceNpr) || config.priceNpr <= 0) {
    return {
      ok: false,
      error: '18 Premium Features Package price has not been configured by Admin yet.',
    };
  }
  if (!config.isEnabled) {
    return {
      ok: false,
      error: '18 Premium Features Package is currently disabled by Admin.',
    };
  }
  const authoritativeAmountNpr = Math.round(config.priceNpr);
  if (submittedAmountNpr !== undefined && submittedAmountNpr !== null && submittedAmountNpr !== '') {
    const parsedSubmitted = Number(submittedAmountNpr);
    if (!Number.isFinite(parsedSubmitted) || Math.round(parsedSubmitted) !== authoritativeAmountNpr) {
      return {
        ok: false,
        error: `Price mismatch for 18 Premium Features Package. Official price is ${formatNprPrice(authoritativeAmountNpr)}.`,
      };
    }
  }
  return { ok: true, authoritativeAmountNpr };
}

export function computeRemainingDays(
  expiresAtIso: string,
  isLifetime: boolean,
  nowMs = Date.now()
): number | null {
  if (isLifetime) return null;
  if (!expiresAtIso) return 0;
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expMs)) return 0;
  if (expMs <= nowMs) return 0;
  return Math.max(1, Math.ceil((expMs - nowMs) / (24 * 60 * 60 * 1000)));
}

export function isSubscriptionExpired(
  sub: Pick<UserSubscriptionRecord, 'status' | 'isLifetime' | 'expiresAtIso'>,
  nowMs = Date.now()
): boolean {
  if (sub.status === 'revoked' || sub.status === 'expired' || sub.status === 'not_purchased' || sub.status === 'pending') {
    return true;
  }
  if (sub.isLifetime) return false;
  if (!sub.expiresAtIso) return false;
  const expMs = Date.parse(sub.expiresAtIso);
  return Number.isFinite(expMs) && nowMs > expMs;
}

/**
 * Computes single canonical subscription transition on renewal or upgrade
 * so a user can NEVER accumulate duplicate active subscriptions.
 */
export function computeSubscriptionTransition(params: {
  existing: Pick<UserSubscriptionRecord, 'status' | 'isLifetime' | 'expiresAtIso' | 'activatedAtIso'> | null;
  nextPlan: Pick<SubscriptionPlan, 'id' | 'name' | 'priceNpr' | 'durationDays' | 'isLifetime'>;
  nowMs?: number;
}): {
  activatedAtIso: string;
  expiresAtIso: string;
  isLifetime: boolean;
} {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (params.nextPlan.isLifetime || params.nextPlan.durationDays <= 0) {
    return {
      activatedAtIso: params.existing?.status === 'active' && params.existing.activatedAtIso ? params.existing.activatedAtIso : nowIso,
      expiresAtIso: '',
      isLifetime: true,
    };
  }

  const existingActiveMs =
    params.existing &&
    params.existing.status === 'active' &&
    !params.existing.isLifetime &&
    params.existing.expiresAtIso
      ? Date.parse(params.existing.expiresAtIso)
      : NaN;

  const baseMs = Number.isFinite(existingActiveMs) && existingActiveMs > nowMs ? existingActiveMs : nowMs;
  const nextExpMs = baseMs + params.nextPlan.durationDays * 24 * 60 * 60 * 1000;

  return {
    activatedAtIso:
      params.existing?.status === 'active' && params.existing.activatedAtIso ? params.existing.activatedAtIso : nowIso,
    expiresAtIso: new Date(nextExpMs).toISOString(),
    isLifetime: false,
  };
}

export function hasDuplicateTransaction(
  payments: Pick<PaymentVerificationRequest, 'transactionId' | 'status'>[],
  transactionId: string
): boolean {
  const normalized = transactionId.trim().toUpperCase();
  if (!normalized) return false;
  return payments.some(
    (p) => p.status !== 'rejected' && p.transactionId.trim().toUpperCase() === normalized
  );
}

export function hasPendingPaymentForSubject(
  payments: Pick<PaymentVerificationRequest, 'uid' | 'deviceHash' | 'purchaseType' | 'status'>[],
  params: { uid?: string; deviceHash: string; purchaseType: PurchaseType }
): PaymentVerificationRequest | undefined {
  return (payments as PaymentVerificationRequest[]).find(
    (p) =>
      p.status === 'pending' &&
      (p.purchaseType || 'subscription') === params.purchaseType &&
      (p.deviceHash === params.deviceHash || (params.uid && !params.uid.startsWith('anon_') && p.uid === params.uid))
  );
}

export function computeAdminRevenue(
  payments: Pick<PaymentVerificationRequest, 'purchaseType' | 'amountNpr' | 'status'>[]
): AdminRevenueSummary {
  let subscriptionRevenueNpr = 0;
  let premiumFeaturesRevenueNpr = 0;
  let approvedSubscriptionCount = 0;
  let approvedPremiumCount = 0;

  for (const pay of payments) {
    if (pay.status !== 'approved') continue;
    const amt = Number.isFinite(Number(pay.amountNpr)) ? Math.max(0, Math.round(Number(pay.amountNpr))) : 0;
    if (pay.purchaseType === 'premium_features') {
      premiumFeaturesRevenueNpr += amt;
      approvedPremiumCount += 1;
    } else {
      subscriptionRevenueNpr += amt;
      approvedSubscriptionCount += 1;
    }
  }

  return {
    subscriptionRevenueNpr,
    premiumFeaturesRevenueNpr,
    totalRevenueNpr: subscriptionRevenueNpr + premiumFeaturesRevenueNpr,
    approvedSubscriptionCount,
    approvedPremiumCount,
  };
}

export const DEFAULT_APP_LOGO_URL =
  '/assets/aistudio/file_00000000f4448211968ddbb824714066_13770536.png';

export const DEFAULT_BRANDING: BrandingConfig = {
  assistantName: 'ROSHNI',
  brandTagline: 'by BHARAT PUN MAGAR',
  profileName: 'BHAPUMA',
  welcomeMessage: 'Good morning,',
  logoUrl: DEFAULT_APP_LOGO_URL,
  primaryColor: '#2f80ed',
  accentColor: '#62b0ff',
  footerText: 'v5.2.56 · BHARAT PUN MAGAR · BHAPUMA',
  updatedAt: '2026-11-15T00:00:00.000Z',
};

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettingsConfig = {
  qrImageUrl: OFFICIAL_PAYMENT_QR_URL,
  paymentTitle: 'Official BHAPUMA Payment QR',
  paymentRecipient: 'BHARAT PUN MAGAR (BHAPUMA)',
  paymentInstructions:
    'Scan this official QR code with eSewa, Khalti, Fonepay, or any banking app. Submit your Transaction ID below and send payment proof on WhatsApp (+977 9704227689).',
  whatsappNumber: SUPPORT_WHATSAPP_NUMBER,
  updatedAt: '2026-11-18T00:00:00.000Z',
  updatedByEmail: SUPER_ADMIN_EMAIL,
};

export function validatePaymentSettingsUpdate(
  input: Partial<PaymentSettingsConfig>,
  existing: PaymentSettingsConfig
): { ok: true; settings: PaymentSettingsConfig } | { ok: false; error: string } {
  const rawQr = typeof input.qrImageUrl === 'string' ? input.qrImageUrl.trim() : existing.qrImageUrl;
  if (!rawQr) {
    return { ok: false, error: 'Payment QR image cannot be empty.' };
  }
  const isSafeQr =
    rawQr.startsWith('/assets/') ||
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(rawQr) ||
    /^https:\/\/[^\s<>"]+$/.test(rawQr);
  if (!isSafeQr || rawQr.length > 500000) {
    return {
      ok: false,
      error: 'Invalid Payment QR format or image too large (max 500KB).',
    };
  }

  const paymentTitle =
    typeof input.paymentTitle === 'string'
      ? input.paymentTitle.trim().slice(0, 80)
      : existing.paymentTitle;
  const paymentRecipient =
    typeof input.paymentRecipient === 'string'
      ? input.paymentRecipient.trim().slice(0, 100)
      : existing.paymentRecipient;
  const paymentInstructions =
    typeof input.paymentInstructions === 'string'
      ? input.paymentInstructions.trim().slice(0, 320)
      : existing.paymentInstructions;
  const whatsappNumber =
    typeof input.whatsappNumber === 'string'
      ? input.whatsappNumber.replace(/[^0-9]/g, '').slice(0, 20)
      : existing.whatsappNumber;

  if (!paymentTitle || !paymentRecipient || !whatsappNumber) {
    return {
      ok: false,
      error: 'Payment Title, Recipient, and WhatsApp Number are required.',
    };
  }

  return {
    ok: true,
    settings: {
      qrImageUrl: rawQr,
      paymentTitle,
      paymentRecipient,
      paymentInstructions: paymentInstructions || DEFAULT_PAYMENT_SETTINGS.paymentInstructions,
      whatsappNumber,
      updatedAt: new Date().toISOString(),
      updatedByEmail: SUPER_ADMIN_EMAIL,
    },
  };
}

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function getKathmanduDateKey(nowMs = Date.now()): string {
  // Asia/Kathmandu is fixed UTC+05:45 (345 minutes)
  const shifted = new Date(nowMs + 345 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatSecondsClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeTrialStatus(
  usage: { voiceSeconds: number; textSeconds: number; dateKey?: string },
  limitSeconds = DAILY_FREE_TRIAL_SECONDS,
  nowMs = Date.now()
): DailyTrialStatus {
  const today = getKathmanduDateKey(nowMs);
  const isSameDay = !usage.dateKey || usage.dateKey === today;
  const voiceSeconds = isSameDay ? Math.max(0, Math.floor(usage.voiceSeconds || 0)) : 0;
  const textSeconds = isSameDay ? Math.max(0, Math.floor(usage.textSeconds || 0)) : 0;
  const totalUsedSeconds = Math.min(limitSeconds, voiceSeconds + textSeconds);
  const remainingSeconds = Math.max(0, limitSeconds - totalUsedSeconds);
  return {
    dateKey: today,
    limitSeconds,
    voiceSeconds,
    textSeconds,
    totalUsedSeconds,
    remainingSeconds,
    isExhausted: remainingSeconds <= 0,
    formattedRemaining: formatSecondsClock(remainingSeconds),
  };
}

export function normalizeLicenseKey(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
}

export function generateLicenseKey(prefix = 'ROSHNI'): string {
  const cleanPrefix =
    prefix
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8) || 'ROSHNI';
  const group = () => {
    let out = '';
    for (let i = 0; i < 4; i++) {
      out += KEY_ALPHABET[Math.floor(Math.random() * KEY_ALPHABET.length)];
    }
    return out;
  };
  return `${cleanPrefix}-${group()}-${group()}-${group()}`;
}

export function computeExpiryIso(
  activatedAtMs: number,
  durationDays: number,
  isLifetime: boolean
): string {
  if (isLifetime || durationDays <= 0) return '';
  return new Date(activatedAtMs + durationDays * 24 * 60 * 60 * 1000).toISOString();
}

export interface LicenseEvaluationResult {
  valid: boolean;
  reason:
    | 'ok'
    | 'revoked'
    | 'expired'
    | 'device_limit_reached'
    | 'account_mismatch'
    | 'not_activated';
  message: string;
}

export function evaluateLicenseForDevice(
  license: Pick<
    LicenseRecord,
    'status' | 'isLifetime' | 'expiresAtIso' | 'maxDevices' | 'boundDevices'
  > & { ownerUid?: string },
  deviceHash: string,
  nowMs = Date.now(),
  accountUid = ''
): LicenseEvaluationResult {
  if (license.status === 'revoked') {
    return {
      valid: false,
      reason: 'revoked',
      message: 'This license key has been revoked by Super Admin.',
    };
  }

  if (license.status === 'expired') {
    return {
      valid: false,
      reason: 'expired',
      message: 'This subscription has expired. Please renew or activate a new key.',
    };
  }

  if (!license.isLifetime && license.expiresAtIso) {
    const expMs = Date.parse(license.expiresAtIso);
    if (Number.isFinite(expMs) && nowMs > expMs) {
      return {
        valid: false,
        reason: 'expired',
        message: 'This subscription has expired. Please renew or activate a new key.',
      };
    }
  }

  const normalizedOwnerUid = (license.ownerUid || '').trim();
  const normalizedCallerUid = accountUid.trim();
  if (normalizedOwnerUid && normalizedCallerUid && normalizedOwnerUid !== normalizedCallerUid) {
    return {
      valid: false,
      reason: 'account_mismatch',
      message:
        'One Key = One Account: This license key is permanently bound to another Google account and cannot be shared or transferred. Only Super Admin can reassign it.',
    };
  }

  const alreadyBound = license.boundDevices.some((d) => d.deviceHash === deviceHash);
  // Strict policy: One Key = One Device permanently (never allow > 1 bound device)
  if (!alreadyBound && license.boundDevices.length >= ONE_KEY_ONE_DEVICE_LIMIT) {
    return {
      valid: false,
      reason: 'device_limit_reached',
      message:
        'One Key = One Device: This license key is already permanently bound to another device and cannot be shared or transferred. Only Super Admin can reset device binding.',
    };
  }

  if (!alreadyBound && normalizedOwnerUid && !normalizedCallerUid) {
    return {
      valid: false,
      reason: 'account_mismatch',
      message:
        'One Key = One Account: This key is bound to a verified account. Sign in with the original account to use it, or contact Super Admin.',
    };
  }

  return {
    valid: true,
    reason: 'ok',
    message: 'Subscription active',
  };
}

export function sanitizeHexColor(input: string, fallback: string): string {
  const cleaned = input.trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(cleaned) ? cleaned : fallback;
}

export function sanitizeDeviceHash(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned.length >= 8 ? cleaned : '';
}

export function buildWhatsAppPaymentUrl(params: {
  customerName: string;
  phoneNumber: string;
  planName: string;
  amountNpr: number;
  paymentMethod: string;
  transactionId: string;
  purchaseType?: PurchaseType;
  requestId?: string;
}): string {
  const typeLabel =
    params.purchaseType === 'premium_features'
      ? '18 Premium Features Package'
      : 'Subscription Plan';
  const lines = [
    `Hello Admin, I submitted a BHAPUMA ${typeLabel} payment verification request:`,
    `Name: ${params.customerName}`,
    `Phone: ${params.phoneNumber}`,
    `Item: ${params.planName} (${formatNprPrice(params.amountNpr)})`,
    `Method: ${params.paymentMethod}`,
    `Transaction ID: ${params.transactionId}`,
  ];
  if (params.requestId) {
    lines.push(`Request ID: ${params.requestId}`);
  }
  lines.push('Please verify my payment proof sent here on WhatsApp.');
  return `https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export const SUBSCRIPTION_ONLY_VIEWS = [
  'markets',
  'documents',
  'terminal',
  'browser',
  'roshni-home',
] as const;

export function isSubscriptionOnlyView(viewId: string): boolean {
  return (SUBSCRIPTION_ONLY_VIEWS as readonly string[]).includes(viewId);
}

export function hasLicenseKeyFullUnlock(params: {
  license: Pick<LicenseRecord, 'status' | 'grantsAllFeatures'> | null | undefined;
  subscription: Pick<UserSubscriptionRecord, 'status' | 'source' | 'isLifetime' | 'expiresAtIso'> | null | undefined;
  nowMs?: number;
}): boolean {
  if (params.license && params.license.status === 'active' && params.license.grantsAllFeatures === true) {
    return true;
  }
  if (
    params.subscription &&
    params.subscription.status === 'active' &&
    !isSubscriptionExpired(params.subscription, params.nowMs) &&
    params.subscription.source === 'license_key'
  ) {
    return true;
  }
  return false;
}

export function hasAllFeaturesAccess(params: {
  license: Pick<LicenseRecord, 'status' | 'isLifetime' | 'expiresAtIso'> | null | undefined;
  subscription: Pick<UserSubscriptionRecord, 'status' | 'isLifetime' | 'expiresAtIso'> | null | undefined;
  legacyPremiumAccess?: boolean;
  nowMs?: number;
}): boolean {
  const now = params.nowMs ?? Date.now();
  const activeLic = Boolean(
    params.license &&
      params.license.status === 'active' &&
      (params.license.isLifetime ||
        !params.license.expiresAtIso ||
        now <= Date.parse(params.license.expiresAtIso))
  );
  const activeSub = Boolean(
    params.subscription &&
      params.subscription.status === 'active' &&
      !isSubscriptionExpired(params.subscription, now)
  );
  return activeLic || activeSub || Boolean(params.legacyPremiumAccess);
}

export function buildOfflineFallbackEntitlement(params?: {
  trialUsedSeconds?: number;
  dateKey?: string;
  deviceHash?: string;
  user?: { email?: string | null; emailVerified?: boolean | null } | null;
}): EntitlementState {
  const dateKey = params?.dateKey || getKathmanduDateKey();
  const used = Math.max(
    0,
    Math.min(DAILY_FREE_TRIAL_SECONDS, Math.floor(params?.trialUsedSeconds ?? 0))
  );
  const remaining = Math.max(0, DAILY_FREE_TRIAL_SECONDS - used);
  const isExhausted = remaining <= 0;
  const verifiedAdmin = isSingleSuperAdmin(params?.user);
  return {
    canUseAi: !isExhausted,
    accessReason: isExhausted ? 'trial_exhausted' : 'free_trial',
    hasActiveSubscription: false,
    deviceHash: params?.deviceHash || 'offline-device',
    trial: {
      dateKey,
      limitSeconds: DAILY_FREE_TRIAL_SECONDS,
      voiceSeconds: used,
      textSeconds: 0,
      totalUsedSeconds: used,
      remainingSeconds: remaining,
      isExhausted,
      formattedRemaining: formatSecondsClock(remaining),
    },
    subscriptionStatus: {
      status: 'not_purchased',
      planId: '',
      planName: 'Free Voice & Chat (10 min/day)',
      priceNpr: 0,
      activatedAtIso: '',
      expiresAtIso: '',
      isLifetime: false,
      remainingDays: null,
    },
    premiumFeaturesStatus: {
      hasAccess: false,
      purchaseStatus: 'not_purchased',
      pricePaidNpr: null,
      unlockedAtIso: '',
    },
    hasPremiumFeaturesAccess: false,
    activeLicense: null,
    plans: DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({ ...p })),
    premiumPackage: { ...DEFAULT_PREMIUM_PACKAGE },
    branding: { ...DEFAULT_BRANDING },
    paymentSettings: { ...DEFAULT_PAYMENT_SETTINGS },
    isAdmin: verifiedAdmin,
    role: verifiedAdmin ? 'super_admin' : 'user',
  };
}

