import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_DELEGATION_ENABLED,
  buildWhatsAppPaymentUrl,
  canShowSuperAdminPanel,
  computeAdminRevenue,
  computeRemainingDays,
  computeSubscriptionTransition,
  buildOfflineFallbackEntitlement,
  DEFAULT_APP_LOGO_URL,
  DEFAULT_BRANDING,
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PREMIUM_PACKAGE,
  DEFAULT_SUBSCRIPTION_PLANS,
  evaluateLicenseForDevice,
  hasAllFeaturesAccess,
  hasDuplicateTransaction,
  hasLicenseKeyFullUnlock,
  hasPendingPaymentForSubject,
  isAdminDelegationAllowed,
  isPremiumPackagePurchasable,
  isSingleSuperAdmin,
  isSubscriptionExpired,
  isSubscriptionOnlyView,
  migrateCatalogToV2,
  OFFICIAL_PAYMENT_QR_URL,
  ONE_KEY_ONE_DEVICE_LIMIT,
  SUBSCRIPTION_CATALOG_VERSION,
  SUPER_ADMIN_EMAIL,
  validatePaymentSettingsUpdate,
  validatePlanPriceUpdate,
  validatePremiumPackageConfig,
  verifyPaymentOrderPrice,
  verifyPremiumPackageOrderPrice,
} from './licenseLogic';
import type { LicenseRecord, PaymentVerificationRequest, SubscriptionPlan } from '../types/license';

test('DEFAULT_SUBSCRIPTION_PLANS defines exactly 6 plans with official NPR defaults and durations', () => {
  assert.equal(DEFAULT_SUBSCRIPTION_PLANS.length, 6);
  const expected = [
    { id: 'plan-1m', name: '1 Month', priceNpr: 111, durationDays: 30, isLifetime: false },
    { id: 'plan-3m', name: '3 Months', priceNpr: 333, durationDays: 90, isLifetime: false },
    { id: 'plan-6m', name: '6 Months', priceNpr: 666, durationDays: 180, isLifetime: false },
    { id: 'plan-9m', name: '9 Months', priceNpr: 999, durationDays: 270, isLifetime: false },
    { id: 'plan-1y', name: '1 Year', priceNpr: 1111, durationDays: 365, isLifetime: false },
    { id: 'plan-life', name: 'Lifetime', priceNpr: 9631, durationDays: 0, isLifetime: true },
  ];
  DEFAULT_SUBSCRIPTION_PLANS.forEach((p, idx) => {
    assert.equal(p.id, expected[idx].id);
    assert.equal(p.name, expected[idx].name);
    assert.equal(p.priceNpr, expected[idx].priceNpr);
    assert.equal(p.durationDays, expected[idx].durationDays);
    assert.equal(p.isLifetime, expected[idx].isLifetime);
    assert.equal(p.isActive, true);
  });
});

test('DEFAULT_PREMIUM_PACKAGE has no invented default price and is disabled until Admin configures it', () => {
  assert.equal(DEFAULT_PREMIUM_PACKAGE.priceNpr, null);
  assert.equal(DEFAULT_PREMIUM_PACKAGE.isEnabled, false);
  assert.equal(isPremiumPackagePurchasable(DEFAULT_PREMIUM_PACKAGE), false);

  const rejectUnconfigured = verifyPremiumPackageOrderPrice(DEFAULT_PREMIUM_PACKAGE);
  assert.equal(rejectUnconfigured.ok, false);

  const badEnable = validatePremiumPackageConfig({ priceNpr: null, isEnabled: true });
  assert.equal(badEnable.ok, false);

  const validConfig = validatePremiumPackageConfig({ priceNpr: 1499, isEnabled: true });
  assert.equal(validConfig.ok, true);
  if (validConfig.ok) {
    assert.equal(validConfig.priceNpr, 1499);
    assert.equal(validConfig.isEnabled, true);
  }
});

test('migrateCatalogToV2 replaces old 15 plans cleanly and preserves v2 Admin edits thereafter', () => {
  const legacyPlans: SubscriptionPlan[] = [
    {
      id: 'plan-pro-1m',
      name: 'BHAPUMA PRO CREATION STUDIO · 1 Month',
      priceNpr: 222,
      durationDays: 30,
      isLifetime: false,
      isActive: true,
      updatedAt: '2026-11-16T00:00:00Z',
    },
    {
      id: 'plan-1m',
      name: 'BHAPUMA NORMAL · 1 Month',
      priceNpr: 111,
      durationDays: 30,
      isLifetime: false,
      isActive: true,
      updatedAt: '2026-11-16T00:00:00Z',
    },
  ];
  const migrated = migrateCatalogToV2(legacyPlans, undefined);
  assert.equal(migrated.length, 6);
  assert.equal(migrated[3].id, 'plan-9m');
  assert.equal(migrated[3].priceNpr, 999);
  assert.equal(migrated[4].priceNpr, 1111);
  assert.equal(migrated[5].priceNpr, 9631);

  // Subsequent load on v2 preserves Admin-updated price and toggle
  migrated[0].priceNpr = 150;
  migrated[2].isActive = false;
  const reloaded = migrateCatalogToV2(migrated, SUBSCRIPTION_CATALOG_VERSION);
  assert.equal(reloaded[0].priceNpr, 150);
  assert.equal(reloaded[2].isActive, false);
});

test('verifyPaymentOrderPrice validates positive server prices and rejects tampering', () => {
  const plan = DEFAULT_SUBSCRIPTION_PLANS[3]; // 9 Months, 999
  assert.deepEqual(verifyPaymentOrderPrice(plan, 999), {
    ok: true,
    authoritativeAmountNpr: 999,
  });
  const tampered = verifyPaymentOrderPrice(plan, 111);
  assert.equal(tampered.ok, false);
  assert.equal(validatePlanPriceUpdate(0).ok, false);
  assert.equal(validatePlanPriceUpdate(-50).ok, false);
  assert.deepEqual(validatePlanPriceUpdate(250), { ok: true, priceNpr: 250 });
});

test('computeRemainingDays, isSubscriptionExpired, and computeSubscriptionTransition enforce clean expiry and renewal', () => {
  const startMs = Date.UTC(2026, 10, 1, 0, 0, 0);
  const plan1m = DEFAULT_SUBSCRIPTION_PLANS[0];
  const plan3m = DEFAULT_SUBSCRIPTION_PLANS[1];
  const planLife = DEFAULT_SUBSCRIPTION_PLANS[5];

  const first = computeSubscriptionTransition({
    existing: null,
    nextPlan: plan1m,
    nowMs: startMs,
  });
  assert.equal(first.isLifetime, false);
  assert.equal(computeRemainingDays(first.expiresAtIso, false, startMs), 30);

  // Renewal extends cleanly from current active expiry rather than creating a duplicate
  const renewed = computeSubscriptionTransition({
    existing: {
      status: 'active',
      isLifetime: false,
      activatedAtIso: first.activatedAtIso,
      expiresAtIso: first.expiresAtIso,
    },
    nextPlan: plan3m,
    nowMs: startMs + 5 * 86400 * 1000,
  });
  assert.equal(computeRemainingDays(renewed.expiresAtIso, false, startMs + 5 * 86400 * 1000), 115);

  // Expired check
  assert.equal(
    isSubscriptionExpired(
      { status: 'active', isLifetime: false, expiresAtIso: first.expiresAtIso },
      Date.parse(first.expiresAtIso) + 1000
    ),
    true
  );

  // Lifetime upgrade never expires
  const upgradedLife = computeSubscriptionTransition({
    existing: {
      status: 'active',
      isLifetime: false,
      activatedAtIso: first.activatedAtIso,
      expiresAtIso: first.expiresAtIso,
    },
    nextPlan: planLife,
    nowMs: startMs,
  });
  assert.equal(upgradedLife.isLifetime, true);
  assert.equal(upgradedLife.expiresAtIso, '');
  assert.equal(computeRemainingDays('', true, startMs), null);
});

test('duplicate prevention and separate Admin revenue calculation work accurately', () => {
  const payments: PaymentVerificationRequest[] = [
    {
      id: 'p1',
      uid: 'u1',
      customerName: 'A',
      phoneNumber: '9800000001',
      deviceHash: 'dev_aaaaaaaa',
      purchaseType: 'subscription',
      planId: 'plan-1m',
      planName: '1 Month',
      amountNpr: 111,
      paymentMethod: 'eSewa',
      transactionId: 'TXN-100',
      screenshotDataUrl: '',
      status: 'approved',
      assignedLicenseKey: '',
      adminNote: '',
      createdAt: '2026-11-17T01:00:00Z',
      updatedAt: '2026-11-17T01:00:00Z',
    },
    {
      id: 'p2',
      uid: 'u1',
      customerName: 'A',
      phoneNumber: '9800000001',
      deviceHash: 'dev_aaaaaaaa',
      purchaseType: 'premium_features',
      planId: 'premium-18-features',
      planName: '18 Premium Features Package',
      amountNpr: 1500,
      paymentMethod: 'Khalti',
      transactionId: 'TXN-200',
      screenshotDataUrl: '',
      status: 'approved',
      assignedLicenseKey: '',
      adminNote: '',
      createdAt: '2026-11-17T02:00:00Z',
      updatedAt: '2026-11-17T02:00:00Z',
    },
    {
      id: 'p3',
      uid: 'u2',
      customerName: 'B',
      phoneNumber: '9800000002',
      deviceHash: 'dev_bbbbbbbb',
      purchaseType: 'subscription',
      planId: 'plan-9m',
      planName: '9 Months',
      amountNpr: 999,
      paymentMethod: 'eSewa',
      transactionId: 'TXN-PENDING',
      screenshotDataUrl: '',
      status: 'pending',
      assignedLicenseKey: '',
      adminNote: '',
      createdAt: '2026-11-17T03:00:00Z',
      updatedAt: '2026-11-17T03:00:00Z',
    },
  ];

  assert.equal(hasDuplicateTransaction(payments, 'txn-100'), true);
  assert.equal(hasDuplicateTransaction(payments, 'TXN-NEW'), false);

  assert.ok(
    hasPendingPaymentForSubject(payments, {
      uid: 'u2',
      deviceHash: 'dev_bbbbbbbb',
      purchaseType: 'subscription',
    })
  );
  // Same user can have separate pending premium request since purchase systems are separate
  assert.equal(
    hasPendingPaymentForSubject(payments, {
      uid: 'u2',
      deviceHash: 'dev_bbbbbbbb',
      purchaseType: 'premium_features',
    }),
    undefined
  );

  const revenue = computeAdminRevenue(payments);
  assert.equal(revenue.subscriptionRevenueNpr, 111);
  assert.equal(revenue.premiumFeaturesRevenueNpr, 1500);
  assert.equal(revenue.totalRevenueNpr, 1611);
  assert.equal(revenue.approvedSubscriptionCount, 1);
  assert.equal(revenue.approvedPremiumCount, 1);
});

test('isSubscriptionOnlyView locks Markets, Documents, Terminal, Browser, BHAPUMA Home behind Paid Subscription while leaving Voice/Chat/Scan/Settings open to Free Trial', () => {
  assert.equal(isSubscriptionOnlyView('markets'), true);
  assert.equal(isSubscriptionOnlyView('documents'), true);
  assert.equal(isSubscriptionOnlyView('terminal'), true);
  assert.equal(isSubscriptionOnlyView('browser'), true);
  assert.equal(isSubscriptionOnlyView('roshni-home'), true);

  assert.equal(isSubscriptionOnlyView('home'), false);
  assert.equal(isSubscriptionOnlyView('chat'), false);
  assert.equal(isSubscriptionOnlyView('scan'), false);
  assert.equal(isSubscriptionOnlyView('license'), false);
  assert.equal(isSubscriptionOnlyView('android-builder'), false);
});

test('hasLicenseKeyFullUnlock grants full access to License Keys while keeping regular Subscription Plans separate from 18 Studios', () => {
  const futureIso = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
  const pastIso = new Date(Date.now() - 86400 * 1000).toISOString();

  // Admin-issued License Key unlocks EVERYTHING (subscription tools + 18 Creation Studios)
  assert.equal(
    hasLicenseKeyFullUnlock({
      license: { status: 'active', grantsAllFeatures: true },
      subscription: { status: 'active', source: 'license_key', isLifetime: false, expiresAtIso: futureIso },
    }),
    true
  );

  // Regular Subscription Plan payment NEVER auto-unlocks the 18 Creation Studios
  assert.equal(
    hasLicenseKeyFullUnlock({
      license: { status: 'active', grantsAllFeatures: false },
      subscription: { status: 'active', source: 'payment', isLifetime: false, expiresAtIso: futureIso },
    }),
    false
  );

  // Expired or revoked License Keys lose full access
  assert.equal(
    hasLicenseKeyFullUnlock({
      license: { status: 'expired', grantsAllFeatures: true },
      subscription: { status: 'active', source: 'license_key', isLifetime: false, expiresAtIso: pastIso },
    }),
    false
  );
});

test('hasAllFeaturesAccess unlocks 18 Creation Studios automatically on ANY active Subscription Plan or License Key', () => {
  const futureIso = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
  const pastIso = new Date(Date.now() - 86400 * 1000).toISOString();

  // Buying a regular Subscription Plan unlocks everything (including all 18 Creation Studios)
  assert.equal(
    hasAllFeaturesAccess({
      license: null,
      subscription: { status: 'active', isLifetime: false, expiresAtIso: futureIso },
    }),
    true
  );

  // Activating a License Key also unlocks everything
  assert.equal(
    hasAllFeaturesAccess({
      license: { status: 'active', isLifetime: true, expiresAtIso: '' },
      subscription: null,
    }),
    true
  );

  // Free users without subscription or license key remain locked
  assert.equal(
    hasAllFeaturesAccess({
      license: null,
      subscription: { status: 'expired', isLifetime: false, expiresAtIso: pastIso },
    }),
    false
  );
});

test('DEFAULT_BRANDING uses uploaded BHAPUMA logo and WhatsApp proof URL includes support number', () => {
  assert.equal(
    DEFAULT_BRANDING.logoUrl,
    '/assets/aistudio/file_00000000f4448211968ddbb824714066_13770536.png'
  );
  assert.equal(DEFAULT_BRANDING.logoUrl, DEFAULT_APP_LOGO_URL);
  assert.equal(DEFAULT_BRANDING.profileName, 'BHAPUMA');

  const url = buildWhatsAppPaymentUrl({
    customerName: 'Bharat',
    phoneNumber: '9800000000',
    planName: '1 Month',
    amountNpr: 111,
    paymentMethod: 'eSewa',
    transactionId: 'TXN-999',
  });
  assert.ok(url.startsWith('https://wa.me/9779704227689?text='));
  assert.ok(decodeURIComponent(url).includes('WhatsApp'));
});

test('isSingleSuperAdmin restricts access strictly to verified sole owner and keeps delegation disabled', () => {
  assert.equal(SUPER_ADMIN_EMAIL, 'brt.pun.mgr@gmail.com');
  assert.equal(ADMIN_DELEGATION_ENABLED, false);
  assert.equal(isAdminDelegationAllowed(), false);

  assert.equal(
    isSingleSuperAdmin({ email: 'brt.pun.mgr@gmail.com', emailVerified: true }),
    true
  );
  assert.equal(
    isSingleSuperAdmin({ email: '  BRT.PUN.MGR@GMAIL.COM ', emailVerified: true }),
    true
  );

  // Must reject unverified, null, empty, or any second admin email
  assert.equal(
    isSingleSuperAdmin({ email: 'brt.pun.mgr@gmail.com', emailVerified: false }),
    false
  );
  assert.equal(
    isSingleSuperAdmin({ email: 'second.admin@gmail.com', emailVerified: true }),
    false
  );
  assert.equal(isSingleSuperAdmin({ email: '', emailVerified: true }), false);
  assert.equal(isSingleSuperAdmin(null), false);
  assert.equal(isSingleSuperAdmin(undefined), false);
});

test('canShowSuperAdminPanel hides Super Admin panel from all anonymous, unverified, and non-owner users', () => {
  const adminEntitlement = { isAdmin: true, role: 'super_admin' as const };
  const userEntitlement = { isAdmin: false, role: 'user' as const };

  // Sole verified owner + server-verified super_admin entitlement -> visible
  assert.equal(
    canShowSuperAdminPanel({
      user: { email: 'brt.pun.mgr@gmail.com', emailVerified: true },
      entitlement: adminEntitlement,
    }),
    true
  );

  // Anonymous / signed out -> hidden even if entitlement claim were spoofed
  assert.equal(canShowSuperAdminPanel({ user: null, entitlement: adminEntitlement }), false);
  assert.equal(canShowSuperAdminPanel({ user: undefined, entitlement: userEntitlement }), false);

  // Any other Google account -> hidden
  assert.equal(
    canShowSuperAdminPanel({
      user: { email: 'other.user@gmail.com', emailVerified: true },
      entitlement: adminEntitlement,
    }),
    false
  );
  assert.equal(
    canShowSuperAdminPanel({
      user: { email: 'other.user@gmail.com', emailVerified: true },
      entitlement: userEntitlement,
    }),
    false
  );

  // Unverified owner email or non-admin entitlement -> hidden
  assert.equal(
    canShowSuperAdminPanel({
      user: { email: 'brt.pun.mgr@gmail.com', emailVerified: false },
      entitlement: adminEntitlement,
    }),
    false
  );
  assert.equal(
    canShowSuperAdminPanel({
      user: { email: 'brt.pun.mgr@gmail.com', emailVerified: true },
      entitlement: userEntitlement,
    }),
    false
  );
  assert.equal(
    canShowSuperAdminPanel({
      user: { email: 'brt.pun.mgr@gmail.com', emailVerified: true },
      entitlement: null,
    }),
    false
  );
});

test('buildOfflineFallbackEntitlement unlocks Super Admin Panel strictly for verified brt.pun.mgr@gmail.com only', () => {
  const ownerEnt = buildOfflineFallbackEntitlement({
    user: { email: 'brt.pun.mgr@gmail.com', emailVerified: true },
  });
  assert.equal(ownerEnt.isAdmin, true);
  assert.equal(ownerEnt.role, 'super_admin');
  assert.equal(
    canShowSuperAdminPanel({
      user: { email: 'brt.pun.mgr@gmail.com', emailVerified: true },
      entitlement: ownerEnt,
    }),
    true
  );

  // Case-insensitive verified owner email works
  const ownerUpperEnt = buildOfflineFallbackEntitlement({
    user: { email: ' BRT.PUN.MGR@gmail.com ', emailVerified: true },
  });
  assert.equal(ownerUpperEnt.isAdmin, true);
  assert.equal(ownerUpperEnt.role, 'super_admin');

  // Unverified owner, other Gmail accounts, and anonymous users must remain standard users
  for (const deniedUser of [
    null,
    undefined,
    { email: 'brt.pun.mgr@gmail.com', emailVerified: false },
    { email: 'other.user@gmail.com', emailVerified: true },
    { email: 'admin@bhapuma.com', emailVerified: true },
  ]) {
    const ent = buildOfflineFallbackEntitlement({ user: deniedUser });
    assert.equal(ent.isAdmin, false);
    assert.equal(ent.role, 'user');
    assert.equal(canShowSuperAdminPanel({ user: deniedUser, entitlement: ent }), false);
  }
});

test('DEFAULT_PAYMENT_SETTINGS preserves exact uploaded QR image & validatePaymentSettingsUpdate protects integrity', () => {
  assert.equal(OFFICIAL_PAYMENT_QR_URL, '/assets/aistudio/20261104_003252_c78fd2ab.jpg');
  assert.equal(DEFAULT_PAYMENT_SETTINGS.qrImageUrl, OFFICIAL_PAYMENT_QR_URL);
  assert.equal(DEFAULT_PAYMENT_SETTINGS.whatsappNumber, '9779704227689');

  const valid = validatePaymentSettingsUpdate(
    {
      paymentTitle: 'Updated BHAPUMA QR',
      paymentRecipient: 'BHARAT PUN MAGAR',
      whatsappNumber: '+977 9704227689',
    },
    DEFAULT_PAYMENT_SETTINGS
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.settings.whatsappNumber, '9779704227689');
    assert.equal(valid.settings.qrImageUrl, OFFICIAL_PAYMENT_QR_URL);
  }

  const invalidProto = validatePaymentSettingsUpdate(
    { qrImageUrl: 'javascript:alert(1)' },
    DEFAULT_PAYMENT_SETTINGS
  );
  assert.equal(invalidProto.ok, false);
});

test('One Key = One Device permanently binds first account + device and blocks sharing across devices or accounts', () => {
  assert.equal(ONE_KEY_ONE_DEVICE_LIMIT, 1);

  const unusedLicense: LicenseRecord = {
    key: 'ROSHNI-TEST-1111-2222',
    planId: 'plan-1m',
    planName: '1 Month',
    priceNpr: 111,
    durationDays: 30,
    isLifetime: false,
    status: 'unused',
    assignedToName: 'Alice',
    assignedToPhone: '9800000001',
    ownerUid: '',
    ownerEmail: '',
    maxDevices: 1,
    boundDevices: [],
    activatedAtIso: '',
    expiresAtIso: '',
    createdByUid: 'admin_1',
    createdAt: '2026-11-18T00:00:00Z',
    updatedAt: '2026-11-18T00:00:00Z',
  };

  // First activation on Device 1 by Account 1 succeeds
  assert.equal(
    evaluateLicenseForDevice(unusedLicense, 'dev_device_one', Date.now(), 'uid_alice').valid,
    true
  );

  // Permanently bound to Account 1 + Device 1 (even if legacy maxDevices was > 1)
  const boundLicense: LicenseRecord = {
    ...unusedLicense,
    status: 'active',
    ownerUid: 'uid_alice',
    ownerEmail: 'alice@example.com',
    maxDevices: 99,
    boundDevices: [
      {
        deviceHash: 'dev_device_one',
        deviceLabel: 'Alice Phone',
        boundAt: '2026-11-18T01:00:00Z',
        lastSeenAt: '2026-11-18T01:00:00Z',
      },
    ],
  };

  // Same account + same device continues to work
  assert.equal(
    evaluateLicenseForDevice(boundLicense, 'dev_device_one', Date.now(), 'uid_alice').valid,
    true
  );

  // Same account on Device 2 is REJECTED (One Key = One Device)
  const secondDevice = evaluateLicenseForDevice(boundLicense, 'dev_device_two', Date.now(), 'uid_alice');
  assert.equal(secondDevice.valid, false);
  assert.equal(secondDevice.reason, 'device_limit_reached');

  // Different friend account on Device 1 OR Device 2 is REJECTED (One Key = One Account)
  const friendOnSameDevice = evaluateLicenseForDevice(boundLicense, 'dev_device_one', Date.now(), 'uid_bob');
  assert.equal(friendOnSameDevice.valid, false);
  assert.equal(friendOnSameDevice.reason, 'account_mismatch');

  const friendOnSecondDevice = evaluateLicenseForDevice(boundLicense, 'dev_device_two', Date.now(), 'uid_bob');
  assert.equal(friendOnSecondDevice.valid, false);
  assert.equal(friendOnSecondDevice.reason, 'account_mismatch');

  // Revoked or expired key is rejected even on original account + device
  assert.equal(
    evaluateLicenseForDevice({ ...boundLicense, status: 'revoked' }, 'dev_device_one', Date.now(), 'uid_alice').reason,
    'revoked'
  );
  assert.equal(
    evaluateLicenseForDevice({ ...boundLicense, status: 'expired' }, 'dev_device_one', Date.now(), 'uid_alice').reason,
    'expired'
  );
});

test('buildOfflineFallbackEntitlement provides safe Free Trial, official QR, and BHAPUMA branding offline', () => {
  const ent = buildOfflineFallbackEntitlement({ trialUsedSeconds: 120 });
  assert.equal(ent.canUseAi, true);
  assert.equal(ent.accessReason, 'free_trial');
  assert.equal(ent.hasActiveSubscription, false);
  assert.equal(ent.hasPremiumFeaturesAccess, false);
  assert.equal(ent.isAdmin, false);
  assert.equal(ent.trial.remainingSeconds, 480);
  assert.equal(ent.branding.logoUrl, DEFAULT_APP_LOGO_URL);
  assert.equal(ent.paymentSettings.qrImageUrl, OFFICIAL_PAYMENT_QR_URL);
  assert.ok(ent.plans.length >= 6);

  const exhausted = buildOfflineFallbackEntitlement({ trialUsedSeconds: 600 });
  assert.equal(exhausted.canUseAi, false);
  assert.equal(exhausted.accessReason, 'trial_exhausted');
});




