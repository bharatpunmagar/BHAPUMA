export type LicenseStatus = 'unused' | 'active' | 'revoked' | 'expired';

export type PaymentStatus = 'pending' | 'approved' | 'rejected';

export type PurchaseType = 'subscription' | 'premium_features';

export type SubscriptionAccessStatus =
  | 'active'
  | 'pending'
  | 'expired'
  | 'revoked'
  | 'not_purchased';

export type PremiumPurchaseStatus =
  | 'not_purchased'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'revoked'
  | 'granted_by_admin';

export interface SubscriptionPlan {
  id: string;
  name: string;
  priceNpr: number;
  durationDays: number;
  isLifetime: boolean;
  isActive: boolean;
  description?: string;
  updatedAt: string;
}

export interface PremiumFeaturesConfig {
  id: 'premium-18-features';
  name: string;
  priceNpr: number | null;
  isEnabled: boolean;
  description: string;
  updatedAt: string;
}

export interface UserSubscriptionRecord {
  subjectKey: string;
  uid: string;
  deviceHash: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  planId: string;
  planName: string;
  priceNpr: number;
  durationDays: number;
  isLifetime: boolean;
  status: SubscriptionAccessStatus;
  activatedAtIso: string;
  expiresAtIso: string;
  source: 'payment' | 'license_key' | 'admin_manual';
  licenseKey?: string;
  updatedAt: string;
}

export interface UserPremiumAccessRecord {
  subjectKey: string;
  uid: string;
  deviceHash: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  hasAccess: boolean;
  purchaseStatus: PremiumPurchaseStatus;
  pricePaidNpr: number | null;
  paymentId?: string;
  unlockedAtIso: string;
  updatedAt: string;
}

export interface UserSummaryRecord {
  subjectKey: string;
  uid: string;
  deviceHash: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  subscription: {
    planId: string;
    planName: string;
    priceNpr: number;
    status: SubscriptionAccessStatus;
    activatedAtIso: string;
    expiresAtIso: string;
    isLifetime: boolean;
    remainingDays: number | null;
    licenseKey?: string;
  };
  premiumFeatures: {
    hasAccess: boolean;
    purchaseStatus: PremiumPurchaseStatus;
    pricePaidNpr: number | null;
    unlockedAtIso: string;
  };
  updatedAt: string;
}

export interface BrandingConfig {
  assistantName: string;
  brandTagline: string;
  profileName: string;
  welcomeMessage: string;
  logoUrl: string;
  primaryColor: string;
  accentColor: string;
  footerText: string;
  updatedAt: string;
}

export interface PaymentSettingsConfig {
  qrImageUrl: string;
  paymentTitle: string;
  paymentRecipient: string;
  paymentInstructions: string;
  whatsappNumber: string;
  updatedAt: string;
  updatedByEmail?: string;
}

export interface BoundDeviceRecord {
  deviceHash: string;
  deviceLabel: string;
  boundAt: string;
  lastSeenAt: string;
}

export interface LicenseRecord {
  key: string;
  planId: string;
  planName: string;
  priceNpr: number;
  durationDays: number;
  isLifetime: boolean;
  status: LicenseStatus;
  assignedToName: string;
  assignedToPhone: string;
  ownerUid: string;
  ownerEmail?: string;
  maxDevices: number;
  boundDevices: BoundDeviceRecord[];
  activatedAtIso: string;
  expiresAtIso: string;
  createdByUid: string;
  grantsAllFeatures?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentVerificationRequest {
  id: string;
  uid: string;
  customerName: string;
  phoneNumber: string;
  deviceHash: string;
  purchaseType: PurchaseType;
  planId: string;
  planName: string;
  amountNpr: number;
  paymentMethod: string;
  transactionId: string;
  screenshotDataUrl: string;
  status: PaymentStatus;
  assignedLicenseKey: string;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivationHistoryEntry {
  id: string;
  licenseKey: string;
  deviceHash: string;
  customerName: string;
  action:
    | 'generated'
    | 'activated'
    | 'activation_rejected'
    | 'device_reset'
    | 'reassigned'
    | 'revoked'
    | 'reactivated'
    | 'expiry_updated'
    | 'device_limit_updated'
    | 'subscription_manual'
    | 'premium_granted'
    | 'premium_revoked'
    | 'payment_approved'
    | 'payment_rejected'
    | 'plan_updated'
    | 'payment_settings_updated'
    | 'branding_updated';
  detail?: string;
  actorUid?: string;
  actorEmail?: string;
  targetType?: 'license' | 'payment' | 'plan' | 'payment_settings' | 'user' | 'branding';
  accountUid?: string;
  accountEmail?: string;
  createdAt: string;
}

export interface DailyTrialStatus {
  dateKey: string;
  limitSeconds: number;
  voiceSeconds: number;
  textSeconds: number;
  totalUsedSeconds: number;
  remainingSeconds: number;
  isExhausted: boolean;
  formattedRemaining: string;
}

export interface EntitlementState {
  canUseAi: boolean;
  accessReason: 'licensed' | 'free_trial' | 'trial_exhausted' | 'license_invalid';
  hasActiveSubscription: boolean;
  deviceHash: string;
  trial: DailyTrialStatus;
  subscriptionStatus: {
    status: SubscriptionAccessStatus;
    planId: string;
    planName: string;
    priceNpr: number;
    activatedAtIso: string;
    expiresAtIso: string;
    isLifetime: boolean;
    remainingDays: number | null;
    pendingPaymentId?: string;
  };
  premiumFeaturesStatus: {
    hasAccess: boolean;
    purchaseStatus: PremiumPurchaseStatus;
    pricePaidNpr: number | null;
    unlockedAtIso: string;
    pendingPaymentId?: string;
  };
  hasPremiumFeaturesAccess: boolean;
  activeLicense: {
    key: string;
    planId: string;
    planName: string;
    status: LicenseStatus;
    isLifetime: boolean;
    expiresAtIso: string;
    maxDevices: number;
    boundDevicesCount: number;
  } | null;
  plans: SubscriptionPlan[];
  premiumPackage: PremiumFeaturesConfig;
  branding: BrandingConfig;
  paymentSettings: PaymentSettingsConfig;
  isAdmin: boolean;
  role?: 'super_admin' | 'user';
}

export interface AdminRevenueSummary {
  subscriptionRevenueNpr: number;
  premiumFeaturesRevenueNpr: number;
  totalRevenueNpr: number;
  approvedSubscriptionCount: number;
  approvedPremiumCount: number;
}

export interface AdminOverviewData {
  licenses: LicenseRecord[];
  payments: PaymentVerificationRequest[];
  activations: ActivationHistoryEntry[];
  users: UserSummaryRecord[];
  usageRecords: Array<{
    id: string;
    dateKey: string;
    subjectKey: string;
    voiceSeconds: number;
    textSeconds: number;
    totalSeconds: number;
    updatedAt: string;
  }>;
  plans: SubscriptionPlan[];
  allPlans: SubscriptionPlan[];
  premiumPackage: PremiumFeaturesConfig;
  revenue: AdminRevenueSummary;
  branding: BrandingConfig;
  paymentSettings: PaymentSettingsConfig;
}
