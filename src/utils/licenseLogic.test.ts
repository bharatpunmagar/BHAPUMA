import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAdminRevenue,
  computeRemainingDays,
  computeSubscriptionTransition,
  DEFAULT_PREMIUM_PACKAGE,
  DEFAULT_SUBSCRIPTION_PLANS,
  hasDuplicateTransaction,
  hasLicenseKeyFullUnlock,
  hasPendingPaymentForSubject,
  isPremiumPackagePurchasable,
  isSubscriptionExpired,
  isSubscriptionOnlyView,
  migrateCatalogToV2,
  SUBSCRIPTION_CATALOG_VERSION,
  validatePlanPriceUpdate,
  validatePremiumPackageConfig,
  verifyPaymentOrderPrice,
  verifyPremiumPackageOrderPrice,
} from './licenseLogic';
import type { PaymentVerificationRequest, SubscriptionPlan } from '../types/license';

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


