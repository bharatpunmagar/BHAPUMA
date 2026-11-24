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
  getDocFromServer,
  getDocs,
  getFirestore,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { isSingleSuperAdmin } from './licenseLogic';
import type {
  ActivationHistoryEntry,
  BrandingConfig,
  LicenseRecord,
  PaymentSettingsConfig,
  PaymentVerificationRequest,
  PremiumFeaturesConfig,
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
  dbInstance = getFirestore(appInstance, firebaseConfig.firestoreDatabaseId);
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
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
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

export async function getFreshIdToken(forceRefresh = false): Promise<string | null> {
  if (!auth?.currentUser) return null;
  return auth.currentUser.getIdToken(forceRefresh);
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
