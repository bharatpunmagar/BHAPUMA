import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  computeAdminRevenue,
  DEFAULT_BRANDING,
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PREMIUM_PACKAGE,
  DEFAULT_SUBSCRIPTION_PLANS,
  generateLicenseKey,
  isSingleSuperAdmin,
  ONE_KEY_ONE_DEVICE_LIMIT,
} from './licenseLogic';
import type {
  ActivationHistoryEntry,
  AdminOverviewData,
  BrandingConfig,
  LicenseRecord,
  PaymentSettingsConfig,
  PaymentVerificationRequest,
  PremiumFeaturesConfig,
  PurchaseType,
  SubscriptionPlan,
} from '../types/license';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

try {
  appInstance = initializeApp(firebaseConfig);
  try {
    dbInstance = initializeFirestore(
      appInstance,
      { experimentalAutoDetectLongPolling: true },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    dbInstance = getFirestore(appInstance, firebaseConfig.firestoreDatabaseId);
  }
  authInstance = getAuth(appInstance);
  void getRedirectResult(authInstance)
    .then((cred) => {
      if (cred?.user) {
        void syncUserProfileToFirestore(cred.user).catch(() => {});
      }
    })
    .catch(() => {});
} catch (err) {
  console.error('Firebase initialization failed:', err);
}

export const firebaseApp = appInstance;
export const auth = authInstance;
export const db = dbInstance;

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validate connection to Firestore on initial boot per Firebase skill guidelines
export async function testFirestoreConnection(): Promise<void> {
  if (!db) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (retryError) {
        if (
          retryError instanceof Error &&
          retryError.message.includes('the client is offline')
        ) {
          console.error('Please check your Firebase configuration.');
        }
      }
    }
  }
}

void testFirestoreConnection();

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export function formatGoogleAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const message = err instanceof Error ? err.message : String(err || '');

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google Sign-In रद्द भयो (Window closed before completing sign-in)।';
    case 'auth/popup-blocked':
      return 'Sign-In पपअप ब्लक भयो। कृपया पपअप अनुमति दिनुहोस् वा पुनः प्रयास गर्नुहोस्।';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'unknown';
      return `यो डोमेन (${host}) Firebase Authorized Domains मा थपिएको छैन।`;
    }
    case 'auth/network-request-failed':
      return 'नेटवर्क समस्याका कारण Google Sign-In हुन सकेन। इन्टरनेट जाँच गर्नुहोस्।';
    case 'auth/operation-not-supported-in-this-environment':
      return 'यो ब्राउजर वा WebView मा Google Sign-In समर्थित छैन।';
    default:
      return message || 'Google Sign-In असफल भयो। कृपया पुनः प्रयास गर्नुहोस्।';
  }
}

export async function signInWithGoogle(): Promise<User | null> {
  if (!auth) {
    throw new Error('Firebase Authentication is not initialized.');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('इन्टरनेट जडान छैन। Google Sign-In गर्न इन्टरनेट अन गर्नुहोस्।');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await signInWithPopup(auth, provider);
    await syncUserProfileToFirestore(cred.user).catch(() => {});
    return cred.user;
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw new Error(formatGoogleAuthError(err));
  }
}

export async function signOutGoogle(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export async function getFreshIdToken(
  forceRefresh = false,
  explicitUser?: User | null
): Promise<string | null> {
  const targetUser = explicitUser !== undefined ? explicitUser : auth?.currentUser;
  if (!targetUser) return null;
  return targetUser.getIdToken(forceRefresh);
}

export function isVerifiedBootstrapAdmin(user: User | null): boolean {
  return isSingleSuperAdmin(user);
}

export async function syncUserProfileToFirestore(
  user: User,
  extra?: { phone?: string; activeLicenseKey?: string }
): Promise<void> {
  if (!db || !user.emailVerified) return;
  const userPath = `users/${user.uid}`;
  try {
    await setDoc(
      doc(db, 'users', user.uid),
      {
        uid: user.uid,
        displayName: (user.displayName || user.email || 'ROSHNI User').slice(0, 80),
        role: 'user',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const privatePath = `users/${user.uid}/private/info`;
  try {
    await setDoc(
      doc(db, 'users', user.uid, 'private', 'info'),
      {
        uid: user.uid,
        email: (user.email || '').slice(0, 160),
        phone: (extra?.phone || '').slice(0, 32),
        activeLicenseKey: (extra?.activeLicenseKey || '').slice(0, 64),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function mirrorPaymentRequestToFirestore(
  req: PaymentVerificationRequest
): Promise<void> {
  if (!db || !auth?.currentUser?.emailVerified) return;
  const path = `payments/${req.id}`;
  try {
    await setDoc(doc(db, 'payments', req.id), {
      id: req.id,
      uid: auth.currentUser.uid,
      customerName: req.customerName.slice(0, 100),
      phoneNumber: req.phoneNumber.slice(0, 32),
      deviceHash: req.deviceHash,
      purchaseType: req.purchaseType === 'premium_features' ? 'premium_features' : 'subscription',
      planId: req.planId,
      planName: req.planName.slice(0, 80),
      amountNpr: Number(req.amountNpr),
      paymentMethod: req.paymentMethod.slice(0, 60),
      transactionId: req.transactionId.slice(0, 100),
      screenshotDataUrl: (req.screenshotDataUrl || '').slice(0, 160000),
      status: 'pending',
      assignedLicenseKey: '',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function mirrorAdminPremiumPackageToFirestore(pkg: PremiumFeaturesConfig): Promise<void> {
  if (!db || !auth?.currentUser?.emailVerified) return;
  const path = 'config/premiumPackage';
  try {
    await setDoc(
      doc(db, 'config', 'premiumPackage'),
      {
        id: 'premium-18-features',
        name: pkg.name.slice(0, 80),
        priceNpr: pkg.priceNpr === null ? null : Number(pkg.priceNpr),
        isEnabled: Boolean(pkg.isEnabled),
        description: (pkg.description || '').slice(0, 240),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function mirrorAdminBrandingToFirestore(branding: BrandingConfig): Promise<void> {
  if (!db || !auth?.currentUser?.emailVerified) return;
  const path = 'config/branding';
  try {
    await setDoc(
      doc(db, 'config', 'branding'),
      {
        assistantName: branding.assistantName.slice(0, 40),
        brandTagline: branding.brandTagline.slice(0, 80),
        profileName: branding.profileName.slice(0, 60),
        welcomeMessage: branding.welcomeMessage.slice(0, 120),
        logoUrl: (branding.logoUrl || '').slice(0, 120000),
        primaryColor: branding.primaryColor.slice(0, 24),
        accentColor: branding.accentColor.slice(0, 24),
        footerText: (branding.footerText || '').slice(0, 120),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function mirrorAdminPaymentSettingsToFirestore(
  settings: PaymentSettingsConfig
): Promise<void> {
  if (!db || !auth?.currentUser?.emailVerified) return;
  const path = 'config/paymentSettings';
  try {
    await setDoc(
      doc(db, 'config', 'paymentSettings'),
      {
        qrImageUrl: (settings.qrImageUrl || '').slice(0, 500000),
        paymentTitle: settings.paymentTitle.slice(0, 80),
        paymentRecipient: settings.paymentRecipient.slice(0, 100),
        paymentInstructions: settings.paymentInstructions.slice(0, 320),
        whatsappNumber: settings.whatsappNumber.slice(0, 20),
        updatedByEmail: (settings.updatedByEmail || auth.currentUser.email || '').slice(0, 160),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function mirrorAdminPlanToFirestore(plan: SubscriptionPlan): Promise<void> {
  if (!db || !auth?.currentUser?.emailVerified) return;
  const path = `plans/${plan.id}`;
  try {
    await setDoc(
      doc(db, 'plans', plan.id),
      {
        id: plan.id,
        name: plan.name.slice(0, 80),
        priceNpr: Number(plan.priceNpr),
        durationDays: Number(plan.durationDays),
        isLifetime: Boolean(plan.isLifetime),
        isActive: Boolean(plan.isActive),
        description: (plan.description || '').slice(0, 240),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function mirrorAdminLicenseToFirestore(license: LicenseRecord): Promise<void> {
  if (!db || !auth?.currentUser?.emailVerified) return;
  const path = `licenses/${license.key}`;
  try {
    await setDoc(
      doc(db, 'licenses', license.key),
      {
        key: license.key,
        planId: license.planId,
        planName: license.planName.slice(0, 80),
        priceNpr: Number(license.priceNpr),
        durationDays: Number(license.durationDays),
        isLifetime: Boolean(license.isLifetime),
        status: license.status,
        assignedToName: (license.assignedToName || '').slice(0, 100),
        assignedToPhone: (license.assignedToPhone || '').slice(0, 32),
        ownerUid: (license.ownerUid || '').slice(0, 128),
        ownerEmail: (license.ownerEmail || '').slice(0, 160),
        maxDevices: 1,
        boundDevicesCount: Math.min(1, license.boundDevices.length),
        activatedAtIso: (license.activatedAtIso || '').slice(0, 64),
        expiresAtIso: (license.expiresAtIso || '').slice(0, 64),
        createdByUid: license.createdByUid || auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function mirrorAdminActivationToFirestore(entry: ActivationHistoryEntry): Promise<void> {
  if (!db || !auth?.currentUser?.emailVerified) return;
  const path = `activations/${entry.id}`;
  try {
    await setDoc(doc(db, 'activations', entry.id), {
      id: entry.id,
      licenseKey: entry.licenseKey.slice(0, 64),
      deviceHash: (entry.deviceHash || '').slice(0, 128),
      customerName: (entry.customerName || '').slice(0, 100),
      action: entry.action,
      detail: (entry.detail || '').slice(0, 280),
      actorUid: (entry.actorUid || auth.currentUser.uid).slice(0, 128),
      actorEmail: (entry.actorEmail || auth.currentUser.email || '').slice(0, 160),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchActivePlansFromFirestore(): Promise<SubscriptionPlan[]> {
  if (!db) return [];
  const path = 'plans';
  try {
    const snap = await getDocs(collection(db, 'plans'));
    return snap.docs.map((d) => d.data() as SubscriptionPlan);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function toIsoString(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function fetchAdminOverviewFromFirestore(): Promise<AdminOverviewData> {
  const currentUser = auth?.currentUser ?? null;
  if (!db || !isSingleSuperAdmin(currentUser)) {
    throw new Error('Only the sole owner Super Admin (brt.pun.mgr@gmail.com) can access Super Admin data.');
  }

  const [plansSnap, licensesSnap, paymentsSnap, activationsSnap, brandingSnap, paymentSettingsSnap, premiumPkgSnap, usersSnap] =
    await Promise.all([
      getDocs(collection(db, 'plans')).catch(() => null),
      getDocs(collection(db, 'licenses')).catch(() => null),
      getDocs(collection(db, 'payments')).catch(() => null),
      getDocs(collection(db, 'activations')).catch(() => null),
      getDoc(doc(db, 'config', 'branding')).catch(() => null),
      getDoc(doc(db, 'config', 'paymentSettings')).catch(() => null),
      getDoc(doc(db, 'config', 'premiumPackage')).catch(() => null),
      getDocs(collection(db, 'users')).catch(() => null),
    ]);

  const rawPlans: SubscriptionPlan[] = plansSnap && !plansSnap.empty
    ? plansSnap.docs.map((d) => {
        const x = d.data();
        return {
          id: String(x.id || d.id),
          name: String(x.name || d.id),
          priceNpr: Number(x.priceNpr || 0),
          durationDays: Number(x.durationDays || 0),
          isLifetime: Boolean(x.isLifetime),
          isActive: x.isActive !== false,
          description: typeof x.description === 'string' ? x.description : '',
          updatedAt: toIsoString(x.updatedAt),
        };
      })
    : DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({ ...p }));

  const licenses: LicenseRecord[] = licensesSnap
    ? licensesSnap.docs
        .map((d) => {
          const x = d.data();
          return {
            key: String(x.key || d.id),
            planId: String(x.planId || 'plan-1m'),
            planName: String(x.planName || '1 Month'),
            priceNpr: Number(x.priceNpr || 0),
            durationDays: Number(x.durationDays || 30),
            isLifetime: Boolean(x.isLifetime),
            status: (x.status || 'unused') as LicenseRecord['status'],
            assignedToName: String(x.assignedToName || ''),
            assignedToPhone: String(x.assignedToPhone || ''),
            ownerUid: String(x.ownerUid || ''),
            ownerEmail: String(x.ownerEmail || ''),
            maxDevices: ONE_KEY_ONE_DEVICE_LIMIT,
            boundDevices: [],
            activatedAtIso: String(x.activatedAtIso || ''),
            expiresAtIso: String(x.expiresAtIso || ''),
            createdByUid: String(x.createdByUid || currentUser!.uid),
            grantsAllFeatures: true,
            createdAt: toIsoString(x.createdAt),
            updatedAt: toIsoString(x.updatedAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];

  const payments: PaymentVerificationRequest[] = paymentsSnap
    ? paymentsSnap.docs
        .map((d) => {
          const x = d.data();
          return {
            id: String(x.id || d.id),
            uid: String(x.uid || ''),
            customerName: String(x.customerName || 'Customer'),
            phoneNumber: String(x.phoneNumber || ''),
            deviceHash: String(x.deviceHash || ''),
            purchaseType: (x.purchaseType === 'premium_features'
              ? 'premium_features'
              : 'subscription') as PurchaseType,
            planId: String(x.planId || ''),
            planName: String(x.planName || ''),
            amountNpr: Number(x.amountNpr || 0),
            paymentMethod: String(x.paymentMethod || ''),
            transactionId: String(x.transactionId || ''),
            screenshotDataUrl: String(x.screenshotDataUrl || ''),
            status: (x.status || 'pending') as PaymentVerificationRequest['status'],
            assignedLicenseKey: String(x.assignedLicenseKey || ''),
            adminNote: String(x.adminNote || ''),
            createdAt: toIsoString(x.createdAt),
            updatedAt: toIsoString(x.updatedAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];

  const activations: ActivationHistoryEntry[] = activationsSnap
    ? activationsSnap.docs
        .map((d) => {
          const x = d.data();
          return {
            id: String(x.id || d.id),
            licenseKey: String(x.licenseKey || ''),
            deviceHash: String(x.deviceHash || ''),
            customerName: String(x.customerName || ''),
            action: (x.action || 'generated') as ActivationHistoryEntry['action'],
            detail: String(x.detail || ''),
            actorUid: String(x.actorUid || ''),
            actorEmail: String(x.actorEmail || ''),
            createdAt: toIsoString(x.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];

  const branding: BrandingConfig = brandingSnap?.exists()
    ? {
        ...DEFAULT_BRANDING,
        ...(brandingSnap.data() as Partial<BrandingConfig>),
        updatedAt: toIsoString(brandingSnap.data()?.updatedAt),
      }
    : { ...DEFAULT_BRANDING };

  const paymentSettings: PaymentSettingsConfig = paymentSettingsSnap?.exists()
    ? {
        ...DEFAULT_PAYMENT_SETTINGS,
        ...(paymentSettingsSnap.data() as Partial<PaymentSettingsConfig>),
        updatedAt: toIsoString(paymentSettingsSnap.data()?.updatedAt),
      }
    : { ...DEFAULT_PAYMENT_SETTINGS };

  const premiumPackage: PremiumFeaturesConfig = premiumPkgSnap?.exists()
    ? {
        ...DEFAULT_PREMIUM_PACKAGE,
        ...(premiumPkgSnap.data() as Partial<PremiumFeaturesConfig>),
        updatedAt: toIsoString(premiumPkgSnap.data()?.updatedAt),
      }
    : { ...DEFAULT_PREMIUM_PACKAGE };

  const users = usersSnap
    ? usersSnap.docs.map((d) => {
        const x = d.data();
        const uid = String(x.uid || d.id);
        const matchingLic = licenses.find((l) => l.ownerUid === uid && l.status === 'active');
        return {
          subjectKey: `uid:${uid}`,
          uid,
          deviceHash: '',
          customerName: String(x.displayName || 'ROSHNI User'),
          customerEmail: '',
          customerPhone: '',
          subscription: {
            planId: matchingLic?.planId || '',
            planName: matchingLic?.planName || 'Free Tier',
            priceNpr: matchingLic?.priceNpr || 0,
            status: matchingLic ? ('active' as const) : ('not_purchased' as const),
            activatedAtIso: matchingLic?.activatedAtIso || '',
            expiresAtIso: matchingLic?.expiresAtIso || '',
            isLifetime: Boolean(matchingLic?.isLifetime),
            remainingDays: null,
            licenseKey: matchingLic?.key,
          },
          premiumFeatures: {
            hasAccess: Boolean(matchingLic),
            purchaseStatus: matchingLic ? ('granted_by_admin' as const) : ('not_purchased' as const),
            pricePaidNpr: matchingLic?.priceNpr ?? null,
            unlockedAtIso: matchingLic?.activatedAtIso || '',
          },
          updatedAt: toIsoString(x.updatedAt),
        };
      })
    : [];

  return {
    licenses,
    payments,
    activations,
    users,
    usageRecords: [],
    plans: rawPlans.filter((p) => p.isActive),
    allPlans: rawPlans,
    premiumPackage,
    revenue: computeAdminRevenue(payments),
    branding,
    paymentSettings,
  };
}

export async function adminGenerateKeysInFirestore(params: {
  plan: SubscriptionPlan;
  quantity: number;
  assignedToName?: string;
  assignedToPhone?: string;
}): Promise<LicenseRecord[]> {
  const currentUser = auth?.currentUser ?? null;
  if (!db || !isSingleSuperAdmin(currentUser) || !currentUser) {
    throw new Error('Super Admin Google sign-in required.');
  }
  const count = Math.max(1, Math.min(20, Math.floor(params.quantity || 1)));
  const created: LicenseRecord[] = [];
  const nowIso = new Date().toISOString();
  for (let i = 0; i < count; i++) {
    const key = generateLicenseKey('ROSHNI');
    const record: LicenseRecord = {
      key,
      planId: params.plan.id,
      planName: params.plan.name,
      priceNpr: params.plan.priceNpr,
      durationDays: params.plan.durationDays,
      isLifetime: params.plan.isLifetime,
      status: 'unused',
      assignedToName: (params.assignedToName || '').slice(0, 100),
      assignedToPhone: (params.assignedToPhone || '').slice(0, 32),
      ownerUid: '',
      ownerEmail: '',
      maxDevices: ONE_KEY_ONE_DEVICE_LIMIT,
      boundDevices: [],
      activatedAtIso: '',
      expiresAtIso: '',
      createdByUid: currentUser.uid,
      grantsAllFeatures: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await mirrorAdminLicenseToFirestore(record);
    await mirrorAdminActivationToFirestore({
      id: `act_${Date.now()}_${i}`,
      licenseKey: key,
      deviceHash: '',
      customerName: record.assignedToName || 'Unassigned',
      action: 'generated',
      detail: `Super Admin generated ${params.plan.name} key via Firestore`,
      actorUid: currentUser.uid,
      actorEmail: currentUser.email || '',
      createdAt: nowIso,
    }).catch(() => {});
    created.push(record);
  }
  return created;
}

export async function adminUpdateKeyInFirestore(
  license: LicenseRecord,
  patch: {
    status?: LicenseRecord['status'];
    expiresAtIso?: string;
    resetDevices?: boolean;
    reassign?: {
      assignedToName?: string;
      assignedToPhone?: string;
      ownerUid?: string;
      ownerEmail?: string;
      resetDeviceBinding?: boolean;
    };
  }
): Promise<LicenseRecord> {
  const currentUser = auth?.currentUser ?? null;
  if (!db || !isSingleSuperAdmin(currentUser) || !currentUser) {
    throw new Error('Super Admin Google sign-in required.');
  }
  const nextStatus = patch.status ?? license.status;
  const nextExpiresAt = patch.expiresAtIso ?? license.expiresAtIso;
  const nextAssignedName = patch.reassign?.assignedToName ?? license.assignedToName;
  const nextAssignedPhone = patch.reassign?.assignedToPhone ?? license.assignedToPhone;
  const nextOwnerUid = patch.reassign?.ownerUid ?? (patch.resetDevices ? '' : license.ownerUid);
  const nextOwnerEmail = patch.reassign?.ownerEmail ?? (patch.resetDevices ? '' : license.ownerEmail || '');
  const nextBoundCount =
    patch.resetDevices || patch.reassign?.resetDeviceBinding
      ? 0
      : Math.min(1, license.boundDevices.length);

  await updateDoc(doc(db, 'licenses', license.key), {
    status: nextStatus,
    expiresAtIso: nextExpiresAt.slice(0, 64),
    assignedToName: nextAssignedName.slice(0, 100),
    assignedToPhone: nextAssignedPhone.slice(0, 32),
    ownerUid: nextOwnerUid.slice(0, 128),
    ownerEmail: nextOwnerEmail.slice(0, 160),
    boundDevicesCount: nextBoundCount,
    updatedAt: serverTimestamp(),
  });

  return {
    ...license,
    status: nextStatus,
    expiresAtIso: nextExpiresAt,
    assignedToName: nextAssignedName,
    assignedToPhone: nextAssignedPhone,
    ownerUid: nextOwnerUid,
    ownerEmail: nextOwnerEmail,
    boundDevices: nextBoundCount === 0 ? [] : license.boundDevices,
    updatedAt: new Date().toISOString(),
  };
}

export async function adminDecidePaymentInFirestore(params: {
  payment: PaymentVerificationRequest;
  action: 'approve' | 'reject';
  plan?: SubscriptionPlan;
}): Promise<{ payment: PaymentVerificationRequest; license?: LicenseRecord }> {
  const currentUser = auth?.currentUser ?? null;
  if (!db || !isSingleSuperAdmin(currentUser) || !currentUser) {
    throw new Error('Super Admin Google sign-in required.');
  }
  const nowIso = new Date().toISOString();
  let assignedLicense: LicenseRecord | undefined;

  if (params.action === 'approve' && params.payment.purchaseType !== 'premium_features') {
    const key = generateLicenseKey('ROSHNI');
    const durationDays = params.plan?.durationDays ?? 30;
    const isLifetime = Boolean(params.plan?.isLifetime);
    const expiresAtIso = isLifetime
      ? ''
      : new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();

    assignedLicense = {
      key,
      planId: params.payment.planId,
      planName: params.payment.planName,
      priceNpr: params.payment.amountNpr,
      durationDays,
      isLifetime,
      status: 'active',
      assignedToName: params.payment.customerName,
      assignedToPhone: params.payment.phoneNumber,
      ownerUid: params.payment.uid,
      ownerEmail: '',
      maxDevices: ONE_KEY_ONE_DEVICE_LIMIT,
      boundDevices: [],
      activatedAtIso: nowIso,
      expiresAtIso,
      createdByUid: currentUser.uid,
      grantsAllFeatures: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await mirrorAdminLicenseToFirestore(assignedLicense);
  }

  await updateDoc(doc(db, 'payments', params.payment.id), {
    status: params.action === 'approve' ? 'approved' : 'rejected',
    assignedLicenseKey: assignedLicense?.key || params.payment.assignedLicenseKey || '',
    adminNote: params.action === 'approve' ? 'Approved by Super Admin' : 'Rejected by Super Admin',
    updatedAt: serverTimestamp(),
  });

  return {
    payment: {
      ...params.payment,
      status: params.action === 'approve' ? 'approved' : 'rejected',
      assignedLicenseKey: assignedLicense?.key || params.payment.assignedLicenseKey || '',
      updatedAt: nowIso,
    },
    license: assignedLicense,
  };
}

