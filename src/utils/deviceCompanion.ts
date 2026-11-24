import { resolveApiUrl } from './serverConnection';

// Free Unlimited Offline & Background Device Companion for BHAPUMA AI Assistant
// Delivers realistic, natural conversational Nepali voice notifications via:
//   1. Cached human Nepali voice clips (CacheStorage / Android native offline cache)
//   2. Offline Android Text-to-Speech (ne-NP / hi-IN) or local Web Speech Synthesis with natural pacing & pauses
// Works 100% WITHOUT internet for clock, battery & system events, WITHOUT microphone permission,
// and WITHOUT consuming the 10-minute daily free Voice & Chat AI quota.

export interface CompanionAlertSettings {
  aiSetupCompleted: boolean;
  chargerVoiceAlerts: boolean;
  batteryFullAlerts?: boolean;
  lowBatteryAlerts: boolean;
  lowBatteryThreshold: number;
  hourlyTimeAlerts: boolean;
  messageArrivalAlerts: boolean;
  connectivityAlerts?: boolean;
  backgroundCompanionEnabled: boolean;
  voiceName?: string;
}

export interface CompanionAlertEvent {
  id: string;
  kind:
    | 'charger_connected'
    | 'charger_disconnected'
    | 'battery_full'
    | 'low_battery'
    | 'hourly_time'
    | 'platform_message'
    | 'internet_connected'
    | 'internet_disconnected';
  message: string;
  platform?: string;
  timestamp: string;
}

const OFFLINE_VOICE_CACHE_NAME = 'bhapuma-offline-english-voice-v2';
const ONE_TIME_PERMS_KEY = 'bhapuma_one_time_setup_perms_v2';
const memoryVoiceClipCache = new Map<string, string>();
let prewarmInProgress = false;

const NEPALI_NUMBERS_0_TO_100: readonly string[] = [
  'शून्य', 'एक', 'दुई', 'तीन', 'चार', 'पाँच', 'छ', 'सात', 'आठ', 'नौ',
  'दस', 'एघार', 'बाह्र', 'तेह्र', 'चौध', 'पन्ध्र', 'सोह्र', 'सत्र', 'अठार', 'उन्नाइस',
  'बीस', 'एक्काइस', 'बाइस', 'तेइस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताइस', 'अठ्ठाइस', 'उनान्तीस',
  'तीस', 'एकतीस', 'बत्तीस', 'तेत्तीस', 'चौँतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अठतीस', 'उनान्चालीस',
  'चालीस', 'एकचालीस', 'बयालीस', 'त्रिचालीस', 'चवालीस', 'पैंतालीस', 'छयालीस', 'सतचालीस', 'अठचालीस', 'उनान्चास',
  'पचास', 'एकाउन्न', 'बाउन्न', 'त्रिपन्न', 'चउन्न', 'पचपन्न', 'छपन्न', 'सन्ताउन्न', 'अन्ठाउन्न', 'उनान्साठी',
  'साठी', 'एकसट्ठी', 'बयसट्ठी', 'त्रिसट्ठी', 'चौँसट्ठी', 'पैंसट्ठी', 'छयसट्ठी', 'सतसट्ठी', 'अठसट्ठी', 'उनान्सत्तर',
  'सत्तरी', 'एकहत्तर', 'बहत्तर', 'त्रिहत्तर', 'चौरहत्तर', 'पचहत्तर', 'छयहत्तर', 'सतहत्तर', 'अठहत्तर', 'उनासी',
  'अस्सी', 'एकासी', 'बयासी', 'त्रियासी', 'चौरासी', 'पचासी', 'छयासी', 'सतासी', 'अठासी', 'उनानब्बे',
  'नब्बे', 'एकानब्बे', 'बयानब्बे', 'त्रियानब्बे', 'चौरानब्बे', 'पन्चानब्बे', 'छयानब्बे', 'सन्तानब्बे', 'अन्ठानब्बे', 'उनान्सय',
  'सय',
];

const ENGLISH_APP_NAMES: Record<string, string> = {
  whatsapp: 'WhatsApp',
  'whatsapp business': 'WhatsApp',
  messenger: 'Messenger',
  'messenger lite': 'Messenger',
  facebook: 'Facebook',
  instagram: 'Instagram',
  telegram: 'Telegram',
  viber: 'Viber',
  gmail: 'Gmail',
  messages: 'Messages',
  sms: 'SMS',
  snapchat: 'Snapchat',
  discord: 'Discord',
};

export function clampBatteryPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  return Math.max(0, Math.min(100, Math.round(percent)));
}

export function toNepaliNumberWord(value: number): string {
  const n = Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)));
  return NEPALI_NUMBERS_0_TO_100[n] ?? String(n);
}

export function formatBatteryFullSpeech(): string {
  return 'Battery is fully charged.';
}

export function formatChargerConnectedSpeech(percent: number): string {
  const pct = clampBatteryPercent(percent);
  if (pct >= 100) {
    return formatBatteryFullSpeech();
  }
  return `Charger connected. Battery is at ${pct} percent.`;
}

export function formatChargerDisconnectedSpeech(percent: number): string {
  const pct = clampBatteryPercent(percent);
  return `Charger disconnected. Battery is at ${pct} percent.`;
}

export function formatLowBatterySpeech(percent: number): string {
  const pct = clampBatteryPercent(percent);
  return `Battery is low, ${pct} percent remaining. Please connect your charger.`;
}

export function formatHourlyTimeSpeech(date: Date): string {
  const hour24 = date.getHours();
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `It is ${hour12} o'clock.`;
}

export function formatInternetConnectedSpeech(): string {
  return 'Internet connected.';
}

export function formatInternetDisconnectedSpeech(): string {
  return 'Internet disconnected.';
}

export function formatPlatformMessageSpeech(platform?: string): string {
  const cleaned = String(platform || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 40);
  if (!cleaned) {
    return 'New message received.';
  }
  const normalized = ENGLISH_APP_NAMES[cleaned.toLowerCase()] || cleaned;
  return `New message received on ${normalized}.`;
}

export function detectChargingTransition(
  prevCharging: boolean | null,
  nextCharging: boolean
): 'connected' | 'disconnected' | null {
  if (prevCharging === null) return null;
  if (!prevCharging && nextCharging) return 'connected';
  if (prevCharging && !nextCharging) return 'disconnected';
  return null;
}

export function shouldTriggerBatteryFull(params: {
  prevCharging: boolean | null;
  prevPercent: number | null;
  nextCharging: boolean;
  nextPercent: number;
  alreadyAnnouncedFull: boolean;
}): boolean {
  if (!params.nextCharging) return false;
  if (params.alreadyAnnouncedFull) return false;
  const pct = clampBatteryPercent(params.nextPercent);
  if (pct < 100) return false;
  // Do not double-fire when plugging into an already 100% battery (charger_connected handles it cleanly)
  if (params.prevCharging === null || params.prevCharging === false) return false;
  if (params.prevPercent !== null && params.prevPercent >= 100) return false;
  return true;
}

export function detectConnectivityTransition(
  prevOnline: boolean | null,
  nextOnline: boolean
): 'connected' | 'disconnected' | null {
  if (prevOnline === null) return null;
  if (!prevOnline && nextOnline) return 'connected';
  if (prevOnline && !nextOnline) return 'disconnected';
  return null;
}

export function getLowBatteryAlertBucket(
  charging: boolean,
  percent: number,
  threshold = 20
): number | null {
  if (charging) return null;
  const pct = clampBatteryPercent(percent);
  const safeThreshold = Math.max(5, Math.min(50, Math.round(threshold || 20)));
  if (pct > safeThreshold) return null;
  if (pct <= 5) return 5;
  if (pct <= 10) return 10;
  if (pct <= 15) return 15;
  return safeThreshold;
}

export function getHourKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  return `${y}-${m}-${d}-${h}`;
}

export function shouldTriggerHourlyChime(
  date: Date,
  lastHourKey: string | null
): { trigger: boolean; hourKey: string; message?: string } {
  const hourKey = getHourKey(date);
  if (date.getMinutes() !== 0) {
    return { trigger: false, hourKey };
  }
  if (lastHourKey === hourKey) {
    return { trigger: false, hourKey };
  }
  return {
    trigger: true,
    hourKey,
    message: formatHourlyTimeSpeech(date),
  };
}

export interface SpeechClause {
  text: string;
  pauseAfterMs: number;
}

/**
 * Splits Nepali conversational utterances along natural breath punctuation (। , . ! ?)
 * so offline TTS inserts realistic human pauses instead of rushed robotic delivery.
 */
export function splitSpeechClauses(text: string): SpeechClause[] {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) return [];
  const clauses: SpeechClause[] = [];
  const parts = cleaned.split(/([।,.!?])/);
  let current = '';
  for (const part of parts) {
    if (/^[।,.!?]$/.test(part)) {
      const sentence = (current + part).trim();
      if (sentence && !/^[।,.!?]+$/.test(sentence)) {
        clauses.push({
          text: sentence,
          pauseAfterMs: part === ',' ? 165 : 250,
        });
      }
      current = '';
    } else {
      current += part;
    }
  }
  const tail = current.trim();
  if (tail) {
    clauses.push({ text: tail, pauseAfterMs: 0 });
  }
  if (clauses.length > 0) {
    clauses[clauses.length - 1].pauseAfterMs = 0;
  }
  return clauses;
}

export interface VoicePickCandidate {
  name: string;
  lang: string;
  localService?: boolean;
}

/**
 * Selects the best natural-sounding offline English voice (prioritizing local non-eSpeak voices).
 */
export function pickBestOfflineEnglishVoice<T extends VoicePickCandidate>(
  voices: T[],
  preferredGender: 'female' | 'male' = 'female'
): T | undefined {
  if (!voices || voices.length === 0) return undefined;
  const genderPattern =
    preferredGender === 'male'
      ? /male|david|mark|daniel|alex|george|google/i
      : /female|aria|jenny|samantha|zira|natural|google/i;
  const avoidRobotic = /espeak|pico|flite/i;

  const scoreVoice = (v: T): number => {
    const lang = (v.lang || '').toLowerCase();
    const name = v.name || '';
    if (!/^en([-_]|$)/.test(lang)) return -1;

    let score = /^en[-_](us|gb)/.test(lang) ? 95 : 70;
    if (v.localService !== false) score += 35;
    if (/neural|natural|enhanced|wavenet|google/i.test(name)) score += 25;
    if (genderPattern.test(name)) score += 12;
    if (avoidRobotic.test(name)) score -= 80;
    return score;
  };

  let best: T | undefined;
  let bestScore = -1;
  for (const v of voices) {
    const s = scoreVoice(v);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return best;
}

/**
 * Selects the best natural-sounding offline Nepali (ne-NP) or Devanagari (hi-IN) voice.
 * Prioritizes local/offline voices so notifications work with zero internet dependency.
 */
export function pickBestOfflineNepaliVoice<T extends VoicePickCandidate>(
  voices: T[],
  preferredGender: 'female' | 'male' = 'female'
): T | undefined {
  if (!voices || voices.length === 0) return undefined;
  const genderPattern =
    preferredGender === 'male'
      ? /male|hemant|madhur|prabhat|sagar|puck|daniel|google/i
      : /female|lekha|hemkala|swara|kalpana|priya|aditi|kavya|natural|google/i;
  const avoidRobotic = /espeak|pico|flite/i;

  const scoreVoice = (v: T): number => {
    const lang = (v.lang || '').toLowerCase();
    const name = v.name || '';
    let score = 0;

    if (/^ne([-_]|$)/.test(lang)) score += 100;
    else if (/^hi([-_]|$)/.test(lang)) score += 65;
    else if (/^en[-_]in/.test(lang)) score += 20;
    else return -1;

    if (v.localService !== false) score += 35;
    if (/neural|natural|enhanced|wavenet|online/i.test(name)) score += 15;
    if (genderPattern.test(name)) score += 12;
    if (avoidRobotic.test(name)) score -= 40;
    return score;
  };

  let best: T | undefined;
  let bestScore = -1;
  for (const v of voices) {
    const s = scoreVoice(v);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return best;
}

export function getCoreOfflineEnglishPhrases(): string[] {
  const hourly = Array.from({ length: 12 }, (_, idx) => `It is ${idx + 1} o'clock.`);
  return [
    ...hourly,
    formatBatteryFullSpeech(),
    formatInternetConnectedSpeech(),
    formatInternetDisconnectedSpeech(),
    'New message received.',
    'Hello, I am BHAPUMA AI, ready to help you.',
  ];
}

// Backward-compatible export preserving existing caller imports
export function getCoreOfflineNepaliPhrases(): string[] {
  return getCoreOfflineEnglishPhrases();
}

export function getBundledHumanVoiceAssetUrl(
  phrase: string,
  gender: 'female' | 'male' = 'female'
): string | null {
  const clean = phrase.trim();
  if (clean === 'Mic activated') {
    return gender === 'male' ? '/assets/voice/cue_on_male.wav' : '/assets/voice/cue_on_female.wav';
  }
  if (clean === 'Mic deactivated') {
    return gender === 'male' ? '/assets/voice/cue_off_male.wav' : '/assets/voice/cue_off_female.wav';
  }
  if (clean === 'Hello, I am BHAPUMA AI, ready to help you.') {
    return gender === 'male'
      ? '/assets/voice/welcome_male_en.wav'
      : '/assets/voice/welcome_en.wav';
  }
  if (clean === 'Battery is fully charged.') {
    return '/assets/voice/battery_full_en.wav';
  }
  if (clean === 'Internet connected.') {
    return '/assets/voice/net_on_en.wav';
  }
  if (clean === 'Internet disconnected.') {
    return '/assets/voice/net_off_en.wav';
  }
  if (clean === 'New message received.') {
    return '/assets/voice/new_msg_en.wav';
  }
  const clockMatch = clean.match(/^It is (1[0-2]|[1-9]) o'clock\.$/i);
  if (clockMatch) {
    return `/assets/voice/clock_${clockMatch[1]}_en.wav`;
  }
  return null;
}

export type PermissionCheckState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface SetupPermissionStatus {
  notifications: PermissionCheckState;
  microphone: PermissionCheckState;
  camera: PermissionCheckState;
  location: PermissionCheckState;
  notificationListener: PermissionCheckState;
}

export interface BhapumaNativeBridgeInterface {
  syncCompanionConfig?: (jsonConfig: string) => void;
  speakEnglish?: (text: string) => void;
  speakNepali?: (text: string) => void;
  stopTts?: () => void;
  isTtsSpeaking?: () => boolean;
  openNotificationAccessSettings?: () => void;
  startBackgroundCompanion?: () => void;
  requestInitialSetupPermissions?: () => void;
  requestAllSetupPermissionsNow?: () => void;
  getPermissionStatusJson?: () => string;
  hasNotificationAccess?: () => boolean;
  cacheOfflineVoiceClip?: (phrase: string, audioDataUrl: string) => void;
  getCompanionStatusJson?: () => string;
  setCustomServerUrl?: (url: string) => void;
  getCustomServerUrl?: () => string;
  reloadBestServer?: () => void;
}

export function getNativeBridge(): BhapumaNativeBridgeInterface | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { BhapumaNativeBridge?: BhapumaNativeBridgeInterface }).BhapumaNativeBridge;
}

export function hasAndroidNativeBridge(): boolean {
  return Boolean(getNativeBridge());
}

export function openAndroidNotificationAccess(): boolean {
  const bridge = getNativeBridge();
  if (bridge?.openNotificationAccessSettings) {
    bridge.openNotificationAccessSettings();
    return true;
  }
  return false;
}

export function hasAndroidNotificationListenerAccess(): boolean | null {
  const bridge = getNativeBridge();
  if (!bridge?.hasNotificationAccess) return null;
  try {
    return Boolean(bridge.hasNotificationAccess());
  } catch {
    return null;
  }
}

export function syncCompanionConfigToNative(config: CompanionAlertSettings): void {
  const bridge = getNativeBridge();
  if (!bridge?.syncCompanionConfig) return;
  try {
    bridge.syncCompanionConfig(JSON.stringify(config));
    if (config.aiSetupCompleted && config.backgroundCompanionEnabled) {
      bridge.startBackgroundCompanion?.();
    }
  } catch {
    // ignore WebView bridge serialization errors
  }
}

export function hasRequestedInitialSetupPermissions(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(ONE_TIME_PERMS_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markInitialSetupPermissionsRequested(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ONE_TIME_PERMS_KEY, 'true');
  } catch {
    // ignore storage errors
  }
}

async function queryBrowserPermission(name: PermissionName): Promise<PermissionCheckState> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) return 'prompt';
  try {
    const res = await navigator.permissions.query({ name });
    if (res.state === 'granted' || res.state === 'denied' || res.state === 'prompt') {
      return res.state;
    }
  } catch {
    // unsupported descriptor on some WebKit/Chromium builds
  }
  return 'prompt';
}

export async function readSetupPermissionStatus(): Promise<SetupPermissionStatus> {
  const bridge = getNativeBridge();
  if (bridge?.getPermissionStatusJson) {
    try {
      const parsed = JSON.parse(bridge.getPermissionStatusJson()) as Partial<
        Record<keyof SetupPermissionStatus, boolean>
      >;
      return {
        notifications: parsed.notifications ? 'granted' : 'prompt',
        microphone: parsed.microphone ? 'granted' : 'prompt',
        camera: parsed.camera ? 'granted' : 'prompt',
        location: parsed.location ? 'granted' : 'prompt',
        notificationListener: parsed.notificationListener ? 'granted' : 'prompt',
      };
    } catch {
      // fall through
    }
  }

  const notifState: PermissionCheckState =
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission === 'granted'
        ? 'granted'
        : Notification.permission === 'denied'
          ? 'denied'
          : 'prompt'
      : 'unsupported';

  const [mic, cam, geo] = await Promise.all([
    queryBrowserPermission('microphone' as PermissionName),
    queryBrowserPermission('camera' as PermissionName),
    queryBrowserPermission('geolocation' as PermissionName),
  ]);

  return {
    notifications: notifState,
    microphone: mic,
    camera: cam,
    location: geo,
    notificationListener: bridge ? (hasAndroidNotificationListenerAccess() ? 'granted' : 'prompt') : 'unsupported',
  };
}

/**
 * Requests ALL essential app permissions during initial setup (Notifications, Mic, Camera, Location).
 * On Android APK, delegates cleanly to MainActivity's unified native permission prompt without nagging later.
 */
export async function requestOneTimeSetupPermissions(options?: {
  force?: boolean;
  includeBrowserMediaAndLocation?: boolean;
}): Promise<{
  notifications: NotificationPermission | 'unsupported';
  nativeRequested: boolean;
  alreadyPrompted: boolean;
}> {
  const force = Boolean(options?.force);
  if (!force && hasRequestedInitialSetupPermissions()) {
    const existingPerm: NotificationPermission | 'unsupported' =
      typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported';
    return { notifications: existingPerm, nativeRequested: false, alreadyPrompted: true };
  }

  markInitialSetupPermissionsRequested();
  let nativeRequested = false;
  const bridge = getNativeBridge();
  if (bridge) {
    try {
      if (force && bridge.requestAllSetupPermissionsNow) {
        bridge.requestAllSetupPermissionsNow();
        nativeRequested = true;
      } else if (bridge.requestInitialSetupPermissions) {
        bridge.requestInitialSetupPermissions();
        nativeRequested = true;
      }
    } catch {
      // ignore native bridge exception
    }
  }

  let notifications: NotificationPermission | 'unsupported' = 'unsupported';
  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'default') {
      try {
        notifications = await Notification.requestPermission();
      } catch {
        notifications = Notification.permission;
      }
    } else {
      notifications = Notification.permission;
    }
  }

  if (!bridge && options?.includeBrowserMediaAndLocation && typeof navigator !== 'undefined') {
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        stream.getTracks().forEach((t) => t.stop());
      } catch {
        try {
          const micOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
          micOnly.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore denied browser media
        }
      }
    }
    if (navigator.geolocation?.getCurrentPosition) {
      await new Promise<void>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          () => resolve(),
          () => resolve(),
          { timeout: 4000, maximumAge: 60000 }
        );
      });
    }
  }

  return { notifications, nativeRequested, alreadyPrompted: false };
}

export async function requestAllInitialSetupPermissions(): Promise<{
  status: SetupPermissionStatus;
}> {
  await requestOneTimeSetupPermissions({ force: true, includeBrowserMediaAndLocation: true });
  const status = await readSetupPermissionStatus();
  return { status };
}

function buildVoiceCacheUrl(phrase: string, voiceName: string): string {
  return `/__bhapuma_voice_cache__?voice=${encodeURIComponent(voiceName)}&phrase=${encodeURIComponent(phrase)}`;
}

export async function readCachedOfflineVoiceAudio(
  phrase: string,
  voiceName = 'Aoede'
): Promise<string | null> {
  const memKey = `${voiceName}:${phrase}`;
  const memHit = memoryVoiceClipCache.get(memKey);
  if (memHit) return memHit;

  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const cache = await window.caches.open(OFFLINE_VOICE_CACHE_NAME);
    const match = await cache.match(buildVoiceCacheUrl(phrase, voiceName));
    if (!match) return null;
    const dataUrl = await match.text();
    if (dataUrl.startsWith('data:audio/')) {
      memoryVoiceClipCache.set(memKey, dataUrl);
      return dataUrl;
    }
  } catch {
    // ignore CacheStorage restrictions
  }
  return null;
}

export async function writeCachedOfflineVoiceAudio(
  phrase: string,
  voiceName: string,
  dataUrl: string
): Promise<void> {
  if (!dataUrl.startsWith('data:audio/')) return;
  memoryVoiceClipCache.set(`${voiceName}:${phrase}`, dataUrl);
  try {
    getNativeBridge()?.cacheOfflineVoiceClip?.(phrase, dataUrl);
  } catch {
    // ignore native cache errors
  }
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await window.caches.open(OFFLINE_VOICE_CACHE_NAME);
    await cache.put(
      buildVoiceCacheUrl(phrase, voiceName),
      new Response(dataUrl, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    );
  } catch {
    // ignore quota / restricted context errors
  }
}

export async function getOfflineNepaliCacheCount(voiceName = 'Aoede'): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return memoryVoiceClipCache.size;
  }
  try {
    const cache = await window.caches.open(OFFLINE_VOICE_CACHE_NAME);
    const keys = await cache.keys();
    const prefix = `voice=${encodeURIComponent(voiceName)}&`;
    return keys.filter((req) => req.url.includes(prefix)).length;
  } catch {
    return memoryVoiceClipCache.size;
  }
}

/**
 * Silently pre-caches core English notification voice clips when online so
 * recurring alerts play with human voice quality even completely offline.
 */
export async function prewarmOfflineNepaliVoiceCache(
  voiceName = 'Aoede',
  maxNewClips = 8
): Promise<number> {
  if (typeof window === 'undefined') return 0;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
  if (prewarmInProgress) return 0;

  prewarmInProgress = true;
  let newlyCached = 0;
  try {
    const chosenVoice = voiceName || 'Aoede';
    const gender: 'female' | 'male' = /^(Puck|Fenrir|Charon)$/i.test(chosenVoice)
      ? 'male'
      : 'female';
    const phrases = getCoreOfflineEnglishPhrases();
    for (const phrase of phrases) {
      if (newlyCached >= maxNewClips) break;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) break;

      if (getBundledHumanVoiceAssetUrl(phrase, gender)) continue;

      const existing = await readCachedOfflineVoiceAudio(phrase, chosenVoice);
      if (existing) continue;

      try {
        const res = await fetch(resolveApiUrl('/api/ai/tts'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: phrase,
            voiceName: chosenVoice,
            style:
              'Speak naturally in clear conversational English with warm human intonation and gentle pacing.',
          }),
        });
        if (!res.ok) {
          if (res.status === 429 || res.status >= 500) break;
          continue;
        }
        const data = await res.json();
        if (data?.audioDataUrl && typeof data.audioDataUrl === 'string') {
          await writeCachedOfflineVoiceAudio(phrase, chosenVoice, data.audioDataUrl);
          newlyCached += 1;
        }
      } catch {
        break;
      }
    }
  } finally {
    prewarmInProgress = false;
  }
  return newlyCached;
}

function playCachedDataUrl(audioDataUrl: string): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    try {
      const audio = new Audio(audioDataUrl);
      audio.volume = 1;
      audio.setAttribute('playsinline', '');
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.catch(() => finish(false));
      }
      window.setTimeout(() => finish(true), 7000);
    } catch {
      finish(false);
    }
  });
}

async function loadSpeechSynthesisVoices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const current = window.speechSynthesis.getVoices();
  if (current.length > 0) return current;
  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    const timer = window.setTimeout(() => resolve(window.speechSynthesis.getVoices()), 350);
    window.speechSynthesis.onvoiceschanged = () => {
      window.clearTimeout(timer);
      resolve(window.speechSynthesis.getVoices());
    };
  });
}

function speakClauseOnce(
  clause: string,
  voice: SpeechSynthesisVoice | undefined,
  preferredGender: 'female' | 'male',
  clauseIndex: number,
  isNepali: boolean
): Promise<void> {
  return new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    try {
      const utter = new SpeechSynthesisUtterance(clause);
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = isNepali ? 'ne-NP' : 'en-US';
      }
      utter.rate = isNepali ? 0.91 : 0.96;
      utter.pitch =
        preferredGender === 'male'
          ? clauseIndex === 0
            ? 0.95
            : 0.92
          : clauseIndex === 0
            ? 1.04
            : 1.0;
      utter.volume = 1;
      utter.onend = done;
      utter.onerror = done;
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      window.speechSynthesis.speak(utter);
      window.setTimeout(done, 6500);
    } catch {
      done();
    }
  });
}

/**
 * Speaks a companion voice alert offline-first in clear natural English:
 *   1. Bundled Gemini studio English WAV assets (/assets/voice/*.wav)
 *   2. Cached offline WAV if stored in CacheStorage
 *   3. Android native bridge (en-US Neural online / local offline TTS) if inside APK
 *   4. Local Web SpeechSynthesis English engine with natural pauses
 */
export async function speakNepaliOfflineAlert(
  text: string,
  options?: { voiceName?: string; preferredGender?: 'female' | 'male' }
): Promise<void> {
  if (typeof window === 'undefined' || !text.trim()) return;

  const chosenVoice = options?.voiceName || 'Aoede';
  const gender: 'female' | 'male' =
    options?.preferredGender ??
    (/^(Puck|Fenrir|Charon)$/i.test(chosenVoice) ? 'male' : 'female');

  const bundledAsset = getBundledHumanVoiceAssetUrl(text.trim(), gender);
  if (bundledAsset) {
    const playedBundled = await playCachedDataUrl(bundledAsset);
    if (playedBundled) return;
  }

  const cachedAudio = await readCachedOfflineVoiceAudio(text.trim(), chosenVoice);
  if (cachedAudio) {
    const played = await playCachedDataUrl(cachedAudio);
    if (played) return;
  }

  const isDevanagari = /[\u0900-\u097F]/.test(text);
  const nativeBridge = getNativeBridge();
  if (nativeBridge) {
    try {
      if (!isDevanagari && nativeBridge.speakEnglish) {
        nativeBridge.speakEnglish(text);
        return;
      }
      if (nativeBridge.speakNepali) {
        nativeBridge.speakNepali(text);
        return;
      }
    } catch {
      // fall through
    }
  }

  if (!('speechSynthesis' in window)) return;
  const voices = await loadSpeechSynthesisVoices();
  const selectedVoice = isDevanagari
    ? pickBestOfflineNepaliVoice(voices, gender)
    : pickBestOfflineEnglishVoice(voices, gender);
  const clauses = splitSpeechClauses(text);

  for (let i = 0; i < clauses.length; i++) {
    await speakClauseOnce(clauses[i].text, selectedVoice, gender, i, isDevanagari);
    if (clauses[i].pauseAfterMs > 0) {
      await new Promise((r) => window.setTimeout(r, clauses[i].pauseAfterMs));
    }
  }
}

// Backward-compatible export preserving existing caller imports
export function speakEnglishOfflineAlert(
  text: string,
  options?: { voiceName?: string; preferredGender?: 'female' | 'male' }
): Promise<void> {
  return speakNepaliOfflineAlert(text, options);
}

export async function showCompanionNotification(title: string, body: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: `bhapuma-${Date.now()}`,
        });
        return;
      }
    }
    new Notification(title, { body, icon: '/pwa-192x192.png' });
  } catch {
    // ignore restricted browser notification contexts
  }
}

export async function requestCompanionNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    const result = await Notification.requestPermission();
    markInitialSetupPermissionsRequested();
    return result;
  } catch {
    return Notification.permission;
  }
}

export async function readCurrentBatterySnapshot(): Promise<{ percent: number; charging: boolean } | null> {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    getBattery?: () => Promise<{ level: number; charging: boolean }>;
  };
  if (typeof nav.getBattery !== 'function') return null;
  try {
    const b = await nav.getBattery();
    return {
      percent: clampBatteryPercent(b.level * 100),
      charging: Boolean(b.charging),
    };
  } catch {
    return null;
  }
}

export function startDeviceCompanionMonitor(params: {
  getSettings: () => CompanionAlertSettings;
  onAlert: (event: CompanionAlertEvent) => void;
}): () => void {
  if (typeof window === 'undefined') return () => {};

  let stopped = false;
  let prevCharging: boolean | null = null;
  let prevPercent: number | null = null;
  let fullChargeAnnounced = false;
  let lastLowBucket: number | null = null;
  let lastConfirmedOnline: boolean | null =
    typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : null;
  let connectivityDebounceTimer: number | null = null;
  let lastHourKey: string | null = getHourKey(new Date()); // prevent firing old hour on initial mount unless :00 arrives
  if (new Date().getMinutes() === 0) {
    lastHourKey = null;
  }
  const recentEventTimestamps = new Map<string, number>();

  let batteryManager: {
    level: number;
    charging: boolean;
    addEventListener?: (name: string, fn: () => void) => void;
    removeEventListener?: (name: string, fn: () => void) => void;
  } | null = null;

  const emitAlert = (
    kind: CompanionAlertEvent['kind'],
    message: string,
    platform?: string
  ) => {
    if (stopped) return;
    const dedupKey = `${kind}:${message}`;
    const nowMs = Date.now();
    const prevTs = recentEventTimestamps.get(dedupKey) ?? 0;
    if (nowMs - prevTs < 3500) return;
    recentEventTimestamps.set(dedupKey, nowMs);

    const cfg = params.getSettings();
    const evt: CompanionAlertEvent = {
      id: `cmp-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
      message,
      platform,
      timestamp: new Date().toISOString(),
    };
    params.onAlert(evt);
    void speakNepaliOfflineAlert(message, { voiceName: cfg.voiceName });
    void showCompanionNotification('BHAPUMA Companion', message);
  };

  const evaluateBattery = () => {
    if (stopped || !batteryManager) return;
    const cfg = params.getSettings();
    if (!cfg.aiSetupCompleted || !cfg.backgroundCompanionEnabled) return;

    const pct = clampBatteryPercent(batteryManager.level * 100);
    const nextCharging = Boolean(batteryManager.charging);

    const transition = detectChargingTransition(prevCharging, nextCharging);
    const wasCharging = prevCharging;
    const oldPct = prevPercent;
    prevCharging = nextCharging;
    prevPercent = pct;

    if (transition === 'connected') {
      lastLowBucket = null;
      if (pct >= 100) {
        fullChargeAnnounced = true;
      }
      if (cfg.chargerVoiceAlerts) {
        emitAlert('charger_connected', formatChargerConnectedSpeech(pct));
      }
    } else if (transition === 'disconnected') {
      fullChargeAnnounced = false;
      if (cfg.chargerVoiceAlerts) {
        emitAlert('charger_disconnected', formatChargerDisconnectedSpeech(pct));
      }
    }

    if (
      (cfg.batteryFullAlerts ?? true) &&
      shouldTriggerBatteryFull({
        prevCharging: wasCharging,
        prevPercent: oldPct,
        nextCharging,
        nextPercent: pct,
        alreadyAnnouncedFull: fullChargeAnnounced,
      })
    ) {
      fullChargeAnnounced = true;
      emitAlert('battery_full', formatBatteryFullSpeech());
    }

    if (cfg.lowBatteryAlerts) {
      const bucket = getLowBatteryAlertBucket(nextCharging, pct, cfg.lowBatteryThreshold);
      if (bucket !== null && bucket !== lastLowBucket) {
        lastLowBucket = bucket;
        emitAlert('low_battery', formatLowBatterySpeech(pct));
      } else if (bucket === null) {
        lastLowBucket = null;
      }
    }
  };

  const nav = navigator as Navigator & {
    getBattery?: () => Promise<{
      level: number;
      charging: boolean;
      addEventListener?: (name: string, fn: () => void) => void;
      removeEventListener?: (name: string, fn: () => void) => void;
    }>;
  };

  if (typeof nav.getBattery === 'function') {
    void nav
      .getBattery()
      .then((bat) => {
        if (stopped) return;
        batteryManager = bat;
        prevCharging = Boolean(bat.charging);
        prevPercent = clampBatteryPercent(bat.level * 100);
        if (prevCharging && prevPercent >= 100) {
          fullChargeAnnounced = true;
        }
        bat.addEventListener?.('chargingchange', evaluateBattery);
        bat.addEventListener?.('levelchange', evaluateBattery);
        evaluateBattery();
      })
      .catch(() => {});
  }

  const handleConnectivityChange = () => {
    if (connectivityDebounceTimer !== null) {
      window.clearTimeout(connectivityDebounceTimer);
    }
    connectivityDebounceTimer = window.setTimeout(() => {
      if (stopped || typeof navigator === 'undefined') return;
      const cfg = params.getSettings();
      if (!cfg.aiSetupCompleted || !cfg.backgroundCompanionEnabled) return;
      if (cfg.connectivityAlerts === false) return;

      const nextOnline = Boolean(navigator.onLine);
      const change = detectConnectivityTransition(lastConfirmedOnline, nextOnline);
      lastConfirmedOnline = nextOnline;
      if (change === 'connected') {
        emitAlert('internet_connected', formatInternetConnectedSpeech());
      } else if (change === 'disconnected') {
        emitAlert('internet_disconnected', formatInternetDisconnectedSpeech());
      }
    }, 1000);
  };

  window.addEventListener('online', handleConnectivityChange);
  window.addEventListener('offline', handleConnectivityChange);

  const clockInterval = window.setInterval(() => {
    const cfg = params.getSettings();
    if (!cfg.aiSetupCompleted || !cfg.backgroundCompanionEnabled || !cfg.hourlyTimeAlerts) return;
    const check = shouldTriggerHourlyChime(new Date(), lastHourKey);
    if (check.trigger && check.message) {
      lastHourKey = check.hourKey;
      emitAlert('hourly_time', check.message);
    }
  }, 15000);

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('bhapuma-companion-alerts');
    channel.onmessage = (ev) => {
      const cfg = params.getSettings();
      if (!cfg.aiSetupCompleted || !cfg.backgroundCompanionEnabled || !cfg.messageArrivalAlerts) return;
      const platform = typeof ev.data?.platform === 'string' ? ev.data.platform : undefined;
      emitAlert('platform_message', formatPlatformMessageSpeech(platform), platform);
    };
  }

  const win = window as unknown as {
    __bhapumaOnPlatformMessage?: (platform?: string) => void;
  };
  win.__bhapumaOnPlatformMessage = (platform?: string) => {
    const cfg = params.getSettings();
    if (!cfg.aiSetupCompleted || !cfg.backgroundCompanionEnabled || !cfg.messageArrivalAlerts) return;
    emitAlert('platform_message', formatPlatformMessageSpeech(platform), platform);
  };

  return () => {
    stopped = true;
    window.clearInterval(clockInterval);
    if (connectivityDebounceTimer !== null) {
      window.clearTimeout(connectivityDebounceTimer);
    }
    window.removeEventListener('online', handleConnectivityChange);
    window.removeEventListener('offline', handleConnectivityChange);
    if (batteryManager?.removeEventListener) {
      batteryManager.removeEventListener('chargingchange', evaluateBattery);
      batteryManager.removeEventListener('levelchange', evaluateBattery);
    }
    channel?.close();
    delete win.__bhapumaOnPlatformMessage;
  };
}
