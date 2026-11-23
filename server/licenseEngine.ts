import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type {
  ActivationHistoryEntry,
  AdminOverviewData,
  BrandingConfig,
  EntitlementState,
  LicenseRecord,
  PaymentSettingsConfig,
  PaymentVerificationRequest,
  PremiumFeaturesConfig,
  PurchaseType,
  SubscriptionAccessStatus,
  SubscriptionPlan,
  UserPremiumAccessRecord,
  UserSubscriptionRecord,
  UserSummaryRecord,
} from '../src/types/license';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  buildWhatsAppPaymentUrl,
  computeAdminRevenue,
  computeExpiryIso,
  computeRemainingDays,
  computeSubscriptionTransition,
  computeTrialStatus,
  DAILY_FREE_TRIAL_SECONDS,
  DEFAULT_BRANDING,
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PREMIUM_PACKAGE,
  DEFAULT_SUBSCRIPTION_PLANS,
  evaluateLicenseForDevice,
  generateLicenseKey,
  getKathmanduDateKey,
  hasDuplicateTransaction,
  hasLicenseKeyFullUnlock,
  hasPendingPaymentForSubject,
  isSingleSuperAdmin,
  isSubscriptionExpired,
  LIFETIME_DAILY_FAIR_USE_REQUESTS,
  migrateCatalogToV2,
  normalizeLicenseKey,
  OFFICIAL_PLAN_IDS,
  ONE_KEY_ONE_DEVICE_LIMIT,
  PREMIUM_FEATURES_PACKAGE_ID,
  sanitizeDeviceHash,
  sanitizeHexColor,
  SUBSCRIPTION_CATALOG_VERSION,
  SUPER_ADMIN_EMAIL,
  validatePaymentSettingsUpdate,
  validatePlanPriceUpdate,
  validatePremiumPackageConfig,
  verifyPaymentOrderPrice,
  verifyPremiumPackageOrderPrice,
} from '../src/utils/licenseLogic';

const DATA_DIR = path.join(process.cwd(), '.roshni-data');
const DB_FILE = path.join(DATA_DIR, 'license-db.json');
const AUDIT_LOG_FILE = path.join(DATA_DIR, 'audit-logs.jsonl');
const SECRET_FILE = path.join(DATA_DIR, 'hmac-secret.key');
const SID_COOKIE = 'roshni_sid';

// Per-key in-memory lock to guarantee atomic single-device activation (blocks simultaneous race attempts)
const activatingKeysInFlight = new Set<string>();

interface DailyUsageBucket {
  dateKey: string;
  voiceSeconds: number;
  textSeconds: number;
  lifetimeRequestsToday: number;
  lastHeartbeatAt: number;
  updatedAt: string;
}

interface KnownUserProfile {
  subjectKey: string;
  uid: string;
  deviceHash: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  updatedAt: string;
}

interface PersistedDb {
  catalogVersion: number;
  plans: SubscriptionPlan[];
  premiumPackage: PremiumFeaturesConfig;
  branding: BrandingConfig;
  paymentSettings: PaymentSettingsConfig;
  licenses: Record<string, LicenseRecord>;
  payments: PaymentVerificationRequest[];
  activations: ActivationHistoryEntry[];
  usageBySubject: Record<string, DailyUsageBucket>;
  activeKeyBySubject: Record<string, string>;
  subscriptionsBySubject: Record<string, UserSubscriptionRecord>;
  premiumAccessBySubject: Record<string, UserPremiumAccessRecord>;
  knownUsers: Record<string, KnownUserProfile>;
  adminEmails: string[];
  adminUids: string[];
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadOrCreateHmacSecret(): string {
  if (process.env.ROSHNI_HMAC_SECRET && process.env.ROSHNI_HMAC_SECRET.length >= 16) {
    return process.env.ROSHNI_HMAC_SECRET;
  }
  ensureDataDir();
  if (fs.existsSync(SECRET_FILE)) {
    const existing = fs.readFileSync(SECRET_FILE, 'utf-8').trim();
    if (existing.length >= 32) return existing;
  }
  const fresh = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, fresh, { mode: 0o600 });
  return fresh;
}

const HMAC_SECRET = loadOrCreateHmacSecret();

function getFirebaseProjectId(): string {
  try {
    const cfgPath = path.join(process.cwd(), 'firebase-applet-config.json');
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string };
    if (raw.projectId) return raw.projectId;
  } catch {
    // ignore
  }
  return 'gen-lang-client-0825023916';
}

const FIREBASE_PROJECT_ID = getFirebaseProjectId();
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

function createInitialDb(): PersistedDb {
  return {
    catalogVersion: SUBSCRIPTION_CATALOG_VERSION,
    plans: DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({ ...p })),
    premiumPackage: { ...DEFAULT_PREMIUM_PACKAGE },
    branding: { ...DEFAULT_BRANDING },
    paymentSettings: { ...DEFAULT_PAYMENT_SETTINGS },
    licenses: {},
    payments: [],
    activations: [],
    usageBySubject: {},
    activeKeyBySubject: {},
    subscriptionsBySubject: {},
    premiumAccessBySubject: {},
    knownUsers: {},
    adminEmails: [BOOTSTRAP_ADMIN_EMAIL.toLowerCase()],
    adminUids: [],
  };
}

let dbCache: PersistedDb | null = null;

function loadDb(): PersistedDb {
  if (dbCache) return dbCache;
  ensureDataDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')) as Partial<PersistedDb>;
      const initial = createInitialDb();
      const migratedPlans = migrateCatalogToV2(parsed.plans, parsed.catalogVersion);
      const singleAdminList = [SUPER_ADMIN_EMAIL.toLowerCase()];
      const brandingLogoNeedsMigration = Boolean(
        parsed.branding &&
          (!parsed.branding.logoUrl?.trim() ||
            parsed.branding.logoUrl.includes('0822a864.png') ||
            parsed.branding.logoUrl.includes('file_0000000021e082118a132b68ad36aef7_8dcab798.png'))
      );
      const needsMigrationSave =
        parsed.catalogVersion !== SUBSCRIPTION_CATALOG_VERSION ||
        JSON.stringify(parsed.plans || []) !== JSON.stringify(migratedPlans) ||
        !parsed.premiumPackage ||
        !parsed.paymentSettings ||
        !parsed.subscriptionsBySubject ||
        !parsed.premiumAccessBySubject ||
        !parsed.knownUsers ||
        brandingLogoNeedsMigration ||
        JSON.stringify(parsed.adminEmails || []) !== JSON.stringify(singleAdminList) ||
        (Array.isArray(parsed.adminUids) && parsed.adminUids.length > 0);

      const premiumPkg: PremiumFeaturesConfig =
        parsed.premiumPackage && typeof parsed.premiumPackage === 'object'
          ? {
              id: PREMIUM_FEATURES_PACKAGE_ID,
              name: String(parsed.premiumPackage.name || DEFAULT_PREMIUM_PACKAGE.name),
              priceNpr:
                typeof parsed.premiumPackage.priceNpr === 'number' &&
                Number.isFinite(parsed.premiumPackage.priceNpr) &&
                parsed.premiumPackage.priceNpr > 0
                  ? Math.round(parsed.premiumPackage.priceNpr)
                  : null,
              isEnabled:
                typeof parsed.premiumPackage.priceNpr === 'number' &&
                parsed.premiumPackage.priceNpr > 0 &&
                Boolean(parsed.premiumPackage.isEnabled),
              description: String(
                parsed.premiumPackage.description || DEFAULT_PREMIUM_PACKAGE.description
              ),
              updatedAt: String(parsed.premiumPackage.updatedAt || initial.premiumPackage.updatedAt),
            }
          : { ...DEFAULT_PREMIUM_PACKAGE };

      const normalizedPayments: PaymentVerificationRequest[] = Array.isArray(parsed.payments)
        ? parsed.payments.map((p) => ({
            ...p,
            purchaseType: p.purchaseType === 'premium_features' ? 'premium_features' : 'subscription',
          }))
        : [];

      const rawLicenses =
        parsed.licenses && typeof parsed.licenses === 'object' ? parsed.licenses : {};
      const normalizedLicenses: Record<string, LicenseRecord> = {};
      for (const [k, lic] of Object.entries(rawLicenses)) {
        normalizedLicenses[k] = {
          ...lic,
          maxDevices: ONE_KEY_ONE_DEVICE_LIMIT,
          ownerEmail: typeof lic.ownerEmail === 'string' ? lic.ownerEmail : '',
        };
      }

      const paymentSettings: PaymentSettingsConfig =
        parsed.paymentSettings && typeof parsed.paymentSettings === 'object'
          ? {
              ...initial.paymentSettings,
              ...parsed.paymentSettings,
              qrImageUrl:
                typeof parsed.paymentSettings.qrImageUrl === 'string' &&
                parsed.paymentSettings.qrImageUrl.trim()
                  ? parsed.paymentSettings.qrImageUrl.trim()
                  : initial.paymentSettings.qrImageUrl,
            }
          : { ...DEFAULT_PAYMENT_SETTINGS };

      dbCache = {
        catalogVersion: SUBSCRIPTION_CATALOG_VERSION,
        plans: migratedPlans,
        premiumPackage: premiumPkg,
        branding: parsed.branding
          ? {
              ...initial.branding,
              ...parsed.branding,
              logoUrl:
                !parsed.branding.logoUrl?.trim() ||
                parsed.branding.logoUrl.includes('0822a864.png') ||
                parsed.branding.logoUrl.includes('file_0000000021e082118a132b68ad36aef7_8dcab798.png')
                  ? initial.branding.logoUrl
                  : parsed.branding.logoUrl,
            }
          : initial.branding,
        paymentSettings,
        licenses: normalizedLicenses,
        payments: normalizedPayments,
        activations: Array.isArray(parsed.activations) ? parsed.activations : [],
        usageBySubject: parsed.usageBySubject && typeof parsed.usageBySubject === 'object' ? parsed.usageBySubject : {},
        activeKeyBySubject:
          parsed.activeKeyBySubject && typeof parsed.activeKeyBySubject === 'object' ? parsed.activeKeyBySubject : {},
        subscriptionsBySubject:
          parsed.subscriptionsBySubject && typeof parsed.subscriptionsBySubject === 'object'
            ? parsed.subscriptionsBySubject
            : {},
        premiumAccessBySubject:
          parsed.premiumAccessBySubject && typeof parsed.premiumAccessBySubject === 'object'
            ? parsed.premiumAccessBySubject
            : {},
        knownUsers:
          parsed.knownUsers && typeof parsed.knownUsers === 'object' ? parsed.knownUsers : {},
        adminEmails: [SUPER_ADMIN_EMAIL.toLowerCase()],
        adminUids: [],
      };

      if (needsMigrationSave) {
        saveDb(dbCache);
      }
      return dbCache;
    } catch {
      // fall through to fresh db
    }
  }
  dbCache = createInitialDb();
  saveDb(dbCache);
  return dbCache;
}

function saveDb(db: PersistedDb): void {
  ensureDataDir();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

/**
 * Append-only immutable audit log writer. Never truncates or deletes existing entries,
 * and appends each record to `.roshni-data/audit-logs.jsonl`.
 */
function appendImmutableAuditLog(
  db: PersistedDb,
  params: Omit<ActivationHistoryEntry, 'id' | 'createdAt'> & { createdAt?: string }
): ActivationHistoryEntry {
  const entry: ActivationHistoryEntry = {
    id: `act_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    licenseKey: params.licenseKey,
    deviceHash: params.deviceHash || '',
    customerName: params.customerName || 'System',
    action: params.action,
    detail: params.detail || '',
    actorUid: params.actorUid || '',
    actorEmail: params.actorEmail || '',
    targetType: params.targetType || 'license',
    accountUid: params.accountUid || '',
    accountEmail: params.accountEmail || '',
    createdAt: params.createdAt || new Date().toISOString(),
  };
  db.activations.unshift(entry);
  try {
    ensureDataDir();
    fs.appendFileSync(AUDIT_LOG_FILE, `${JSON.stringify(entry)}\n`, 'utf-8');
  } catch {
    // ignore append errors if filesystem is restricted
  }
  return entry;
}

function revokeSubscriptionsLinkedToKey(db: PersistedDb, licenseKey: string, nextStatus: 'revoked' | 'expired' = 'revoked'): void {
  const nowIso = new Date().toISOString();
  for (const [subKey, boundKey] of Object.entries(db.activeKeyBySubject)) {
    if (boundKey === licenseKey) {
      delete db.activeKeyBySubject[subKey];
    }
  }
  for (const [subKey, sub] of Object.entries(db.subscriptionsBySubject)) {
    if (sub && sub.licenseKey === licenseKey) {
      db.subscriptionsBySubject[subKey] = {
        ...sub,
        status: nextStatus,
        updatedAt: nowIso,
      };
    }
  }
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

export async function verifyFirebaseBearerToken(req: Request): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || token.split('.').length !== 3) return null;

  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
      audience: FIREBASE_PROJECT_ID,
    });
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    const email = typeof payload.email === 'string' ? payload.email : '';
    const emailVerified = payload.email_verified === true;
    const name = typeof payload.name === 'string' ? payload.name : email || 'User';
    if (!uid) return null;
    return { uid, email, emailVerified, name };
  } catch {
    return null;
  }
}

export function isVerifiedAdmin(user: VerifiedFirebaseUser | null): boolean {
  return isSingleSuperAdmin(user);
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    const v = decodeURIComponent(part.slice(eq + 1).trim());
    out[k] = v;
  }
  return out;
}

function signSid(rawSid: string): string {
  const sig = crypto.createHmac('sha256', HMAC_SECRET).update(rawSid).digest('hex').slice(0, 24);
  return `${rawSid}.${sig}`;
}

function verifySidCookie(signed: string | undefined): string | null {
  if (!signed) return null;
  const dot = signed.lastIndexOf('.');
  if (dot <= 0) return null;
  const rawSid = signed.slice(0, dot);
  const expected = signSid(rawSid);
  if (signed.length !== expected.length) return null;
  try {
    const a = Buffer.from(signed);
    const b = Buffer.from(expected);
    return crypto.timingSafeEqual(a, b) ? rawSid : null;
  } catch {
    return null;
  }
}

function extractClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const firstIp = raw ? raw.split(',')[0].trim() : req.socket.remoteAddress || '127.0.0.1';
  return firstIp.replace(/^::ffff:/, '');
}

function hashValue(val: string): string {
  return crypto.createHmac('sha256', HMAC_SECRET).update(val).digest('hex').slice(0, 24);
}

export interface RequestIdentity {
  user: VerifiedFirebaseUser | null;
  deviceHash: string;
  deviceLabel: string;
  sid: string;
  ipHash: string;
  subjectKeys: string[];
  canonicalKey: string;
  isAdmin: boolean;
}

export async function resolveRequestIdentity(req: Request, res?: Response): Promise<RequestIdentity> {
  const user = await verifyFirebaseBearerToken(req);
  const headerDev = sanitizeDeviceHash(String(req.headers['x-roshni-device'] || ''));
  const deviceLabel = String(req.headers['x-roshni-device-label'] || 'ROSHNI Device')
    .trim()
    .slice(0, 80);

  const cookies = parseCookies(req.headers.cookie);
  let sid = verifySidCookie(cookies[SID_COOKIE]);
  if (!sid) {
    sid = `sid_${crypto.randomBytes(12).toString('hex')}`;
    if (res && !res.headersSent) {
      res.setHeader(
        'Set-Cookie',
        `${SID_COOKIE}=${encodeURIComponent(signSid(sid))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${365 * 24 * 3600}`
      );
    }
  }

  const ipHash = hashValue(extractClientIp(req));
  const deviceHash = headerDev || `dev_${sid.slice(4, 24)}`;

  const subjectKeys = [
    `dev:${deviceHash}`,
    `sid:${sid}`,
    `ip:${ipHash}`,
  ];
  if (user?.uid) {
    subjectKeys.unshift(`uid:${user.uid}`);
  }
  const canonicalKey = user?.uid ? `uid:${user.uid}` : `dev:${deviceHash}`;

  return {
    user,
    deviceHash,
    deviceLabel,
    sid,
    ipHash,
    subjectKeys,
    canonicalKey,
    isAdmin: isVerifiedAdmin(user),
  };
}

function recordKnownUser(db: PersistedDb, identity: RequestIdentity, extra?: { name?: string; phone?: string }) {
  const key = identity.canonicalKey;
  const existing = db.knownUsers[key];
  const nowIso = new Date().toISOString();
  const nextName = extra?.name?.trim() || existing?.customerName || identity.user?.name || identity.deviceLabel || 'Guest User';
  const nextEmail = identity.user?.email || existing?.customerEmail || '';
  const nextPhone = extra?.phone?.trim() || existing?.customerPhone || '';

  const changed =
    !existing ||
    existing.customerName !== nextName ||
    existing.customerEmail !== nextEmail ||
    existing.customerPhone !== nextPhone ||
    existing.deviceHash !== identity.deviceHash;

  db.knownUsers[key] = {
    subjectKey: key,
    uid: identity.user?.uid || existing?.uid || '',
    deviceHash: identity.deviceHash,
    customerName: nextName,
    customerEmail: nextEmail,
    customerPhone: nextPhone,
    updatedAt: nowIso,
  };
  if (changed) {
    saveDb(db);
  }
}

function getMergedDailyUsage(db: PersistedDb, identity: RequestIdentity, dateKey: string): DailyUsageBucket {
  let maxVoice = 0;
  let maxText = 0;
  let maxLifeReqs = 0;
  let latestHeartbeat = 0;

  for (const key of identity.subjectKeys) {
    const bucket = db.usageBySubject[key];
    if (bucket && bucket.dateKey === dateKey) {
      maxVoice = Math.max(maxVoice, bucket.voiceSeconds || 0);
      maxText = Math.max(maxText, bucket.textSeconds || 0);
      maxLifeReqs = Math.max(maxLifeReqs, bucket.lifetimeRequestsToday || 0);
      latestHeartbeat = Math.max(latestHeartbeat, bucket.lastHeartbeatAt || 0);
    }
  }

  return {
    dateKey,
    voiceSeconds: maxVoice,
    textSeconds: maxText,
    lifetimeRequestsToday: maxLifeReqs,
    lastHeartbeatAt: latestHeartbeat,
    updatedAt: new Date().toISOString(),
  };
}

function writeMergedDailyUsage(db: PersistedDb, identity: RequestIdentity, bucket: DailyUsageBucket) {
  for (const key of identity.subjectKeys) {
    db.usageBySubject[key] = { ...bucket };
  }
}

function getLookupSubjectKeys(identity: RequestIdentity): string[] {
  const keys: string[] = [];
  if (identity.user?.uid) keys.push(`uid:${identity.user.uid}`);
  keys.push(`dev:${identity.deviceHash}`);
  return keys;
}

function findSubscriptionRecordForIdentity(
  db: PersistedDb,
  identity: RequestIdentity
): UserSubscriptionRecord | null {
  const keys = getLookupSubjectKeys(identity);
  const callerUid = identity.user?.uid || '';
  for (const k of keys) {
    const rec = db.subscriptionsBySubject[k];
    if (!rec) continue;

    // Strict One Key = One Device & Account enforcement:
    // A subscription bound to a license key or specific device cannot be used on a different device or different Google account
    if (rec.deviceHash && rec.deviceHash !== identity.deviceHash) {
      continue;
    }
    if (rec.uid && callerUid && rec.uid !== callerUid) {
      continue;
    }
    if (rec.licenseKey) {
      const linkedLic = db.licenses[rec.licenseKey];
      if (linkedLic) {
        const evalRes = evaluateLicenseForDevice(linkedLic, identity.deviceHash, Date.now(), callerUid);
        const boundHere = linkedLic.boundDevices.some((d) => d.deviceHash === identity.deviceHash);
        if (!evalRes.valid || linkedLic.status !== 'active' || (linkedLic.boundDevices.length > 0 && !boundHere)) {
          if (rec.status === 'active') {
            rec.status = linkedLic.status === 'revoked' ? 'revoked' : 'expired';
            rec.updatedAt = new Date().toISOString();
            saveDb(db);
          }
          continue;
        }
      }
    }

    // Enforce automatic expiration
    if (rec.status === 'active' && isSubscriptionExpired(rec)) {
      rec.status = 'expired';
      rec.updatedAt = new Date().toISOString();
      saveDb(db);
    }
    return rec;
  }
  return null;
}

function findActiveLicenseForIdentity(db: PersistedDb, identity: RequestIdentity): {
  license: LicenseRecord | null;
  expiredOrRevokedLicense?: LicenseRecord | null;
  invalidReason?: string;
} {
  const candidateKeys = new Set<string>();
  for (const sk of getLookupSubjectKeys(identity)) {
    const k = db.activeKeyBySubject[sk];
    if (k) candidateKeys.add(k);
  }
  for (const lic of Object.values(db.licenses)) {
    if (
      lic.boundDevices.some((d) => d.deviceHash === identity.deviceHash) ||
      (identity.user?.uid && lic.ownerUid === identity.user.uid)
    ) {
      candidateKeys.add(lic.key);
    }
  }

  let lastInvalidMessage: string | undefined;
  let lastBadLic: LicenseRecord | null = null;
  const nowMs = Date.now();
  const callerUid = identity.user?.uid || '';

  for (const key of candidateKeys) {
    const lic = db.licenses[key];
    if (!lic) continue;

    // Auto-expire license records past expiresAtIso
    if (
      lic.status === 'active' &&
      !lic.isLifetime &&
      lic.expiresAtIso &&
      Number.isFinite(Date.parse(lic.expiresAtIso)) &&
      nowMs > Date.parse(lic.expiresAtIso)
    ) {
      lic.status = 'expired';
      lic.updatedAt = new Date().toISOString();
      saveDb(db);
    }

    const evalRes = evaluateLicenseForDevice(lic, identity.deviceHash, nowMs, callerUid);
    if (evalRes.valid) {
      // Strictly bind to the single first registered device
      const bound = lic.boundDevices.slice(0, 1).some((d) => d.deviceHash === identity.deviceHash);
      if (bound) {
        return { license: lic };
      }
      lastInvalidMessage = 'Device removed by Super Admin or not bound to this device.';
      lastBadLic = lic;
    } else {
      lastInvalidMessage = evalRes.message;
      lastBadLic = lic;
    }
  }

  return { license: null, expiredOrRevokedLicense: lastBadLic, invalidReason: lastInvalidMessage };
}

function findPremiumAccessForIdentity(
  db: PersistedDb,
  identity: RequestIdentity
): UserPremiumAccessRecord | null {
  for (const k of getLookupSubjectKeys(identity)) {
    const rec = db.premiumAccessBySubject[k];
    if (rec) return rec;
  }
  return null;
}

export function hasActiveSubscriptionForIdentity(identity: RequestIdentity): boolean {
  const db = loadDb();
  const { license } = findActiveLicenseForIdentity(db, identity);
  const subRecord = findSubscriptionRecordForIdentity(db, identity);
  const activeSubValid = Boolean(
    subRecord && subRecord.status === 'active' && !isSubscriptionExpired(subRecord)
  );
  return Boolean(license || activeSubValid);
}

export function requireActiveSubscriptionOrReject(
  identity: RequestIdentity,
  res: Response
): boolean {
  if (hasActiveSubscriptionForIdentity(identity)) {
    return true;
  }
  res.status(403).json({
    code: 'SUBSCRIPTION_REQUIRED',
    error:
      'Active Subscription Plan required (NPR 111–9,631). Free daily 10-minute trial includes Voice Command & Chat only.',
  });
  return false;
}

function hasFullLicenseKeyAccess(db: PersistedDb, identity: RequestIdentity): boolean {
  const { license } = findActiveLicenseForIdentity(db, identity);
  const subRec = findSubscriptionRecordForIdentity(db, identity);
  return hasLicenseKeyFullUnlock({
    license,
    subscription: subRec,
  });
}

export function hasPremiumFeaturesAccess(identity: RequestIdentity): boolean {
  if (hasActiveSubscriptionForIdentity(identity)) return true;
  const db = loadDb();
  const rec = findPremiumAccessForIdentity(db, identity);
  return Boolean(rec?.hasAccess);
}

export function requirePremiumFeaturesOrReject(
  identity: RequestIdentity,
  res: Response
): boolean {
  if (hasPremiumFeaturesAccess(identity)) {
    return true;
  }
  res.status(403).json({
    code: 'PREMIUM_FEATURES_LOCKED',
    error:
      'Active Subscription Plan or License Key required to unlock all 18 Creation Studios.',
  });
  return false;
}

function getPaymentsForIdentity(db: PersistedDb, identity: RequestIdentity): PaymentVerificationRequest[] {
  return db.payments.filter(
    (p) =>
      p.deviceHash === identity.deviceHash ||
      (identity.user?.uid && p.uid === identity.user.uid)
  );
}

export function computeEntitlementState(identity: RequestIdentity): EntitlementState {
  const db = loadDb();
  const dateKey = getKathmanduDateKey();
  const mergedUsage = getMergedDailyUsage(db, identity, dateKey);
  const trial = computeTrialStatus(mergedUsage, DAILY_FREE_TRIAL_SECONDS);

  const { license, expiredOrRevokedLicense, invalidReason } = findActiveLicenseForIdentity(db, identity);
  const subRecord = findSubscriptionRecordForIdentity(db, identity);
  const premRecord = findPremiumAccessForIdentity(db, identity);
  const myPayments = getPaymentsForIdentity(db, identity);
  const pendingSubPay = myPayments.find((p) => p.status === 'pending' && p.purchaseType !== 'premium_features');
  const pendingPremPay = myPayments.find((p) => p.status === 'pending' && p.purchaseType === 'premium_features');

  const activeSubValid = Boolean(subRecord && subRecord.status === 'active' && !isSubscriptionExpired(subRecord));
  const hasActiveSubscription = Boolean(license || activeSubValid);

  let canUseAi = false;
  let accessReason: EntitlementState['accessReason'] = 'free_trial';

  if (hasActiveSubscription) {
    const isLife = Boolean(license?.isLifetime ?? subRecord?.isLifetime);
    if (isLife && mergedUsage.lifetimeRequestsToday >= LIFETIME_DAILY_FAIR_USE_REQUESTS) {
      canUseAi = false;
      accessReason = 'license_invalid';
    } else {
      canUseAi = true;
      accessReason = 'licensed';
    }
  } else if (!trial.isExhausted) {
    canUseAi = true;
    accessReason = 'free_trial';
  } else {
    canUseAi = false;
    accessReason = invalidReason ? 'license_invalid' : 'trial_exhausted';
  }

  // Build Subscription Status Summary
  let subStatusSummary: EntitlementState['subscriptionStatus'];
  if (activeSubValid && subRecord) {
    subStatusSummary = {
      status: 'active',
      planId: subRecord.planId,
      planName: subRecord.planName,
      priceNpr: subRecord.priceNpr,
      activatedAtIso: subRecord.activatedAtIso,
      expiresAtIso: subRecord.expiresAtIso,
      isLifetime: subRecord.isLifetime,
      remainingDays: computeRemainingDays(subRecord.expiresAtIso, subRecord.isLifetime),
    };
  } else if (license) {
    subStatusSummary = {
      status: 'active',
      planId: license.planId,
      planName: license.planName,
      priceNpr: license.priceNpr,
      activatedAtIso: license.activatedAtIso,
      expiresAtIso: license.expiresAtIso,
      isLifetime: license.isLifetime,
      remainingDays: computeRemainingDays(license.expiresAtIso, license.isLifetime),
    };
  } else if (pendingSubPay) {
    subStatusSummary = {
      status: 'pending',
      planId: pendingSubPay.planId,
      planName: pendingSubPay.planName,
      priceNpr: pendingSubPay.amountNpr,
      activatedAtIso: '',
      expiresAtIso: '',
      isLifetime: false,
      remainingDays: null,
      pendingPaymentId: pendingSubPay.id,
    };
  } else if (subRecord && (subRecord.status === 'expired' || subRecord.status === 'revoked')) {
    subStatusSummary = {
      status: subRecord.status,
      planId: subRecord.planId,
      planName: subRecord.planName,
      priceNpr: subRecord.priceNpr,
      activatedAtIso: subRecord.activatedAtIso,
      expiresAtIso: subRecord.expiresAtIso,
      isLifetime: subRecord.isLifetime,
      remainingDays: 0,
    };
  } else if (expiredOrRevokedLicense && (expiredOrRevokedLicense.status === 'expired' || expiredOrRevokedLicense.status === 'revoked')) {
    subStatusSummary = {
      status: expiredOrRevokedLicense.status,
      planId: expiredOrRevokedLicense.planId,
      planName: expiredOrRevokedLicense.planName,
      priceNpr: expiredOrRevokedLicense.priceNpr,
      activatedAtIso: expiredOrRevokedLicense.activatedAtIso,
      expiresAtIso: expiredOrRevokedLicense.expiresAtIso,
      isLifetime: expiredOrRevokedLicense.isLifetime,
      remainingDays: 0,
    };
  } else {
    subStatusSummary = {
      status: 'not_purchased',
      planId: '',
      planName: 'None',
      priceNpr: 0,
      activatedAtIso: '',
      expiresAtIso: '',
      isLifetime: false,
      remainingDays: null,
    };
  }

  // 18 Creation Studios Access Status (included automatically with ANY active Subscription Plan OR License Key)
  const fullLicenseUnlocked = hasFullLicenseKeyAccess(db, identity);
  let premiumStatusSummary: EntitlementState['premiumFeaturesStatus'];
  if (hasActiveSubscription) {
    premiumStatusSummary = {
      hasAccess: true,
      purchaseStatus: fullLicenseUnlocked ? 'granted_by_admin' : 'approved',
      pricePaidNpr: subRecord?.priceNpr ?? license?.priceNpr ?? premRecord?.pricePaidNpr ?? null,
      unlockedAtIso:
        subRecord?.activatedAtIso || license?.activatedAtIso || premRecord?.unlockedAtIso || '',
    };
  } else if (premRecord?.hasAccess) {
    premiumStatusSummary = {
      hasAccess: true,
      purchaseStatus: premRecord.purchaseStatus,
      pricePaidNpr: premRecord.pricePaidNpr,
      unlockedAtIso: premRecord.unlockedAtIso,
    };
  } else if (pendingPremPay) {
    premiumStatusSummary = {
      hasAccess: false,
      purchaseStatus: 'pending',
      pricePaidNpr: pendingPremPay.amountNpr,
      unlockedAtIso: '',
      pendingPaymentId: pendingPremPay.id,
    };
  } else if (premRecord && premRecord.purchaseStatus === 'revoked') {
    premiumStatusSummary = {
      hasAccess: false,
      purchaseStatus: 'revoked',
      pricePaidNpr: premRecord.pricePaidNpr,
      unlockedAtIso: '',
    };
  } else {
    premiumStatusSummary = {
      hasAccess: false,
      purchaseStatus: 'not_purchased',
      pricePaidNpr: null,
      unlockedAtIso: '',
    };
  }

  const hasPremiumFeaturesAccessFlag = premiumStatusSummary.hasAccess;

  const activeLicenseDto: EntitlementState['activeLicense'] = license
    ? {
        key: license.key,
        planId: license.planId,
        planName: license.planName,
        status: license.status,
        isLifetime: license.isLifetime,
        expiresAtIso: license.expiresAtIso,
        maxDevices: license.maxDevices,
        boundDevicesCount: license.boundDevices.length,
      }
    : activeSubValid && subRecord
    ? {
        key: subRecord.licenseKey || `SUB-${subRecord.planId.toUpperCase()}`,
        planId: subRecord.planId,
        planName: subRecord.planName,
        status: 'active',
        isLifetime: subRecord.isLifetime,
        expiresAtIso: subRecord.expiresAtIso,
        maxDevices: 1,
        boundDevicesCount: 1,
      }
    : null;

  return {
    canUseAi,
    accessReason,
    hasActiveSubscription,
    deviceHash: identity.deviceHash,
    trial,
    subscriptionStatus: subStatusSummary,
    premiumFeaturesStatus: premiumStatusSummary,
    hasPremiumFeaturesAccess: hasPremiumFeaturesAccessFlag,
    activeLicense: activeLicenseDto,
    plans: db.plans.filter((p) => p.isActive),
    premiumPackage: db.premiumPackage,
    branding: db.branding,
    paymentSettings: db.paymentSettings,
    isAdmin: identity.isAdmin,
    role: identity.isAdmin ? 'super_admin' : 'user',
  };
}

export function consumeAiUsageOrReject(
  identity: RequestIdentity,
  mode: 'voice' | 'text',
  incrementSeconds: number
): { allowed: boolean; statusCode: number; error?: string; entitlement: EntitlementState } {
  const db = loadDb();
  const dateKey = getKathmanduDateKey();
  const bucket = getMergedDailyUsage(db, identity, dateKey);
  const { license, invalidReason } = findActiveLicenseForIdentity(db, identity);
  const subRecord = findSubscriptionRecordForIdentity(db, identity);
  const activeSubValid = Boolean(subRecord && subRecord.status === 'active' && !isSubscriptionExpired(subRecord));

  if (license || activeSubValid) {
    const isLife = Boolean(license?.isLifetime ?? subRecord?.isLifetime);
    if (isLife && bucket.lifetimeRequestsToday >= LIFETIME_DAILY_FAIR_USE_REQUESTS) {
      return {
        allowed: false,
        statusCode: 429,
        error: 'Lifetime fair-use daily API quota reached. Resets tomorrow.',
        entitlement: computeEntitlementState(identity),
      };
    }
    bucket.lifetimeRequestsToday += 1;
    bucket.updatedAt = new Date().toISOString();
    writeMergedDailyUsage(db, identity, bucket);
    saveDb(db);
    return { allowed: true, statusCode: 200, entitlement: computeEntitlementState(identity) };
  }

  const trial = computeTrialStatus(bucket, DAILY_FREE_TRIAL_SECONDS);
  if (trial.isExhausted) {
    return {
      allowed: false,
      statusCode: 402,
      error:
        invalidReason ||
        'Daily 10-minute free trial finished (Voice + Text shared limit). Activate a Subscription Plan to continue.',
      entitlement: computeEntitlementState(identity),
    };
  }

  const safeDelta = Math.max(1, Math.min(30, Math.floor(incrementSeconds)));
  const remaining = DAILY_FREE_TRIAL_SECONDS - (bucket.voiceSeconds + bucket.textSeconds);
  const applied = Math.min(remaining, safeDelta);
  if (mode === 'voice') {
    bucket.voiceSeconds += applied;
  } else {
    bucket.textSeconds += applied;
  }
  bucket.lastHeartbeatAt = Date.now();
  bucket.updatedAt = new Date().toISOString();
  writeMergedDailyUsage(db, identity, bucket);
  saveDb(db);

  return {
    allowed: true,
    statusCode: 200,
    entitlement: computeEntitlementState(identity),
  };
}

function buildAdminUserList(db: PersistedDb): UserSummaryRecord[] {
  const keys = new Set<string>([
    ...Object.keys(db.knownUsers),
    ...Object.keys(db.subscriptionsBySubject),
    ...Object.keys(db.premiumAccessBySubject),
  ]);

  const nowMs = Date.now();
  const list: UserSummaryRecord[] = [];

  for (const subjectKey of keys) {
    const profile = db.knownUsers[subjectKey];
    const sub = db.subscriptionsBySubject[subjectKey];
    const prem = db.premiumAccessBySubject[subjectKey];

    let subStatus: SubscriptionAccessStatus = sub?.status || 'not_purchased';
    if (sub && sub.status === 'active' && isSubscriptionExpired(sub, nowMs)) {
      subStatus = 'expired';
      sub.status = 'expired';
    }

    const updatedAt = [profile?.updatedAt, sub?.updatedAt, prem?.updatedAt]
      .filter(Boolean)
      .sort()
      .reverse()[0] || new Date(0).toISOString();

    list.push({
      subjectKey,
      uid: profile?.uid || sub?.uid || prem?.uid || '',
      deviceHash: profile?.deviceHash || sub?.deviceHash || prem?.deviceHash || '',
      customerName:
        profile?.customerName || sub?.customerName || prem?.customerName || 'BHAPUMA User',
      customerEmail: profile?.customerEmail || sub?.customerEmail || prem?.customerEmail || '',
      customerPhone: profile?.customerPhone || sub?.customerPhone || prem?.customerPhone || '',
      subscription: sub
        ? {
            planId: sub.planId,
            planName: sub.planName,
            priceNpr: sub.priceNpr,
            status: subStatus,
            activatedAtIso: sub.activatedAtIso,
            expiresAtIso: sub.expiresAtIso,
            isLifetime: sub.isLifetime,
            remainingDays:
              subStatus === 'active'
                ? computeRemainingDays(sub.expiresAtIso, sub.isLifetime, nowMs)
                : 0,
            licenseKey: sub.licenseKey,
          }
        : {
            planId: '',
            planName: 'None',
            priceNpr: 0,
            status: 'not_purchased',
            activatedAtIso: '',
            expiresAtIso: '',
            isLifetime: false,
            remainingDays: null,
          },
      premiumFeatures: prem
        ? {
            hasAccess: prem.hasAccess,
            purchaseStatus: prem.purchaseStatus,
            pricePaidNpr: prem.pricePaidNpr,
            unlockedAtIso: prem.unlockedAtIso,
          }
        : {
            hasAccess: false,
            purchaseStatus: 'not_purchased',
            pricePaidNpr: null,
            unlockedAtIso: '',
          },
      updatedAt,
    });
  }

  return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function applyCanonicalSubscription(params: {
  db: PersistedDb;
  targetKeys: string[];
  uid: string;
  deviceHash: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  plan: Pick<SubscriptionPlan, 'id' | 'name' | 'priceNpr' | 'durationDays' | 'isLifetime'>;
  paidAmountNpr: number;
  source: 'payment' | 'license_key' | 'admin_manual';
  licenseKey?: string;
}): UserSubscriptionRecord {
  const { db, targetKeys } = params;
  const existing =
    targetKeys.map((k) => db.subscriptionsBySubject[k]).find(Boolean) || null;
  const nowMs = Date.now();
  const transition = computeSubscriptionTransition({
    existing,
    nextPlan: params.plan,
    nowMs,
  });

  // Revoke/supersede any older bound subscription keys on these keys so user never holds multiple active subscriptions
  for (const lic of Object.values(db.licenses)) {
    if (
      lic.key !== params.licenseKey &&
      lic.status === 'active' &&
      ((params.uid && lic.ownerUid === params.uid) ||
        (params.deviceHash && lic.boundDevices.some((d) => d.deviceHash === params.deviceHash)))
    ) {
      lic.status = 'expired';
      lic.updatedAt = new Date(nowMs).toISOString();
    }
  }

  const record: UserSubscriptionRecord = {
    subjectKey: targetKeys[0],
    uid: params.uid,
    deviceHash: params.deviceHash,
    customerName: params.customerName,
    customerEmail: params.customerEmail,
    customerPhone: params.customerPhone,
    planId: params.plan.id,
    planName: params.plan.name,
    priceNpr: params.paidAmountNpr,
    durationDays: params.plan.durationDays,
    isLifetime: transition.isLifetime,
    status: 'active',
    activatedAtIso: transition.activatedAtIso,
    expiresAtIso: transition.expiresAtIso,
    source: params.source,
    licenseKey: params.licenseKey,
    updatedAt: new Date(nowMs).toISOString(),
  };

  for (const k of targetKeys) {
    if (k) {
      db.subscriptionsBySubject[k] = { ...record, subjectKey: k };
      if (params.licenseKey) {
        db.activeKeyBySubject[k] = params.licenseKey;
      }
    }
  }

  return record;
}

export function registerLicenseRoutes(app: import('express').Express) {
  app.get('/api/branding', (_req, res) => {
    const db = loadDb();
    res.json({ branding: db.branding });
  });

  app.get('/api/payment-settings', (_req, res) => {
    const db = loadDb();
    res.json({ paymentSettings: db.paymentSettings });
  });

  app.get('/api/plans', (_req, res) => {
    const db = loadDb();
    res.json({
      plans: db.plans.filter((p) => p.isActive),
      premiumPackage: db.premiumPackage,
    });
  });

  app.get('/api/entitlement', async (req, res) => {
    const identity = await resolveRequestIdentity(req, res);
    const db = loadDb();
    recordKnownUser(db, identity);
    res.json(computeEntitlementState(identity));
  });

  app.post('/api/license/usage/heartbeat', async (req, res) => {
    const identity = await resolveRequestIdentity(req, res);
    const mode = req.body?.mode === 'text' ? 'text' : 'voice';
    const rawDelta = Number(req.body?.deltaSeconds ?? 10);
    const safeDelta = Number.isFinite(rawDelta) ? Math.max(1, Math.min(20, Math.floor(rawDelta))) : 10;

    const db = loadDb();
    const { license } = findActiveLicenseForIdentity(db, identity);
    const subRecord = findSubscriptionRecordForIdentity(db, identity);
    if (license || (subRecord && subRecord.status === 'active' && !isSubscriptionExpired(subRecord))) {
      res.json(computeEntitlementState(identity));
      return;
    }

    const result = consumeAiUsageOrReject(identity, mode, safeDelta);
    res.status(result.allowed ? 200 : result.statusCode).json(result.entitlement);
  });

  // Activate Subscription License Key — strictly enforces ONE KEY = ONE DEVICE + PERMANENT ACCOUNT BINDING
  app.post('/api/license/activate', async (req, res) => {
    const identity = await resolveRequestIdentity(req, res);
    const rawKey = String(req.body?.key || '');
    const key = normalizeLicenseKey(rawKey);
    const customerName = String(req.body?.customerName || '').trim().slice(0, 100);
    const customerPhone = String(req.body?.customerPhone || '').trim().slice(0, 32);
    const deviceLabel = String(req.body?.deviceLabel || identity.deviceLabel || 'Device')
      .trim()
      .slice(0, 100);

    if (!key || key.length < 8) {
      res.status(400).json({ error: 'Please enter a valid License Key.' });
      return;
    }

    // Prevent simultaneous concurrent activation across multiple devices
    if (activatingKeysInFlight.has(key)) {
      res.status(409).json({
        error: 'Concurrent activation blocked. This key can only be activated on one device at a time.',
      });
      return;
    }

    activatingKeysInFlight.add(key);
    try {
      const db = loadDb();
      recordKnownUser(db, identity, { name: customerName, phone: customerPhone });
      const lic = db.licenses[key];
      if (!lic) {
        res.status(404).json({ error: 'Invalid License Key. Please check the key or contact Admin.' });
        return;
      }

      // Normalize legacy keys to strictly 1 device
      lic.maxDevices = ONE_KEY_ONE_DEVICE_LIMIT;
      if (lic.boundDevices.length > ONE_KEY_ONE_DEVICE_LIMIT) {
        lic.boundDevices = lic.boundDevices.slice(0, ONE_KEY_ONE_DEVICE_LIMIT);
      }

      const callerUid = identity.user?.uid || '';
      const callerEmail = identity.user?.email || '';
      const evalRes = evaluateLicenseForDevice(lic, identity.deviceHash, Date.now(), callerUid);
      if (!evalRes.valid) {
        appendImmutableAuditLog(db, {
          licenseKey: lic.key,
          deviceHash: identity.deviceHash,
          customerName: customerName || identity.user?.name || 'Unauthorized Attempt',
          action: 'activation_rejected',
          detail: `Blocked (${evalRes.reason}): ${evalRes.message}`,
          targetType: 'license',
          accountUid: callerUid,
          accountEmail: callerEmail,
        });
        saveDb(db);
        res.status(403).json({ error: evalRes.message, reason: evalRes.reason });
        return;
      }

      const nowIso = new Date().toISOString();
      const existingDevice = lic.boundDevices.find((d) => d.deviceHash === identity.deviceHash);
      if (existingDevice) {
        existingDevice.lastSeenAt = nowIso;
        existingDevice.deviceLabel = deviceLabel || existingDevice.deviceLabel;
      } else {
        lic.boundDevices.push({
          deviceHash: identity.deviceHash,
          deviceLabel: deviceLabel || 'BHAPUMA Device',
          boundAt: nowIso,
          lastSeenAt: nowIso,
        });
      }

      if (!lic.activatedAtIso) {
        lic.activatedAtIso = nowIso;
        lic.expiresAtIso = computeExpiryIso(Date.now(), lic.durationDays, lic.isLifetime);
      }
      lic.status = 'active';
      if (customerName && !lic.assignedToName) lic.assignedToName = customerName;
      if (customerPhone && !lic.assignedToPhone) lic.assignedToPhone = customerPhone;
      if (callerUid && !lic.ownerUid) lic.ownerUid = callerUid;
      if (callerEmail && !lic.ownerEmail) lic.ownerEmail = callerEmail;
      lic.updatedAt = nowIso;

      const targetKeys = getLookupSubjectKeys(identity);
      applyCanonicalSubscription({
        db,
        targetKeys,
        uid: callerUid,
        deviceHash: identity.deviceHash,
        customerName: lic.assignedToName || customerName || identity.user?.name || 'Subscriber',
        customerEmail: callerEmail || lic.ownerEmail || '',
        customerPhone: lic.assignedToPhone || customerPhone || '',
        plan: {
          id: lic.planId,
          name: lic.planName,
          priceNpr: lic.priceNpr,
          durationDays: lic.durationDays,
          isLifetime: lic.isLifetime,
        },
        paidAmountNpr: lic.priceNpr,
        source: 'license_key',
        licenseKey: lic.key,
      });

      appendImmutableAuditLog(db, {
        licenseKey: lic.key,
        deviceHash: identity.deviceHash,
        customerName: lic.assignedToName || customerName || callerEmail || 'Customer',
        action: 'activated',
        detail: `Permanently bound 1/1 Device (${deviceLabel}) & Account (${callerEmail || callerUid || 'Device-Bound'})`,
        targetType: 'license',
        accountUid: lic.ownerUid || callerUid,
        accountEmail: lic.ownerEmail || callerEmail,
        createdAt: nowIso,
      });

      saveDb(db);
      res.json({
        ok: true,
        message: `Activated ${lic.planName} License Key! Permanently bound to this account & device (1/1). All features are unlocked.`,
        entitlement: computeEntitlementState(identity),
      });
    } finally {
      activatingKeysInFlight.delete(key);
    }
  });

  // Submit Separate Payment Verification Request ('subscription' OR 'premium_features')
  app.post('/api/payments/request', async (req, res) => {
    const identity = await resolveRequestIdentity(req, res);
    const db = loadDb();

    const customerName = String(req.body?.customerName || '').trim().slice(0, 100);
    const phoneNumber = String(req.body?.phoneNumber || '').trim().slice(0, 32);
    const purchaseType: PurchaseType =
      req.body?.purchaseType === 'premium_features' ? 'premium_features' : 'subscription';
    const planId = String(req.body?.planId || '').trim();
    const paymentMethod = String(req.body?.paymentMethod || '').trim().slice(0, 60);
    const transactionId = String(req.body?.transactionId || '').trim().slice(0, 100);
    const screenshotDataUrl = String(req.body?.screenshotDataUrl || '').slice(0, 180000);

    recordKnownUser(db, identity, { name: customerName, phone: phoneNumber });

    if (customerName.length < 2 || phoneNumber.length < 6 || !paymentMethod || transactionId.length < 2) {
      res.status(400).json({
        error: 'Name, Phone Number, Payment Method, and Transaction ID are required.',
      });
      return;
    }

    if (hasDuplicateTransaction(db.payments, transactionId)) {
      res.status(409).json({
        error: `Duplicate Transaction ID "${transactionId}". Each payment requires a unique verified transaction reference.`,
      });
      return;
    }

    const existingPending = hasPendingPaymentForSubject(db.payments, {
      uid: identity.user?.uid,
      deviceHash: identity.deviceHash,
      purchaseType,
    });
    if (existingPending) {
      res.status(409).json({
        error: `You already have a pending ${
          purchaseType === 'premium_features' ? '18 Premium Features' : 'Subscription'
        } payment verification (${existingPending.transactionId}). Wait for Admin review.`,
      });
      return;
    }

    let resolvedPlanId = '';
    let resolvedPlanName = '';
    let authoritativeAmountNpr = 0;

    if (purchaseType === 'premium_features') {
      res.status(400).json({
        error:
          'All 18 Creation Studios are now included with every Subscription Plan and License Key — no separate purchase is required.',
      });
      return;
    } else {
      const plan = db.plans.find((p) => p.id === planId && p.isActive);
      if (!plan) {
        res.status(400).json({ error: 'Selected subscription plan is not available or has been disabled by Admin.' });
        return;
      }
      const priceCheck = verifyPaymentOrderPrice(plan, req.body?.expectedAmountNpr);
      if (!priceCheck.ok) {
        res.status(400).json({ error: priceCheck.error });
        return;
      }
      resolvedPlanId = plan.id;
      resolvedPlanName = plan.name;
      authoritativeAmountNpr = priceCheck.authoritativeAmountNpr;
    }

    const nowIso = new Date().toISOString();
    const requestRecord: PaymentVerificationRequest = {
      id: `pay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      uid: identity.user?.uid || `anon_${identity.deviceHash.slice(0, 16)}`,
      customerName,
      phoneNumber,
      deviceHash: identity.deviceHash,
      purchaseType,
      planId: resolvedPlanId,
      planName: resolvedPlanName,
      amountNpr: authoritativeAmountNpr,
      paymentMethod,
      transactionId,
      screenshotDataUrl,
      status: 'pending',
      assignedLicenseKey: '',
      adminNote: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.payments.unshift(requestRecord);
    db.payments = db.payments.slice(0, 500);
    saveDb(db);

    const whatsappUrl = buildWhatsAppPaymentUrl({
      customerName,
      phoneNumber,
      planName: resolvedPlanName,
      amountNpr: authoritativeAmountNpr,
      paymentMethod,
      transactionId,
      purchaseType,
      requestId: requestRecord.id,
    });

    res.status(201).json({
      ok: true,
      request: requestRecord,
      whatsappUrl,
      entitlement: computeEntitlementState(identity),
    });
  });

  app.get('/api/payments/my', async (req, res) => {
    const identity = await resolveRequestIdentity(req, res);
    const db = loadDb();
    const list = getPaymentsForIdentity(db, identity);
    res.json({ payments: list.slice(0, 30) });
  });

  // --- Single Super Admin Protected Middleware ---
  const requireAdmin = async (
    req: Request,
    res: Response
  ): Promise<RequestIdentity | null> => {
    const identity = await resolveRequestIdentity(req, res);
    if (!identity.user) {
      res.status(401).json({
        error: 'Sign in with the sole Super Admin Google account first.',
      });
      return null;
    }
    if (!identity.isAdmin) {
      res.status(403).json({
        error: `Access denied for ${identity.user.email || identity.user.uid}. Only BHAPUMA's sole owner Super Admin is authorized.`,
      });
      return null;
    }
    return identity;
  };

  // Explicit Single-Owner Lock: admin creation, public registration, and delegation are disabled
  const rejectAdminDelegation = async (req: Request, res: Response) => {
    const identity = await resolveRequestIdentity(req, res);
    if (!identity.user) {
      res.status(401).json({
        error: 'Authentication required. Admin registration is disabled.',
      });
      return;
    }
    res.status(403).json({
      error:
        'Single Owner Lock: Admin creation, public admin registration, and role delegation are disabled.',
    });
  };
  app.all('/api/admin/admins', rejectAdminDelegation);
  app.all('/api/admin/admins/*', rejectAdminDelegation);
  app.all('/api/admin/delegate', rejectAdminDelegation);
  app.all('/api/admin/delegate/*', rejectAdminDelegation);

  app.get('/api/admin/overview', async (req, res) => {
    const identity = await requireAdmin(req, res);
    if (!identity) return;
    const db = loadDb();
    const dateKey = getKathmanduDateKey();

    const usageRecords = Object.entries(db.usageBySubject)
      .filter(([subjectKey, bucket]) => bucket.dateKey === dateKey && !subjectKey.startsWith('ip:'))
      .map(([subjectKey, bucket]) => ({
        id: `${dateKey}_${subjectKey}`.replace(/[^a-zA-Z0-9_-]/g, '_'),
        dateKey: bucket.dateKey,
        subjectKey,
        voiceSeconds: bucket.voiceSeconds,
        textSeconds: bucket.textSeconds,
        totalSeconds: bucket.voiceSeconds + bucket.textSeconds,
        updatedAt: bucket.updatedAt,
      }));

    const users = buildAdminUserList(db);
    const revenue = computeAdminRevenue(db.payments);

    const overview: AdminOverviewData = {
      licenses: Object.values(db.licenses).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      payments: db.payments,
      activations: db.activations.slice(0, 500),
      users,
      usageRecords,
      plans: db.plans.filter((p) => p.isActive),
      allPlans: db.plans,
      premiumPackage: db.premiumPackage,
      revenue,
      branding: db.branding,
      paymentSettings: db.paymentSettings,
    };
    res.json(overview);
  });

  app.post('/api/admin/keys/generate', async (req, res) => {
    const identity = await requireAdmin(req, res);
    if (!identity) return;
    const db = loadDb();

    const quantity = Math.max(1, Math.min(20, Math.floor(Number(req.body?.quantity ?? 1))));
    const requestedMaxDevices = Number(req.body?.maxDevices ?? ONE_KEY_ONE_DEVICE_LIMIT);
    if (Number.isFinite(requestedMaxDevices) && requestedMaxDevices > ONE_KEY_ONE_DEVICE_LIMIT) {
      res.status(400).json({
        error: 'Security Policy: One Key = One Device only. Multi-device keys are disabled.',
      });
      return;
    }

    const assignedToName = String(req.body?.assignedToName || '').trim().slice(0, 100);
    const assignedToPhone = String(req.body?.assignedToPhone || '').trim().slice(0, 32);

    const selectedPlan = db.plans.find((p) => p.id === String(req.body?.planId || 'plan-1m'));
    if (!selectedPlan) {
      res.status(400).json({ error: 'Invalid subscription plan selected.' });
      return;
    }

    const created: LicenseRecord[] = [];
    const nowIso = new Date().toISOString();

    for (let i = 0; i < quantity; i++) {
      let key = generateLicenseKey('ROSHNI');
      while (db.licenses[key]) key = generateLicenseKey('ROSHNI');

      const record: LicenseRecord = {
        key,
        planId: selectedPlan.id,
        planName: selectedPlan.name,
        priceNpr: selectedPlan.priceNpr,
        durationDays: selectedPlan.durationDays,
        isLifetime: selectedPlan.isLifetime,
        status: 'unused',
        assignedToName,
        assignedToPhone,
        ownerUid: '',
        ownerEmail: '',
        maxDevices: ONE_KEY_ONE_DEVICE_LIMIT,
        boundDevices: [],
        activatedAtIso: '',
        expiresAtIso: '',
        createdByUid: identity.user!.uid,
        grantsAllFeatures: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.licenses[key] = record;
      appendImmutableAuditLog(db, {
        licenseKey: key,
        deviceHash: '',
        customerName: assignedToName || 'Unassigned',
        action: 'generated',
        detail: `Super Admin generated ${selectedPlan.name} key · Locked 1 Key = 1 Device`,
        actorUid: identity.user!.uid,
        actorEmail: identity.user!.email,
        targetType: 'license',
        createdAt: nowIso,
      });
      created.push(record);
    }

    saveDb(db);
    res.status(201).json({ keys: created });
  });

  app.patch('/api/admin/keys/:key', async (req, res) => {
    const identity = await requireAdmin(req, res);
    if (!identity) return;
    const db = loadDb();

    const key = normalizeLicenseKey(String(req.params.key || ''));
    const lic = db.licenses[key];
    if (!lic) {
      res.status(404).json({ error: 'License key not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const {
      status,
      expiresAtIso,
      isLifetime,
      maxDevices,
      resetDevices,
      reassign,
      assignedToName,
      assignedToPhone,
    } = req.body ?? {};

    if (typeof maxDevices === 'number' && Number.isFinite(maxDevices) && maxDevices > ONE_KEY_ONE_DEVICE_LIMIT) {
      res.status(400).json({
        error: 'Security Policy: One Key = One Device only. Device limit cannot exceed 1.',
      });
      return;
    }
    lic.maxDevices = ONE_KEY_ONE_DEVICE_LIMIT;

    if (resetDevices) {
      const oldDevice = lic.boundDevices[0]?.deviceHash || '';
      const oldOwner = lic.ownerEmail || lic.ownerUid || lic.assignedToName || 'Previous Device';
      lic.boundDevices = [];
      lic.ownerUid = '';
      lic.ownerEmail = '';
      if (!status) {
        lic.status = 'unused';
      }
      revokeSubscriptionsLinkedToKey(db, lic.key, 'revoked');
      appendImmutableAuditLog(db, {
        licenseKey: lic.key,
        deviceHash: oldDevice,
        customerName: lic.assignedToName || 'Customer',
        action: 'device_reset',
        detail: `Super Admin reset device & account binding (released ${oldOwner})`,
        actorUid: identity.user!.uid,
        actorEmail: identity.user!.email,
        targetType: 'license',
        createdAt: nowIso,
      });
    }

    if (reassign && typeof reassign === 'object') {
      const nextName = String(reassign.assignedToName ?? '').trim().slice(0, 100);
      const nextPhone = String(reassign.assignedToPhone ?? '').trim().slice(0, 32);
      const nextUid = String(reassign.ownerUid ?? '').trim().slice(0, 128);
      const nextEmail = String(reassign.ownerEmail ?? '').trim().slice(0, 160);
      const clearBinding = reassign.resetDeviceBinding !== false;

      if (clearBinding) {
        lic.boundDevices = [];
        revokeSubscriptionsLinkedToKey(db, lic.key, 'revoked');
        if (lic.status === 'active') {
          lic.status = 'unused';
        }
      }
      if (nextName) lic.assignedToName = nextName;
      if (typeof reassign.assignedToPhone === 'string') lic.assignedToPhone = nextPhone;
      lic.ownerUid = nextUid;
      lic.ownerEmail = nextEmail;

      appendImmutableAuditLog(db, {
        licenseKey: lic.key,
        deviceHash: lic.boundDevices[0]?.deviceHash || '',
        customerName: lic.assignedToName || nextEmail || 'Reassigned User',
        action: 'reassigned',
        detail: `Super Admin reassigned key to ${nextName || nextEmail || nextUid || 'New Holder'}${clearBinding ? ' (old device unbound)' : ''}`,
        actorUid: identity.user!.uid,
        actorEmail: identity.user!.email,
        targetType: 'license',
        accountUid: nextUid,
        accountEmail: nextEmail,
        createdAt: nowIso,
      });
    }

    if (typeof isLifetime === 'boolean') {
      lic.isLifetime = isLifetime;
      if (isLifetime) lic.expiresAtIso = '';
    }

    if (typeof expiresAtIso === 'string' && !lic.isLifetime) {
      const parsed = Date.parse(expiresAtIso);
      if (!Number.isFinite(parsed)) {
        res.status(400).json({ error: 'Invalid expiry date format.' });
        return;
      }
      lic.expiresAtIso = new Date(parsed).toISOString();
      appendImmutableAuditLog(db, {
        licenseKey: lic.key,
        deviceHash: lic.boundDevices[0]?.deviceHash || '',
        customerName: lic.assignedToName || 'Customer',
        action: 'expiry_updated',
        detail: `Expiry updated to ${lic.expiresAtIso.slice(0, 10)}`,
        actorUid: identity.user!.uid,
        actorEmail: identity.user!.email,
        targetType: 'license',
        createdAt: nowIso,
      });
    }

    if (status && ['active', 'revoked', 'unused', 'expired'].includes(status)) {
      lic.status = status;
      if (status === 'revoked' || status === 'expired') {
        revokeSubscriptionsLinkedToKey(db, lic.key, status === 'revoked' ? 'revoked' : 'expired');
      } else if (status === 'active') {
        for (const [subKey, sub] of Object.entries(db.subscriptionsBySubject)) {
          if (sub && sub.licenseKey === lic.key) {
            db.subscriptionsBySubject[subKey] = {
              ...sub,
              status: 'active',
              updatedAt: nowIso,
            };
            db.activeKeyBySubject[subKey] = lic.key;
          }
        }
      }
      appendImmutableAuditLog(db, {
        licenseKey: lic.key,
        deviceHash: lic.boundDevices[0]?.deviceHash || '',
        customerName: lic.assignedToName || 'Customer',
        action: status === 'revoked' ? 'revoked' : 'reactivated',
        detail: `Super Admin changed status to ${status.toUpperCase()}`,
        actorUid: identity.user!.uid,
        actorEmail: identity.user!.email,
        targetType: 'license',
        createdAt: nowIso,
      });
    }

    if (typeof assignedToName === 'string') {
      lic.assignedToName = assignedToName.trim().slice(0, 100);
    }
    if (typeof assignedToPhone === 'string') {
      lic.assignedToPhone = assignedToPhone.trim().slice(0, 32);
    }
    lic.updatedAt = nowIso;

    saveDb(db);
    res.json({ license: lic });
  });

  // Approve / Reject Subscription Payments (Single Owner Super Admin only)
  app.post('/api/admin/payments/:id/decision', async (req, res) => {
    const identity = await requireAdmin(req, res);
    if (!identity) return;
    const db = loadDb();

    const paymentId = String(req.params.id || '');
    const pay = db.payments.find((p) => p.id === paymentId);
    if (!pay) {
      res.status(404).json({ error: 'Payment request not found.' });
      return;
    }

    if (pay.status !== 'pending') {
      res.status(400).json({ error: 'Completed payment transactions cannot be modified.' });
      return;
    }

    const action = req.body?.action === 'reject' ? 'reject' : 'approve';
    const adminNote = String(req.body?.adminNote || '').trim().slice(0, 240);
    const nowIso = new Date().toISOString();

    if (action === 'reject') {
      pay.status = 'rejected';
      pay.adminNote = adminNote || 'Payment rejected by Super Admin.';
      pay.updatedAt = nowIso;
      appendImmutableAuditLog(db, {
        licenseKey: pay.id,
        deviceHash: pay.deviceHash,
        customerName: pay.customerName,
        action: 'payment_rejected',
        detail: `Super Admin rejected payment (${pay.planName} · TXN ${pay.transactionId})`,
        actorUid: identity.user!.uid,
        actorEmail: identity.user!.email,
        targetType: 'payment',
        accountUid: pay.uid,
        createdAt: nowIso,
      });
      saveDb(db);
      res.json({ payment: pay });
      return;
    }

    if (!Number.isFinite(Number(pay.amountNpr)) || Number(pay.amountNpr) <= 0) {
      res.status(400).json({ error: 'Cannot approve payment without a valid verified NPR amount.' });
      return;
    }

    const targetKeys: string[] = [];
    if (pay.uid && !pay.uid.startsWith('anon_')) targetKeys.push(`uid:${pay.uid}`);
    if (pay.deviceHash) targetKeys.push(`dev:${pay.deviceHash}`);

    // System B: Separate 18 Premium Features Package approval (legacy backward compatibility)
    if (pay.purchaseType === 'premium_features') {
      for (const k of targetKeys) {
        db.premiumAccessBySubject[k] = {
          subjectKey: k,
          uid: pay.uid && !pay.uid.startsWith('anon_') ? pay.uid : '',
          deviceHash: pay.deviceHash,
          customerName: pay.customerName,
          customerEmail: '',
          customerPhone: pay.phoneNumber,
          hasAccess: true,
          purchaseStatus: 'approved',
          pricePaidNpr: Number(pay.amountNpr),
          paymentId: pay.id,
          unlockedAtIso: nowIso,
          updatedAt: nowIso,
        };
      }

      appendImmutableAuditLog(db, {
        licenseKey: PREMIUM_FEATURES_PACKAGE_ID,
        deviceHash: pay.deviceHash,
        customerName: pay.customerName,
        action: 'premium_granted',
        detail: `Unlocked 18 Premium Features (${pay.amountNpr} NPR · TXN ${pay.transactionId})`,
        actorUid: identity.user!.uid,
        actorEmail: identity.user!.email,
        targetType: 'payment',
        accountUid: pay.uid,
        createdAt: nowIso,
      });

      pay.status = 'approved';
      pay.adminNote = adminNote || 'Approved · 18 Premium Features unlocked';
      pay.updatedAt = nowIso;
      saveDb(db);
      res.json({ payment: pay });
      return;
    }

    // System A: Subscription Plan approval (unlocks all Subscription tools + all 18 Creation Studios, 1 Key = 1 Device)
    const plan =
      db.plans.find((p) => p.id === pay.planId) || DEFAULT_SUBSCRIPTION_PLANS[0];
    let newKey = generateLicenseKey('ROSHNI');
    while (db.licenses[newKey]) newKey = generateLicenseKey('ROSHNI');

    const subRecord = applyCanonicalSubscription({
      db,
      targetKeys,
      uid: pay.uid && !pay.uid.startsWith('anon_') ? pay.uid : '',
      deviceHash: pay.deviceHash,
      customerName: pay.customerName,
      customerEmail: '',
      customerPhone: pay.phoneNumber,
      plan,
      paidAmountNpr: Number(pay.amountNpr) > 0 ? Number(pay.amountNpr) : plan.priceNpr,
      source: 'payment',
      licenseKey: newKey,
    });

    const lic: LicenseRecord = {
      key: newKey,
      planId: plan.id,
      planName: pay.planName || plan.name,
      priceNpr: Number(pay.amountNpr) > 0 ? Number(pay.amountNpr) : plan.priceNpr,
      durationDays: plan.durationDays,
      isLifetime: subRecord.isLifetime,
      status: 'active',
      assignedToName: pay.customerName,
      assignedToPhone: pay.phoneNumber,
      ownerUid: pay.uid && !pay.uid.startsWith('anon_') ? pay.uid : '',
      ownerEmail: '',
      maxDevices: ONE_KEY_ONE_DEVICE_LIMIT,
      boundDevices: pay.deviceHash
        ? [
            {
              deviceHash: pay.deviceHash,
              deviceLabel: 'Verified Subscriber Device',
              boundAt: nowIso,
              lastSeenAt: nowIso,
            },
          ]
        : [],
      activatedAtIso: subRecord.activatedAtIso,
      expiresAtIso: subRecord.expiresAtIso,
      createdByUid: identity.user!.uid,
      grantsAllFeatures: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.licenses[newKey] = lic;
    appendImmutableAuditLog(db, {
      licenseKey: newKey,
      deviceHash: pay.deviceHash,
      customerName: pay.customerName,
      action: 'payment_approved',
      detail: `Super Admin approved ${plan.name} payment (${pay.amountNpr} NPR · TXN ${pay.transactionId}) · Issued 1-device key`,
      actorUid: identity.user!.uid,
      actorEmail: identity.user!.email,
      targetType: 'payment',
      accountUid: lic.ownerUid,
      createdAt: nowIso,
    });

    pay.status = 'approved';
    pay.assignedLicenseKey = lic.key;
    pay.adminNote = adminNote || `Approved · Full Subscription + 18 Studios activated (${lic.key})`;
    pay.updatedAt = nowIso;
    saveDb(db);
    res.json({ payment: pay, license: lic });
  });

  // Update any of the 6 official Subscription Plans (price & enable/disable)
  app.post('/api/admin/plans', async (req, res) => {
    const identity = await requireAdmin(req, res);
    if (!identity) return;
    const db = loadDb();

    const body = req.body ?? {};
    const id = String(body.id || '').trim();
    if (!OFFICIAL_PLAN_IDS.has(id)) {
      res.status(400).json({ error: 'Only the 6 official subscription plans can be updated.' });
      return;
    }

    const existingPlan = db.plans.find((p) => p.id === id);
    if (!existingPlan) {
      res.status(404).json({ error: 'Subscription plan not found.' });
      return;
    }

    const priceValidation = validatePlanPriceUpdate(body.priceNpr ?? existingPlan.priceNpr);
    if (!priceValidation.ok) {
      res.status(400).json({ error: priceValidation.error });
      return;
    }

    const updatedPlan: SubscriptionPlan = {
      ...existingPlan,
      priceNpr: priceValidation.priceNpr,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : existingPlan.isActive,
      description:
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim().slice(0, 240)
          : existingPlan.description,
      updatedAt: new Date().toISOString(),
    };

    db.plans = db.plans.map((p) => (p.id === id ? updatedPlan : p));
    appendImmutableAuditLog(db, {
      licenseKey: updatedPlan.id,
      deviceHash: '',
      customerName: updatedPlan.name,
      action: 'plan_updated',
      detail: `Super Admin updated ${updatedPlan.name}: NPR ${updatedPlan.priceNpr} (${updatedPlan.isActive ? 'Enabled' : 'Disabled'})`,
      actorUid: identity.user!.uid,
      actorEmail: identity.user!.email,
      targetType: 'plan',
    });
    saveDb(db);
    res.json({ plan: updatedPlan, plans: db.plans });
  });

  // Configure Separate 18 Premium Features Package Price & Availability
  app.put('/api/admin/premium-package', async (req, res) => {
    const identity = await requireAdmin(req, res);
    if (!identity) return;
    const db = loadDb();

    const rawPrice = req.body?.priceNpr;
    const parsedPrice =
      rawPrice === null || rawPrice === undefined || rawPrice === '' ? null : Number(rawPrice);
    const isEnabled = Boolean(req.body?.isEnabled);

    const validation = validatePremiumPackageConfig({
      priceNpr: parsedPrice,
      isEnabled,
    });
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    db.premiumPackage = {
      ...db.premiumPackage,
      priceNpr: validation.priceNpr,
      isEnabled: validation.isEnabled,
      description:
        typeof req.body?.description === 'string' && req.body.description.trim()
          ? req.body.description.trim().slice(0, 240)
          : db.premiumPackage.description,
      updatedAt: new Date().toISOString(),
    };

    saveDb(db);
    res.json({ premiumPackage: db.premiumPackage });
  });

  // Super Admin ONLY: Update Official Payment QR & Payment Settings
  app.put('/api/admin/payment-settings', async (req, res) => {
    const identity = await requireAdmin(req, res);
    if (!identity) return;
    const db = loadDb();

    if (req.body?.resetToDefault === true) {
      db.paymentSettings = {
        ...DEFAULT_PAYMENT_SETTINGS,
        updatedAt: new Date().toISOString(),
        updatedByEmail: identity.user!.email,
      };
      appendImmutableAuditLog(db, {
        licenseKey: 'PAYMENT_QR',
        deviceHash: '',
        customerName: 'Super Admin',
        action: 'payment_settings_updated',
        detail: 'Restored Official Uploaded BHAPUMA Payment QR',
        actorUid: identity.user!.uid,
        actorEmail: identity.user!.email,
        targetType: 'payment_settings',
      });
      saveDb(db);
      res.json({ paymentSettings: db.paymentSettings });
      return;
    }

    const validation = validatePaymentSettingsUpdate(req.body ?? {}, db.paymentSettings);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    db.paymentSettings = {
      ...validation.settings,
      updatedByEmail: identity.user!.email,
    };
    appendImmutableAuditLog(db, {
      licenseKey: 'PAYMENT_QR',
      deviceHash: '',
      customerName: validation.settings.paymentRecipient,
      action: 'payment_settings_updated',
      detail: `Super Admin updated payment QR/settings (${validation.settings.paymentTitle})`,
      actorUid: identity.user!.uid,
      actorEmail: identity.user!.email,
      targetType: 'payment_settings',
    });
    saveDb(db);
    res.json({ paymentSettings: db.paymentSettings });
  });

  // Manual Admin Subscription Management for any User (Activate / Extend / Revoke)
  app.post('/api/admin/users/:subjectKey/subscription', async (req, res) => {
    const identity = await requireAdmin(req, res);
    if (!identity) return;
    const db = loadDb();

    const subjectKey = decodeURIComponent(String(req.params.subjectKey || ''));
    const action = req.body?.action as 'activate' | 'extend' | 'revoke';
    const profile = db.knownUsers[subjectKey];
    const existingSub = db.subscriptionsBySubject[subjectKey];

    const uid = profile?.uid || existingSub?.uid || (subjectKey.startsWith('uid:') ? subjectKey.slice(4) : '');
    const deviceHash =
      profile?.deviceHash || existingSub?.deviceHash || (subjectKey.startsWith('dev:') ? subjectKey.slice(4) : '');

    if (!uid && !deviceHash) {
      res.status(404).json({ error: 'Target user not found.' });
      return;
    }

    const targetKeys = Array.from(
      new Set([
        subjectKey,
        ...(uid ? [`uid:${uid}`] : []),
        ...(deviceHash ? [`dev:${deviceHash}`] : []),
      ])
    );
    const nowIso = new Date().toISOString();

    if (action === 'revoke') {
      if (existingSub) {
        for (const k of targetKeys) {
          if (db.subscriptionsBySubject[k]) {
            db.subscriptionsBySubject[k].status = 'revoked';
            db.subscriptionsBySubject[k].updatedAt = nowIso;
          }
        }
      }
      for (const lic of Object.values(db.licenses)) {
        if ((uid && lic.ownerUid === uid) || (deviceHash && lic.boundDevices.some((d) => d.deviceHash === deviceHash))) {
          lic.status = 'revoked';
          lic.updatedAt = nowIso;
        }
      }
      appendImmutableAuditLog(db, {
        licenseKey: existingSub?.licenseKey || subjectKey,
        deviceHash,
        customerName: profile?.customerName || existingSub?.customerName || 'User',
        action: 'revoked',
        detail: 'Super Admin manually revoked subscription',
        actorUid: identity.user!.uid,
        actorEmail: identity.user!.email,
        targetType: 'user',
        accountUid: uid,
        createdAt: nowIso,
      });
      saveDb(db);
      res.json({ ok: true, users: buildAdminUserList(db) });
      return;
    }

    if (action === 'extend') {
      const extendDays = Math.max(1, Math.min(3650, Math.floor(Number(req.body?.extendDays ?? 30))));
      if (!existingSub) {
        res.status(400).json({ error: 'User does not have a subscription yet. Activate a plan first.' });
        return;
      }
      if (existingSub.isLifetime) {
        res.status(400).json({ error: 'Lifetime subscription never expires.' });
        return;
      }
      const baseMs = Math.max(Date.now(), Date.parse(existingSub.expiresAtIso) || Date.now());
      const nextExpIso = new Date(baseMs + extendDays * 24 * 60 * 60 * 1000).toISOString();
      for (const k of targetKeys) {
        if (db.subscriptionsBySubject[k]) {
          db.subscriptionsBySubject[k].status = 'active';
          db.subscriptionsBySubject[k].expiresAtIso = nextExpIso;
          db.subscriptionsBySubject[k].updatedAt = nowIso;
        }
      }
      if (existingSub.licenseKey && db.licenses[existingSub.licenseKey]) {
        db.licenses[existingSub.licenseKey].status = 'active';
        db.licenses[existingSub.licenseKey].expiresAtIso = nextExpIso;
        db.licenses[existingSub.licenseKey].updatedAt = nowIso;
      }
      appendImmutableAuditLog(db, {
        licenseKey: existingSub.licenseKey || subjectKey,
        deviceHash,
        customerName: profile?.customerName || existingSub.customerName || 'User',
        action: 'expiry_updated',
        detail: `Super Admin extended subscription by ${extendDays} days`,
        actorUid: identity.user!.uid,
        actorEmail: identity.user!.email,
        targetType: 'user',
        accountUid: uid,
        createdAt: nowIso,
      });
      saveDb(db);
      res.json({ ok: true, users: buildAdminUserList(db) });
      return;
    }

    // action === 'activate'
    const planId = String(req.body?.planId || 'plan-1m');
    const plan = db.plans.find((p) => p.id === planId);
    if (!plan) {
      res.status(400).json({ error: 'Invalid subscription plan ID.' });
      return;
    }
    applyCanonicalSubscription({
      db,
      targetKeys,
      uid,
      deviceHash,
      customerName: profile?.customerName || existingSub?.customerName || 'Subscriber',
      customerEmail: profile?.customerEmail || existingSub?.customerEmail || '',
      customerPhone: profile?.customerPhone || existingSub?.customerPhone || '',
      plan,
      paidAmountNpr: plan.priceNpr,
      source: 'admin_manual',
    });
    appendImmutableAuditLog(db, {
      licenseKey: subjectKey,
      deviceHash,
      customerName: profile?.customerName || 'Subscriber',
      action: 'subscription_manual',
      detail: `Super Admin activated ${plan.name} (includes all 18 Creation Studios)`,
      actorUid: identity.user!.uid,
      actorEmail: identity.user!.email,
      targetType: 'user',
      accountUid: uid,
      createdAt: nowIso,
    });
    saveDb(db);
    res.json({ ok: true, users: buildAdminUserList(db) });
  });

  // Manual Admin 18 Premium Features Access Management (Grant / Revoke independently)
  app.post('/api/admin/users/:subjectKey/premium-features', async (req, res) => {
    const identity = await requireAdmin(req, res);
    if (!identity) return;
    const db = loadDb();

    const subjectKey = decodeURIComponent(String(req.params.subjectKey || ''));
    const action = req.body?.action === 'revoke' ? 'revoke' : 'grant';
    const profile = db.knownUsers[subjectKey];
    const existingSub = db.subscriptionsBySubject[subjectKey];
    const existingPrem = db.premiumAccessBySubject[subjectKey];

    const uid = profile?.uid || existingPrem?.uid || existingSub?.uid || (subjectKey.startsWith('uid:') ? subjectKey.slice(4) : '');
    const deviceHash =
      profile?.deviceHash || existingPrem?.deviceHash || existingSub?.deviceHash || (subjectKey.startsWith('dev:') ? subjectKey.slice(4) : '');

    if (!uid && !deviceHash) {
      res.status(404).json({ error: 'Target user not found.' });
      return;
    }

    const targetKeys = Array.from(
      new Set([
        subjectKey,
        ...(uid ? [`uid:${uid}`] : []),
        ...(deviceHash ? [`dev:${deviceHash}`] : []),
      ])
    );
    const nowIso = new Date().toISOString();

    for (const k of targetKeys) {
      db.premiumAccessBySubject[k] = {
        subjectKey: k,
        uid,
        deviceHash,
        customerName: profile?.customerName || existingPrem?.customerName || 'User',
        customerEmail: profile?.customerEmail || existingPrem?.customerEmail || '',
        customerPhone: profile?.customerPhone || existingPrem?.customerPhone || '',
        hasAccess: action === 'grant',
        purchaseStatus: action === 'grant' ? 'granted_by_admin' : 'revoked',
        pricePaidNpr: action === 'grant' ? db.premiumPackage.priceNpr : existingPrem?.pricePaidNpr ?? null,
        unlockedAtIso: action === 'grant' ? nowIso : '',
        updatedAt: nowIso,
      };
    }

    appendImmutableAuditLog(db, {
      licenseKey: PREMIUM_FEATURES_PACKAGE_ID,
      deviceHash,
      customerName: profile?.customerName || 'User',
      action: action === 'grant' ? 'premium_granted' : 'premium_revoked',
      detail: `Super Admin ${action === 'grant' ? 'granted' : 'revoked'} 18 Premium Features access`,
      actorUid: identity.user!.uid,
      actorEmail: identity.user!.email,
      targetType: 'user',
      accountUid: uid,
      createdAt: nowIso,
    });
    saveDb(db);
    res.json({ ok: true, users: buildAdminUserList(db) });
  });

  app.put('/api/admin/branding', async (req, res) => {
    const identity = await requireAdmin(req, res);
    if (!identity) return;
    const db = loadDb();

    const body = req.body ?? {};
    const next: BrandingConfig = {
      assistantName: String(body.assistantName ?? db.branding.assistantName).trim().slice(0, 40) || 'ROSHNI',
      brandTagline: String(body.brandTagline ?? db.branding.brandTagline).trim().slice(0, 80),
      profileName: String(body.profileName ?? db.branding.profileName).trim().slice(0, 60) || 'BHAPUMA',
      welcomeMessage: String(body.welcomeMessage ?? db.branding.welcomeMessage).trim().slice(0, 120) || 'Good morning,',
      logoUrl: String(body.logoUrl ?? db.branding.logoUrl).trim().slice(0, 120000),
      primaryColor: sanitizeHexColor(String(body.primaryColor ?? db.branding.primaryColor), db.branding.primaryColor),
      accentColor: sanitizeHexColor(String(body.accentColor ?? db.branding.accentColor), db.branding.accentColor),
      footerText: String(body.footerText ?? db.branding.footerText).trim().slice(0, 120),
      updatedAt: new Date().toISOString(),
    };
    db.branding = next;
    appendImmutableAuditLog(db, {
      licenseKey: 'BRANDING',
      deviceHash: '',
      customerName: next.profileName,
      action: 'branding_updated',
      detail: `Super Admin updated live branding (${next.assistantName} · ${next.profileName})`,
      actorUid: identity.user!.uid,
      actorEmail: identity.user!.email,
      targetType: 'branding',
    });
    saveDb(db);
    res.json({ branding: next });
  });
}
