import type { MemoryItem } from '../types/roshni';
import { DAILY_FREE_TRIAL_SECONDS, getKathmanduDateKey, isSubscriptionOnlyView } from './licenseLogic';
import { detectVoiceStudioIntent } from './studioLogic';

const OFFLINE_TRIAL_STORAGE_KEY = 'roshni_offline_trial_v1';

export interface OfflineTrialBucket {
  dateKey: string;
  usedSeconds: number;
}

export function loadOfflineTrialBucket(nowMs = Date.now()): OfflineTrialBucket {
  const today = getKathmanduDateKey(nowMs);
  if (typeof window === 'undefined') return { dateKey: today, usedSeconds: 0 };
  try {
    const raw = localStorage.getItem(OFFLINE_TRIAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OfflineTrialBucket>;
      if (parsed.dateKey === today && typeof parsed.usedSeconds === 'number' && Number.isFinite(parsed.usedSeconds)) {
        return { dateKey: today, usedSeconds: Math.max(0, Math.min(DAILY_FREE_TRIAL_SECONDS, Math.floor(parsed.usedSeconds))) };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { dateKey: today, usedSeconds: 0 };
}

export function syncOfflineTrialFromServer(totalUsedSeconds: number, dateKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadOfflineTrialBucket();
    const merged =
      existing.dateKey === dateKey
        ? Math.max(existing.usedSeconds, Math.floor(totalUsedSeconds || 0))
        : Math.floor(totalUsedSeconds || 0);
    localStorage.setItem(
      OFFLINE_TRIAL_STORAGE_KEY,
      JSON.stringify({
        dateKey,
        usedSeconds: Math.max(0, Math.min(DAILY_FREE_TRIAL_SECONDS, merged)),
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function consumeLocalOfflineTrialSeconds(params: {
  deltaSeconds: number;
  nowMs?: number;
  limitSeconds?: number;
  currentBucket?: OfflineTrialBucket;
}): {
  allowed: boolean;
  bucket: OfflineTrialBucket;
  remainingSeconds: number;
} {
  const limit = params.limitSeconds ?? DAILY_FREE_TRIAL_SECONDS;
  const today = getKathmanduDateKey(params.nowMs ?? Date.now());
  const base =
    params.currentBucket && params.currentBucket.dateKey === today
      ? params.currentBucket
      : loadOfflineTrialBucket(params.nowMs);

  const usedToday = base.dateKey === today ? Math.max(0, base.usedSeconds) : 0;
  if (usedToday >= limit) {
    return {
      allowed: false,
      bucket: { dateKey: today, usedSeconds: limit },
      remainingSeconds: 0,
    };
  }

  const nextUsed = Math.min(limit, usedToday + Math.max(1, Math.floor(params.deltaSeconds || 1)));
  const nextBucket: OfflineTrialBucket = { dateKey: today, usedSeconds: nextUsed };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(OFFLINE_TRIAL_STORAGE_KEY, JSON.stringify(nextBucket));
    } catch {
      // ignore storage errors
    }
  }
  return {
    allowed: true,
    bucket: nextBucket,
    remainingSeconds: Math.max(0, limit - nextUsed),
  };
}

export function evaluateOfflineMath(input: string): number | null {
  const match = input.match(/(\d+(?:\.\d+)?)\s*([+\-*/x×÷])\s*(\d+(?:\.\d+)?)/i);
  if (!match) return null;
  const a = Number(match[1]);
  const op = match[2].toLowerCase();
  const b = Number(match[3]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  let result = 0;
  if (op === '+') result = a + b;
  else if (op === '-') result = a - b;
  else if (op === '*' || op === 'x' || op === '×') result = a * b;
  else if (op === '/' || op === '÷') {
    if (b === 0) return null;
    result = Number((a / b).toFixed(4));
  }
  return Number.isFinite(result) ? result : null;
}

export interface OfflineAssistantReplyResult {
  text: string;
  gate?: 'SUBSCRIPTION_REQUIRED' | 'PREMIUM_REQUIRED';
}

export function buildOfflineAssistantReply(params: {
  prompt: string;
  assistantName: string;
  userName: string;
  hasActiveSubscription: boolean;
  hasPremiumFeaturesAccess: boolean;
  language?: string;
  batteryPercent?: number | null;
  batteryCharging?: boolean | null;
  rules?: string[];
  memories?: MemoryItem[];
  now?: Date;
}): OfflineAssistantReplyResult {
  const q = params.prompt.trim();
  const lower = q.toLowerCase();
  const aiName = params.assistantName.trim() || 'ROSHNI';
  const boss = params.userName.trim() || 'Boss';
  const now = params.now ?? new Date();
  const isEnglish = params.language === 'English';

  // Enforce strict separation even offline: Subscription features remain locked for Free users
  const intent = detectVoiceStudioIntent(q);
  if (intent.kind === 'core_view' && intent.coreView && isSubscriptionOnlyView(intent.coreView) && !params.hasActiveSubscription) {
    return {
      gate: 'SUBSCRIPTION_REQUIRED',
      text: isEnglish
        ? `${intent.coreView} requires a Subscription Plan or active License Key. On the Free plan, you get 10 minutes/day Voice & Chat (plus unlimited Battery, Time & Message alerts). Please activate a License Key to unlock all features.`
        : `Hajur ${boss}, ${intent.coreView} kholna Subscription Plan wa License Key chahinchha. Free ma daily 10 minute Voice Command ra Chat matra chalchha. Sabai feature kholna License Key active garnuhos.`,
    };
  }

  if (
    intent.kind === 'studio' &&
    intent.studioId &&
    !params.hasActiveSubscription &&
    !params.hasPremiumFeaturesAccess
  ) {
    return {
      gate: 'PREMIUM_REQUIRED',
      text: isEnglish
        ? `This Creation Studio is locked. Purchase any Subscription Plan or activate a License Key in License & Subscription to unlock all 18 features.`
        : `Hajur ${boss}, yo Creation Studio locked chha. Kunaipani Subscription Plan kinnuhos wa License Key active garnuhos — sabai 18 features khulchha.`,
    };
  }

  // Time queries
  if (/\b(time|kati\s*baj|bajyo|samaya|clock|o'?clock)\b/i.test(lower)) {
    const timeStr = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return {
      text: isEnglish
        ? `The current time is ${timeStr}.`
        : `Hajur ${boss}, aile ${timeStr} bhayo.`,
    };
  }

  // Date queries
  if (/\b(date|tarikh|din|aaj|today)\b/i.test(lower)) {
    const dateStr = now.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    return {
      text: isEnglish
        ? `Today is ${dateStr}.`
        : `Hajur ${boss}, aaj ${dateStr} ho.`,
    };
  }

  // Battery / Charge status
  if (/\b(battery|charge|charger|charging|percent)\b/i.test(lower)) {
    if (typeof params.batteryPercent === 'number') {
      const pct = Math.round(params.batteryPercent);
      const stateText = params.batteryCharging ? 'charging' : 'not charging';
      return {
        text: isEnglish
          ? `Battery is at ${pct} percent and currently ${stateText}.`
          : pct >= 100 && params.batteryCharging
            ? `हजुर ${boss}, मोबाइलको चार्ज पूरा भयो।`
            : params.batteryCharging
              ? `हजुर ${boss}, मोबाइल चार्ज हुँदैछ। अहिले ब्याट्री ${pct}% छ।`
              : `हजुर ${boss}, ब्याट्री ${pct}% छ र अहिले चार्जर जोडिएको छैन।`,
      };
    }
    return {
      text: isEnglish
        ? 'Offline mode active. Battery monitor will announce automatically when you plug or unplug the charger.'
        : `हजुर ${boss}, चार्जर जोड्दा वा निकाल्दा म आफैँ नेपालीमा ब्याट्रीको जानकारी दिनेछु।`,
    };
  }

  // Math calculator
  const mathAns = evaluateOfflineMath(q);
  if (mathAns !== null) {
    return {
      text: isEnglish ? `The answer is ${mathAns}.` : `Hajur ${boss}, answer ${mathAns} hunchha.`,
    };
  }

  // Recall local memories / Yaadein when offline
  if (params.memories && params.memories.length > 0 && /\b(memory|yaad|remember|note|save)\b/i.test(lower)) {
    const snippet = params.memories
      .slice(0, 2)
      .map((m) => `${m.title}: ${m.content}`)
      .join(' | ');
    return {
      text: isEnglish
        ? `Here from your offline memories: ${snippet}`
        : `Hajur ${boss}, offline Yaadein bata: ${snippet}`,
    };
  }

  // Identity & Greetings
  if (/\b(hi|hello|namaste|namaskar|hey|who are you|ko ho|timro naam|your name)\b/i.test(lower)) {
    return {
      text: isEnglish
        ? `Hello ${boss}, I am ${aiName} from BHAPUMA, running in offline mode. Voice commands, chat, time, math, and battery/message alerts are ready!`
        : `Namaste ${boss}! Ma ${aiName} (BHAPUMA) offline mode ma ready chhu. Tapai Voice Command ra Chat data nabhaeko bela pani chalauna saknuhunchha.`,
    };
  }

  // Generic offline conversational response
  const ruleCount = params.rules?.length ?? 0;
  return {
    text: isEnglish
      ? `${aiName} Offline Mode: I heard "${q}". You can ask for the time, date, battery, math calculations, timers, flashlight, or activate your License Key for full online & studio tools.`
      : `Hajur ${boss} (Offline Mode): Maile "${q}" sune. Data nabhaeko bela pani ma time, date, battery, hisab (math), timer, flashlight ra offline voice/chat chalauchhu${ruleCount > 0 ? ` (${ruleCount} saved rules active)` : ''}. Sabai full features ko lagi License Key active garnuhos.`,
  };
}
