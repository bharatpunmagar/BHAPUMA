// Free Unlimited Offline & Background Device Companion for BHAPUMA AI Assistant
// Speaks English voice cues (via Offline Web Speech API or Native Android APK Service)
// WITHOUT consuming the 10-minute daily free Voice & Chat AI quota.

export interface CompanionAlertSettings {
  aiSetupCompleted: boolean;
  chargerVoiceAlerts: boolean;
  lowBatteryAlerts: boolean;
  lowBatteryThreshold: number;
  hourlyTimeAlerts: boolean;
  messageArrivalAlerts: boolean;
  backgroundCompanionEnabled: boolean;
}

export interface CompanionAlertEvent {
  id: string;
  kind: 'charger_connected' | 'charger_disconnected' | 'low_battery' | 'hourly_time' | 'platform_message';
  message: string;
  platform?: string;
  timestamp: string;
}

export function clampBatteryPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  return Math.max(0, Math.min(100, Math.round(percent)));
}

export function formatChargerConnectedSpeech(percent: number): string {
  return `Charger connected. Battery is at ${clampBatteryPercent(percent)} percent.`;
}

export function formatChargerDisconnectedSpeech(percent: number): string {
  return `Charger disconnected. Battery is at ${clampBatteryPercent(percent)} percent.`;
}

export function formatLowBatterySpeech(percent: number): string {
  return `Battery is low, ${clampBatteryPercent(percent)} percent remaining. Please connect the charger.`;
}

export function formatHourlyTimeSpeech(date: Date): string {
  const hour24 = date.getHours();
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `It is ${hour12} o'clock.`;
}

export function formatPlatformMessageSpeech(platform?: string): string {
  const cleaned = String(platform || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 40);
  if (!cleaned) {
    return 'New message arrived.';
  }
  return `New message arrived on ${cleaned}.`;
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

interface BhapumaNativeBridgeInterface {
  syncCompanionConfig?: (jsonConfig: string) => void;
  speakEnglish?: (text: string) => void;
  openNotificationAccessSettings?: () => void;
  startBackgroundCompanion?: () => void;
}

function getNativeBridge(): BhapumaNativeBridgeInterface | undefined {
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

export function speakEnglishOfflineAlert(text: string): Promise<void> {
  if (typeof window === 'undefined' || !text.trim()) return Promise.resolve();

  const nativeBridge = getNativeBridge();
  if (nativeBridge?.speakEnglish) {
    try {
      nativeBridge.speakEnglish(text);
      return Promise.resolve();
    } catch {
      // fall through to Web Speech API
    }
  }

  if (!('speechSynthesis' in window)) return Promise.resolve();

  return new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    try {
      const voices = window.speechSynthesis.getVoices();
      const enVoice =
        voices.find((v) => /^en[-_](US|GB|IN)/i.test(v.lang)) ||
        voices.find((v) => /^en/i.test(v.lang));
      const utter = new SpeechSynthesisUtterance(text);
      if (enVoice) {
        utter.voice = enVoice;
        utter.lang = enVoice.lang;
      } else {
        utter.lang = 'en-US';
      }
      utter.rate = 0.98;
      utter.pitch = 1.0;
      utter.volume = 1;
      utter.onend = done;
      utter.onerror = done;
      window.speechSynthesis.speak(utter);
      window.setTimeout(done, 8000);
    } catch {
      done();
    }
  });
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
    return await Notification.requestPermission();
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
  let lastLowBucket: number | null = null;
  let lastHourKey: string | null = getHourKey(new Date()); // prevent firing old hour on initial mount unless :00 arrives
  if (new Date().getMinutes() === 0) {
    lastHourKey = null;
  }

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
    const evt: CompanionAlertEvent = {
      id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
      message,
      platform,
      timestamp: new Date().toISOString(),
    };
    params.onAlert(evt);
    void speakEnglishOfflineAlert(message);
    void showCompanionNotification('BHAPUMA Companion', message);
  };

  const evaluateBattery = () => {
    if (stopped || !batteryManager) return;
    const cfg = params.getSettings();
    if (!cfg.aiSetupCompleted || !cfg.backgroundCompanionEnabled) return;

    const pct = clampBatteryPercent(batteryManager.level * 100);
    const nextCharging = Boolean(batteryManager.charging);

    const transition = detectChargingTransition(prevCharging, nextCharging);
    prevCharging = nextCharging;

    if (transition === 'connected' && cfg.chargerVoiceAlerts) {
      lastLowBucket = null;
      emitAlert('charger_connected', formatChargerConnectedSpeech(pct));
    } else if (transition === 'disconnected' && cfg.chargerVoiceAlerts) {
      emitAlert('charger_disconnected', formatChargerDisconnectedSpeech(pct));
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
        bat.addEventListener?.('chargingchange', evaluateBattery);
        bat.addEventListener?.('levelchange', evaluateBattery);
        evaluateBattery();
      })
      .catch(() => {});
  }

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
    if (batteryManager?.removeEventListener) {
      batteryManager.removeEventListener('chargingchange', evaluateBattery);
      batteryManager.removeEventListener('levelchange', evaluateBattery);
    }
    channel?.close();
    delete win.__bhapumaOnPlatformMessage;
  };
}
