import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowLeft, Lock, Unlock } from 'lucide-react';
import {
  DEFAULT_MEMORIES,
  DEFAULT_RULES,
  DEFAULT_SETTINGS,
  DEFAULT_SMART_LOCKS,
  STUDIOS_CATALOG,
} from './data/presets';
import type { EntitlementState } from './types/license';
import {
  buildOfflineFallbackEntitlement,
  canShowSuperAdminPanel,
  formatNprPrice,
  isSingleSuperAdmin,
  isSubscriptionOnlyView,
} from './utils/licenseLogic';
import type {
  AssistantRunState,
  ChatMessage,
  CoreViewId,
  MemoryItem,
  RoshniRule,
  RoshniSettings,
  SavedCreation,
  SmartLockDevice,
  SmartLockLog,
  StudioId,
} from './types/roshni';
import {
  computeRmsLevel,
  detectVoiceStudioIntent,
  downsampleFloat32To16kPcm,
  encode16kPcmToWavBytes,
  getActivationCuePhrase,
  getMediaMicConstraints,
  shouldStayInVoiceMode,
  uint8ToBase64,
  type MobileControlCommand,
} from './utils/studioLogic';
import {
  readBatteryReport,
  readNetworkReport,
  setHardwareTorch,
  triggerExternalUri,
  triggerMobileVibrate,
} from './utils/mobileControl';
import {
  playAudioDataUrlOverMedia,
  playRoshniVoice,
  playVoiceCue,
  preloadVoiceCues,
  primeMediaAudio,
  stopMediaAudio,
} from './utils/audioPlayer';
import {
  auth,
  getFreshIdToken,
  signInWithGoogle,
  signOutGoogle,
  subscribeToAuth,
} from './utils/firebaseClient';
import {
  buildAuthHeaders,
  fetchEntitlement,
  recordTrialHeartbeat,
} from './utils/licenseApi';
import {
  prewarmOfflineNepaliVoiceCache,
  readCurrentBatterySnapshot,
  startDeviceCompanionMonitor,
  syncCompanionConfigToNative,
} from './utils/deviceCompanion';
import {
  buildOfflineAssistantReply,
  consumeLocalOfflineTrialSeconds,
  loadOfflineTrialBucket,
  syncOfflineTrialFromServer,
} from './utils/offlineAssistant';
import { resolveApiUrl } from './utils/serverConnection';
import { EdgeLightingOverlay } from './components/EdgeLightingOverlay';
import { OfflineIndicator } from './components/PWAStatusUI';
import { NavigationChrome } from './components/NavigationChrome';
import { StudioHub } from './components/StudioHub';
import { HomeView } from './components/core/HomeView';
import { ChatView } from './components/core/ChatView';
import { ScanView } from './components/core/ScanView';
import { YaadeinView } from './components/core/YaadeinView';
import { LicenseSubscriptionView } from './components/core/LicenseSubscriptionView';
import { AdminDashboardView } from './components/core/AdminDashboardView';
import { AiPersonalizationModal } from './components/core/AiPersonalizationModal';
import { LaunchSplashScreen } from './components/core/LaunchSplashScreen';
import {
  BrowserView,
  DocumentsView,
  MarketsView,
  PcLinkView,
  RoshniHomeView,
  RulesView,
  SettingsView,
  TerminalView,
} from './components/core/SettingsAndSystemViews';
import { AndroidBuilderStudio } from './components/studios/AndroidBuilderStudio';
import { WebsiteBuilderStudio } from './components/studios/WebsiteBuilderStudio';
import { MapsExplorerStudio } from './components/studios/MapsExplorerStudio';
import { GameCreatorStudio } from './components/studios/GameCreatorStudio';
import { ThreeDStudio } from './components/studios/ThreeDStudio';
import {
  ImageGeneratorStudio,
  MusicCreatorStudio,
  VideoCreatorStudio,
} from './components/studios/MediaCreators';
import { TtsStudio, VoiceAssistantStudio } from './components/studios/VoiceAndSpeechStudios';
import { CodeGeneratorStudio, DesignStudio } from './components/studios/CodeAndDesignStudios';
import { DatabaseBuilderStudio } from './components/studios/DatabaseBuilderStudio';
import { SmartLockStudio } from './components/studios/SmartLockStudio';
import { FileAnalyzerStudio } from './components/studios/FileAnalyzerStudio';
import { WorkspaceToolsStudio } from './components/studios/WorkspaceToolsStudio';
import { ResearchAssistantStudio } from './components/studios/ResearchAssistantStudio';

function usePersistentState<T>(key: string, fallback: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [val, setVal] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as T;
        if (
          typeof fallback === 'object' &&
          fallback !== null &&
          !Array.isArray(fallback) &&
          typeof parsed === 'object' &&
          parsed !== null &&
          !Array.isArray(parsed)
        ) {
          return { ...fallback, ...parsed };
        }
        return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return fallback;
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // ignore quota errors
    }
  }, [key, val]);

  return [val, setVal];
}

export default function App() {
  const [settings, setSettings] = usePersistentState<RoshniSettings>('roshni_settings_v1', DEFAULT_SETTINGS);
  const [rules, setRules] = usePersistentState<RoshniRule[]>('roshni_rules_v1', DEFAULT_RULES);
  const [memories, setMemories] = usePersistentState<MemoryItem[]>('roshni_memories_v1', DEFAULT_MEMORIES);
  const [creations, setCreations] = usePersistentState<SavedCreation[]>('roshni_creations_v1', []);
  const [smartLocks, setSmartLocks] = usePersistentState<SmartLockDevice[]>('roshni_locks_v1', DEFAULT_SMART_LOCKS);
  const [smartLockLogs, setSmartLockLogs] = usePersistentState<SmartLockLog[]>('roshni_lock_logs_v1', []);
  const [messages, setMessages] = usePersistentState<ChatMessage[]>('roshni_chat_v1', []);

  const [activeView, setActiveView] = useState<CoreViewId>('home');
  const [studioLaunch, setStudioLaunch] = useState<{
    prompt?: string;
    payload?: unknown;
    nonce: number;
  }>({ nonce: 0 });
  const [runState, setRunState] = useState<AssistantRunState>('idle');
  const [voiceSessionActive, setVoiceSessionActive] = useState(false);
  const [voiceLog, setVoiceLog] = useState<Array<{ id: string; speaker: 'user' | 'roshni'; text: string }>>([]);
  const [screenTorch, setScreenTorch] = useState(false);
  const [timerLeft, setTimerLeft] = useState<number | null>(null);
  const [notifications, setNotifications] = useState<string[]>([
    'ROSHNI (BHAPUMA) ready — 18+ Creation Studios & Mobile Control online.',
    'Voice commands stay active until you explicitly stop ROSHNI.',
  ]);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [entitlement, setEntitlement] = useState<EntitlementState | null>(null);
  const [showLaunchSplash, setShowLaunchSplash] = useState(true);

  const activeFlagRef = useRef(false);
  const pausedForSpeechRef = useRef(false);
  const recEndedResolverRef = useRef<(() => void) | null>(null);
  const recognitionRef = useRef<{ start?: () => void; stop?: () => void; abort?: () => void } | null>(null);
  const micCleanupRef = useRef<(() => void) | null>(null);
  const startMicCaptureRef = useRef<() => void>(() => {});
  const voiceAudioHandlerRef = useRef<(wavBase64: string) => Promise<void>>(async () => {});
  const interimTextRef = useRef('');
  const silenceCommitTimerRef = useRef<number | null>(null);
  const lastCommittedRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const studioCommandHandlerRef = useRef<(cmd: string, source?: 'voice' | 'text') => void>(() => {});

  const refreshEntitlement = useCallback(async (overrideUser?: User | null) => {
    const activeUser =
      overrideUser !== undefined ? overrideUser : (auth?.currentUser ?? null);
    const applyOfflineFallback = (userForFallback: User | null) => {
      const bucket = loadOfflineTrialBucket();
      const fallback = buildOfflineFallbackEntitlement({
        trialUsedSeconds: bucket.usedSeconds,
        dateKey: bucket.dateKey,
        user: userForFallback,
      });
      setEntitlement((prev) =>
        prev
          ? {
              ...prev,
              isAdmin: fallback.isAdmin,
              role: fallback.role,
            }
          : fallback
      );
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      applyOfflineFallback(activeUser);
      return;
    }
    try {
      let next = await fetchEntitlement(activeUser, false);
      if (isSingleSuperAdmin(activeUser) && !next.isAdmin) {
        await getFreshIdToken(true, activeUser).catch(() => null);
        next = await fetchEntitlement(activeUser, true);
      }
      setEntitlement(next);
      if (next?.trial) {
        syncOfflineTrialFromServer(next.trial.totalUsedSeconds, next.trial.dateKey);
      }
    } catch {
      applyOfflineFallback(activeUser);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeToAuth((u) => {
      setFirebaseUser(u);
      if (u) setAuthError(null);
      void refreshEntitlement(u);
    });
    void refreshEntitlement();
    return unsub;
  }, [refreshEntitlement]);

  const handleSignInGoogle = useCallback(async () => {
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const user = await signInWithGoogle();
      if (user) {
        setFirebaseUser(user);
        await refreshEntitlement(user);
        if (user.email) {
          setNotifications((prev) => [`Signed in as ${user.email}`, ...prev.slice(0, 9)]);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In असफल भयो।';
      setAuthError(msg);
      setNotifications((prev) => [msg, ...prev.slice(0, 9)]);
    } finally {
      setAuthBusy(false);
    }
  }, [authBusy, refreshEntitlement]);

  const handleSignOutGoogle = useCallback(async () => {
    setAuthError(null);
    await signOutGoogle().catch(() => {});
    setFirebaseUser(null);
    await refreshEntitlement(null);
  }, [refreshEntitlement]);

  const canAccessSuperAdmin = canShowSuperAdminPanel({
    user: firebaseUser,
    entitlement,
  });

  useEffect(() => {
    if (activeView === 'admin' && !canAccessSuperAdmin) {
      setActiveView('home');
    }
  }, [activeView, canAccessSuperAdmin]);

  // Apply Live Custom Branding theme colors & document title dynamically without APK rebuild
  useEffect(() => {
    const b = entitlement?.branding;
    if (b?.primaryColor) {
      document.documentElement.style.setProperty('--accent-blue', b.primaryColor);
    }
    if (b?.accentColor) {
      document.documentElement.style.setProperty('--accent-sky', b.accentColor);
    }
    const aiDisplayName = settings.assistantName?.trim() || b?.assistantName || 'ROSHNI';
    const profileTitle = b?.profileName || 'BHAPUMA';
    document.title = `${aiDisplayName} — ${profileTitle} AI Creation Platform`;
  }, [entitlement?.branding, settings.assistantName]);

  // Sync darkMode class to <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', Boolean(settings.darkMode));
  }, [settings.darkMode]);

  // Pre-cache realistic female English voice cues ("Mic activated" / "Mic deactivated")
  useEffect(() => {
    preloadVoiceCues(settings.voiceName || 'Aoede');
  }, [settings.voiceName]);

  // Countdown timer effect for voice-controlled timers
  useEffect(() => {
    if (timerLeft === null) return;
    if (timerLeft <= 0) {
      setTimerLeft(null);
      triggerMobileVibrate();
      const doneMsg = `Hajur ${settings.userName || 'Boss'}, tapai ko timer sakiyo!`;
      setNotifications((prev) => [doneMsg, ...prev].slice(0, 10));
      void speakResponseRef.current(doneMsg);
      return;
    }
    const id = window.setTimeout(() => {
      setTimerLeft((t) => (t !== null ? t - 1 : null));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [timerLeft, settings.userName]);

  const speakResponseRef = useRef<(text: string) => Promise<void>>(async () => {});

  const pushNotice = useCallback((msg: string) => {
    setNotifications((prev) => [msg, ...prev].slice(0, 10));
  }, []);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Keep Android APK background companion synced & start Web/PWA free unlimited companion monitor after setup
  useEffect(() => {
    syncCompanionConfigToNative({
      aiSetupCompleted: Boolean(settings.aiSetupCompleted),
      chargerVoiceAlerts: settings.chargerVoiceAlerts ?? true,
      batteryFullAlerts: settings.batteryFullAlerts ?? true,
      lowBatteryAlerts: settings.lowBatteryAlerts ?? true,
      lowBatteryThreshold: settings.lowBatteryThreshold ?? 20,
      hourlyTimeAlerts: settings.hourlyTimeAlerts ?? true,
      messageArrivalAlerts: settings.messageArrivalAlerts ?? true,
      connectivityAlerts: settings.connectivityAlerts ?? true,
      backgroundCompanionEnabled: settings.backgroundCompanionEnabled ?? true,
      voiceName: settings.voiceName || 'Aoede',
    });
    if (settings.aiSetupCompleted && (settings.backgroundCompanionEnabled ?? true)) {
      const timer = window.setTimeout(() => {
        void prewarmOfflineNepaliVoiceCache(settings.voiceName || 'Aoede', 6);
      }, 2200);
      return () => window.clearTimeout(timer);
    }
  }, [
    settings.aiSetupCompleted,
    settings.chargerVoiceAlerts,
    settings.batteryFullAlerts,
    settings.lowBatteryAlerts,
    settings.lowBatteryThreshold,
    settings.hourlyTimeAlerts,
    settings.messageArrivalAlerts,
    settings.connectivityAlerts,
    settings.backgroundCompanionEnabled,
    settings.voiceName,
  ]);

  useEffect(() => {
    const stopCompanion = startDeviceCompanionMonitor({
      getSettings: () => ({
        aiSetupCompleted: Boolean(settingsRef.current.aiSetupCompleted),
        chargerVoiceAlerts: settingsRef.current.chargerVoiceAlerts ?? true,
        batteryFullAlerts: settingsRef.current.batteryFullAlerts ?? true,
        lowBatteryAlerts: settingsRef.current.lowBatteryAlerts ?? true,
        lowBatteryThreshold: settingsRef.current.lowBatteryThreshold ?? 20,
        hourlyTimeAlerts: settingsRef.current.hourlyTimeAlerts ?? true,
        messageArrivalAlerts: settingsRef.current.messageArrivalAlerts ?? true,
        connectivityAlerts: settingsRef.current.connectivityAlerts ?? true,
        backgroundCompanionEnabled: settingsRef.current.backgroundCompanionEnabled ?? true,
        voiceName: settingsRef.current.voiceName || 'Aoede',
      }),
      onAlert: (evt) => {
        pushNotice(evt.message);
      },
    });
    return stopCompanion;
  }, [pushNotice]);

  const stopMicForSpeech = useCallback(async () => {
    pausedForSpeechRef.current = true;
    let releasedAnyMic = false;

    if (micCleanupRef.current) {
      releasedAnyMic = true;
      try {
        micCleanupRef.current();
      } catch {
        // ignore
      }
      micCleanupRef.current = null;
    }

    const rec = recognitionRef.current;
    if (rec) {
      releasedAnyMic = true;
      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          recEndedResolverRef.current = null;
          resolve();
        };
        recEndedResolverRef.current = finish;
        try {
          if (typeof rec.abort === 'function') {
            rec.abort();
          } else {
            rec.stop?.();
          }
        } catch {
          finish();
        }
        window.setTimeout(finish, 600);
      });
      recognitionRef.current = null;
    }

    if (releasedAnyMic) {
      // Allow Android AudioManager to fully release recording routing so playback stays on STREAM_MUSIC Media Sound
      await new Promise((r) => window.setTimeout(r, rec ? 400 : 200));
    }
  }, []);

  const speakAudioDataUrl = useCallback(
    async (audioDataUrl: string) => {
      if (!audioDataUrl) return;
      await stopMicForSpeech();
      if (activeFlagRef.current) setRunState('speaking');
      try {
        await playAudioDataUrlOverMedia(audioDataUrl);
      } finally {
        await new Promise((r) => window.setTimeout(r, 150));
        pausedForSpeechRef.current = false;
        if (activeFlagRef.current) {
          setRunState('active');
          startMicCaptureRef.current();
        } else {
          setRunState('idle');
        }
      }
    },
    [stopMicForSpeech]
  );

  const speakResponse = useCallback(
    async (text: string) => {
      if (!text.trim()) return;
      await stopMicForSpeech();
      if (activeFlagRef.current) setRunState('speaking');

      try {
        await playRoshniVoice({
          text,
          voiceName: settings.voiceName || 'Aoede',
        });
      } finally {
        await new Promise((r) => window.setTimeout(r, 150));
        pausedForSpeechRef.current = false;
        if (activeFlagRef.current) {
          setRunState('active');
          startMicCaptureRef.current();
        } else {
          setRunState('idle');
        }
      }
    },
    [settings.voiceName, stopMicForSpeech]
  );

  speakResponseRef.current = speakResponse;

  const openView = useCallback(
    (view: CoreViewId, prompt?: string, payload?: unknown) => {
      if (view === 'admin' && !canAccessSuperAdmin) {
        return;
      }
      setActiveView(view);
      if (prompt !== undefined || payload !== undefined) {
        setStudioLaunch({ prompt, payload, nonce: Date.now() });
      } else {
        setStudioLaunch({ nonce: Date.now() });
      }
    },
    [canAccessSuperAdmin]
  );

  const handleThinkingChange = useCallback((busy: boolean) => {
    if (busy) {
      setRunState('thinking');
    } else {
      setRunState(activeFlagRef.current ? 'active' : 'idle');
    }
  }, []);

  const sendChatMessage = useCallback(
    async (
      text: string,
      attachment?: { name: string; mimeType: string; data: string },
      options?: {
        voiceMode?: boolean;
        speakReply?: boolean;
        onReplyReady?: (reply: string) => void;
      }
    ): Promise<string> => {
      if (entitlement && !entitlement.canUseAi) {
        const lockedText =
          'Daily 10-minute free trial finished. Please activate a License Key or upgrade in License & Subscription.';
        pushNotice(lockedText);
        openView('license');
        return lockedText;
      }

      const intent = detectVoiceStudioIntent(text);
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text,
        timestamp: new Date().toISOString(),
        attachmentName: attachment?.name,
      };
      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setRunState('thinking');

      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          throw new Error('OFFLINE_MODE');
        }
        const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch(resolveApiUrl('/api/ai/chat'), {
          method: 'POST',
          headers,
          credentials: 'include',
          body: JSON.stringify({
            messages: nextHistory.slice(-12).map((m) => ({ role: m.role, text: m.text })),
            persona: settings.persona,
            language: settings.language,
            userName: settings.userName,
            rules: rules.filter((r) => r.enabled).map((r) => r.text),
            attachment,
            voiceMode: Boolean(options?.voiceMode),
            assistantName: settings.assistantName || 'ROSHNI',
            aiGender: settings.aiGender || 'female',
          }),
        });
        if (!res.ok && res.status === 404) {
          throw new Error('OFFLINE_MODE');
        }
        const data = await res.json();
        if (data?.entitlement) {
          setEntitlement(data.entitlement);
          if (data.entitlement.trial) {
            syncOfflineTrialFromServer(data.entitlement.trial.totalUsedSeconds, data.entitlement.trial.dateKey);
          }
        }
        if (res.status === 402 || data?.code === 'TRIAL_EXPIRED') {
          activeFlagRef.current = false;
          setVoiceSessionActive(false);
          setRunState('idle');
          pushNotice(data?.error || 'Daily 10-min free trial exhausted. Please activate a License Key.');
        }

        const replyText = res.ok
          ? data.text || 'Hajur, ma taiyaar chhu.'
          : data?.error || 'Could not reach ROSHNI chat server.';

        const aiMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: replyText,
          timestamp: new Date().toISOString(),
          detectedStudioId: intent.kind === 'studio' ? intent.studioId : undefined,
          detectedPrompt: intent.kind === 'studio' ? intent.taskPrompt : undefined,
        };
        setMessages((prev) => [...prev, aiMsg]);
        options?.onReplyReady?.(replyText);
        if (res.ok && (options?.speakReply || activeFlagRef.current)) {
          await speakResponse(replyText);
        }
        return replyText;
      } catch {
        // Offline / No-Data Free Voice & Chat Fallback (respects 10-min daily trial & paid gates)
        const hasSub = Boolean(entitlement?.hasActiveSubscription);
        if (!hasSub) {
          const meter = consumeLocalOfflineTrialSeconds({ deltaSeconds: 8 });
          if (!meter.allowed) {
            const exhaustedMsg =
              'Daily 10-minute free trial finished. Please activate a License Key or purchase a Subscription Plan.';
            setMessages((prev) => [
              ...prev,
              { id: `a-${Date.now()}`, role: 'assistant', text: exhaustedMsg, timestamp: new Date().toISOString() },
            ]);
            pushNotice(exhaustedMsg);
            openView('license');
            options?.onReplyReady?.(exhaustedMsg);
            return exhaustedMsg;
          }
        }
        const batSnap = await readCurrentBatterySnapshot();
        const offlineRes = buildOfflineAssistantReply({
          prompt: text,
          assistantName: settings.assistantName || 'ROSHNI',
          userName: settings.userName || 'Boss',
          hasActiveSubscription: hasSub,
          hasPremiumFeaturesAccess: Boolean(entitlement?.hasPremiumFeaturesAccess),
          language: settings.language,
          batteryPercent: batSnap?.percent ?? null,
          batteryCharging: batSnap?.charging ?? null,
          rules: rules.filter((r) => r.enabled).map((r) => r.text),
          memories,
        });
        const aiMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: offlineRes.text,
          timestamp: new Date().toISOString(),
          detectedStudioId: intent.kind === 'studio' ? intent.studioId : undefined,
          detectedPrompt: intent.kind === 'studio' ? intent.taskPrompt : undefined,
        };
        setMessages((prev) => [...prev, aiMsg]);
        options?.onReplyReady?.(offlineRes.text);
        if (options?.speakReply || activeFlagRef.current) {
          await speakResponse(offlineRes.text);
        }
        return offlineRes.text;
      } finally {
        setRunState(activeFlagRef.current ? 'active' : 'idle');
      }
    },
    [entitlement, memories, messages, openView, pushNotice, rules, settings.aiGender, settings.assistantName, settings.language, settings.persona, settings.userName, setMessages, speakResponse]
  );

  const runDirectVoiceTurn = useCallback(
    async (promptText: string) => {
      if (entitlement && !entitlement.canUseAi) {
        activeFlagRef.current = false;
        setVoiceSessionActive(false);
        setRunState('idle');
        openView('license');
        return;
      }
      setRunState('thinking');
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          throw new Error('OFFLINE_MODE');
        }
        const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch(resolveApiUrl('/api/ai/voice-turn'), {
          method: 'POST',
          headers,
          credentials: 'include',
          body: JSON.stringify({
            prompt: promptText,
            history: voiceLog.slice(-6),
            persona: settings.persona,
            language: settings.language,
            userName: settings.userName,
            rules: rules.filter((r) => r.enabled).map((r) => r.text),
            voiceName: settings.voiceName || 'Aoede',
            assistantName: settings.assistantName || 'ROSHNI',
            aiGender: settings.aiGender || 'female',
          }),
        });
        if (!res.ok && res.status === 404) {
          throw new Error('OFFLINE_MODE');
        }
        const data = await res.json();
        if (data?.entitlement) {
          setEntitlement(data.entitlement);
          if (data.entitlement.trial) {
            syncOfflineTrialFromServer(data.entitlement.trial.totalUsedSeconds, data.entitlement.trial.dateKey);
          }
        }
        if (res.status === 402 || data?.code === 'TRIAL_EXPIRED') {
          activeFlagRef.current = false;
          setVoiceSessionActive(false);
          setRunState('idle');
          pushNotice(data?.error || 'Daily 10-minute free trial finished. Please activate a License Key.');
          openView('license');
          return;
        }
        const replyText = String(data?.text || '').trim();
        if (replyText) {
          setVoiceLog((prev) => [...prev.slice(-18), { id: `vr-${Date.now()}`, speaker: 'roshni', text: replyText }]);
        }
        if (res.ok && data?.audioDataUrl) {
          await speakAudioDataUrl(data.audioDataUrl);
          return;
        }
        if (replyText) {
          await speakResponse(replyText);
        }
      } catch {
        const hasSub = Boolean(entitlement?.hasActiveSubscription);
        if (!hasSub) {
          const meter = consumeLocalOfflineTrialSeconds({ deltaSeconds: 8 });
          if (!meter.allowed) {
            activeFlagRef.current = false;
            setVoiceSessionActive(false);
            setRunState('idle');
            const exhaustedMsg =
              'Daily 10-minute free trial finished. Please activate a License Key to unlock all features.';
            pushNotice(exhaustedMsg);
            await speakResponse(exhaustedMsg);
            openView('license');
            return;
          }
        }
        const batSnap = await readCurrentBatterySnapshot();
        const offlineRes = buildOfflineAssistantReply({
          prompt: promptText,
          assistantName: settings.assistantName || 'ROSHNI',
          userName: settings.userName || 'Boss',
          hasActiveSubscription: hasSub,
          hasPremiumFeaturesAccess: Boolean(entitlement?.hasPremiumFeaturesAccess),
          language: settings.language,
          batteryPercent: batSnap?.percent ?? null,
          batteryCharging: batSnap?.charging ?? null,
          rules: rules.filter((r) => r.enabled).map((r) => r.text),
          memories,
        });
        setVoiceLog((prev) => [...prev.slice(-18), { id: `vr-${Date.now()}`, speaker: 'roshni', text: offlineRes.text }]);
        await speakResponse(offlineRes.text);
      } finally {
        setRunState(activeFlagRef.current ? 'active' : 'idle');
      }
    },
    [entitlement, memories, openView, pushNotice, rules, settings.aiGender, settings.assistantName, settings.language, settings.persona, settings.userName, settings.voiceName, speakAudioDataUrl, speakResponse, voiceLog]
  );

  const handleCapturedVoiceAudio = useCallback(
    async (audioBase64: string) => {
      if (!activeFlagRef.current || pausedForSpeechRef.current) return;
      if (entitlement && !entitlement.canUseAi) {
        activeFlagRef.current = false;
        setVoiceSessionActive(false);
        setRunState('idle');
        openView('license');
        return;
      }
      pausedForSpeechRef.current = true;
      setRunState('thinking');
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return;
        }
        const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch(resolveApiUrl('/api/ai/voice-audio-turn'), {
          method: 'POST',
          headers,
          credentials: 'include',
          body: JSON.stringify({
            audioBase64,
            mimeType: 'audio/wav',
            history: voiceLog.slice(-6),
            persona: settings.persona,
            language: settings.language,
            userName: settings.userName,
            rules: rules.filter((r) => r.enabled).map((r) => r.text),
            voiceName: settings.voiceName || 'Aoede',
            assistantName: settings.assistantName || 'ROSHNI',
            aiGender: settings.aiGender || 'female',
          }),
        });
        const data = await res.json();
        if (data?.entitlement) {
          setEntitlement(data.entitlement);
        }
        if (res.status === 402 || data?.code === 'TRIAL_EXPIRED') {
          activeFlagRef.current = false;
          setVoiceSessionActive(false);
          pausedForSpeechRef.current = false;
          setRunState('idle');
          pushNotice(data?.error || 'Daily 10-minute free trial finished.');
          openView('license');
          return;
        }
        if (!res.ok || data?.empty) {
          return;
        }
        const transcript = String(data?.transcript || '').trim();
        if (data?.isLocalIntent && transcript) {
          pausedForSpeechRef.current = false;
          await studioCommandHandlerRef.current(transcript, 'voice');
          return;
        }
        if (transcript) {
          setVoiceLog((prev) => [...prev.slice(-18), { id: `vu-${Date.now()}`, speaker: 'user', text: transcript }]);
        }
        const replyText = String(data?.text || '').trim();
        if (replyText) {
          setVoiceLog((prev) => [...prev.slice(-18), { id: `vr-${Date.now()}`, speaker: 'roshni', text: replyText }]);
        }
        if (data?.audioDataUrl) {
          await speakAudioDataUrl(data.audioDataUrl);
          return;
        }
        if (replyText) {
          await speakResponse(replyText);
        }
      } catch {
        // fail silently back to listening without spamming user on ambient sound
      } finally {
        pausedForSpeechRef.current = false;
        setRunState(activeFlagRef.current ? 'active' : 'idle');
      }
    },
    [entitlement, openView, pushNotice, rules, settings.aiGender, settings.assistantName, settings.language, settings.persona, settings.userName, settings.voiceName, speakAudioDataUrl, speakResponse, voiceLog]
  );

  voiceAudioHandlerRef.current = handleCapturedVoiceAudio;

  // Unified natural-language & voice command router across all 18+ features
  const executeCommand = useCallback(
    async (rawText: string, source: 'voice' | 'text' = 'text') => {
      const q = rawText.trim();
      if (!q) return;

      setVoiceLog((prev) => [...prev.slice(-18), { id: `vu-${Date.now()}`, speaker: 'user', text: q }]);

      const intent = detectVoiceStudioIntent(q);

      const ackReply = async (msg: string) => {
        setVoiceLog((prev) => [...prev.slice(-18), { id: `vr-${Date.now()}`, speaker: 'roshni', text: msg }]);
        pushNotice(msg);
        if (activeFlagRef.current || source === 'voice') await speakResponse(msg);
      };

      const runMobileControl = async (cmd: MobileControlCommand) => {
        const boss = settings.userName || 'Boss';
        switch (cmd.type) {
          case 'flashlight_on': {
            const res = await setHardwareTorch(true);
            if (res.mode === 'screen') setScreenTorch(true);
            await ackReply(`Hajur ${boss}, flashlight on garidiye.`);
            return;
          }
          case 'flashlight_off': {
            await setHardwareTorch(false);
            setScreenTorch(false);
            await ackReply(`Thik chha ${boss}, flashlight off garidiye.`);
            return;
          }
          case 'dark_mode_on': {
            setSettings((prev) => ({ ...prev, darkMode: true }));
            await ackReply(`Hajur ${boss}, dark mode on bhayo.`);
            return;
          }
          case 'dark_mode_off': {
            setSettings((prev) => ({ ...prev, darkMode: false }));
            await ackReply(`Hajur ${boss}, light mode on bhayo.`);
            return;
          }
          case 'edge_light_on': {
            setSettings((prev) => ({ ...prev, edgeLightingEnabled: true }));
            await ackReply(`Hajur ${boss}, border light on chha.`);
            return;
          }
          case 'edge_light_off': {
            setSettings((prev) => ({ ...prev, edgeLightingEnabled: false }));
            await ackReply(`Thik chha ${boss}, border light off garidiye.`);
            return;
          }
          case 'vibrate': {
            triggerMobileVibrate();
            await ackReply(`Phone vibrate garidiye ${boss}.`);
            return;
          }
          case 'battery_status': {
            const report = await readBatteryReport();
            await ackReply(report);
            return;
          }
          case 'network_status': {
            const report = readNetworkReport();
            await ackReply(report);
            return;
          }
          case 'set_timer': {
            const secs = cmd.seconds ?? 30;
            setTimerLeft(secs);
            const mins = Math.floor(secs / 60);
            const rem = secs % 60;
            const label = mins > 0 ? `${mins} minute ${rem > 0 ? `${rem} second` : ''}`.trim() : `${secs} second`;
            await ackReply(`Thik chha ${boss}, ${label} ko timer set garidiye.`);
            return;
          }
          case 'call_phone': {
            const num = cmd.target || settings.phoneNumber || '9704227689';
            triggerExternalUri(`tel:${num}`);
            await ackReply(`Hajur ${boss}, ${num} ma call dial gardai chhu.`);
            return;
          }
          case 'send_sms': {
            const num = cmd.target || '';
            const body = encodeURIComponent(cmd.query || '');
            triggerExternalUri(`sms:${num}?body=${body}`);
            await ackReply(`Hajur ${boss}, SMS message kholdeko chhu.`);
            return;
          }
          case 'open_whatsapp': {
            const num = cmd.target || '';
            const text = encodeURIComponent(cmd.query || '');
            triggerExternalUri(num ? `https://wa.me/${num}?text=${text}` : `https://wa.me/?text=${text}`);
            await ackReply(`Hajur ${boss}, WhatsApp kholdeko chhu.`);
            return;
          }
          case 'open_youtube': {
            const qSearch = encodeURIComponent(cmd.query || 'Nepali song');
            triggerExternalUri(`https://www.youtube.com/results?search_query=${qSearch}`);
            await ackReply(`Hajur ${boss}, YouTube ma ${cmd.query} kholdeko chhu.`);
            return;
          }
          case 'web_search': {
            const searchQuery = cmd.query || q;
            openView('browser', searchQuery);
            await ackReply(`Hajur ${boss}, ${searchQuery} search gardai chhu.`);
            return;
          }
          default:
            return;
        }
      };

      if (intent.kind === 'stop_assistant') {
        activeFlagRef.current = false;
        pausedForSpeechRef.current = false;
        stopMediaAudio();
        micCleanupRef.current?.();
        micCleanupRef.current = null;
        recognitionRef.current?.stop?.();
        recognitionRef.current = null;
        setRunState('idle');
        const byeText = `Hajur ${settings.userName || 'Boss'}, ma standby ma baseko chhu.`;
        setVoiceLog((prev) => [
          ...prev.slice(-18),
          { id: `vr-${Date.now()}`, speaker: 'roshni', text: byeText },
        ]);
        pushNotice('ROSHNI turned off by command.');
        return;
      }

      if (intent.kind === 'mobile_control' && intent.mobileControl) {
        await runMobileControl(intent.mobileControl);
        return;
      }

      if (intent.kind === 'add_rule' && intent.ruleText) {
        const nextRule: RoshniRule = {
          id: `rule-${Date.now()}`,
          text: intent.ruleText,
          enabled: true,
          createdAt: new Date().toISOString(),
        };
        setRules((prev) => [nextRule, ...prev]);
        await ackReply(`Hajur ${settings.userName || 'Boss'}, naya rule save bhayo: "${intent.ruleText}"`);
        return;
      }

      if (intent.kind === 'studio' && intent.studioId) {
        const meta = STUDIOS_CATALOG.find((s) => s.id === intent.studioId);
        if (!entitlement?.hasPremiumFeaturesAccess && !entitlement?.hasActiveSubscription) {
          const lockedAck = `Hajur ${settings.userName || 'Boss'}, ${meta?.title ?? intent.studioId} locked chha. Kunaipani Subscription Plan kinnuhos wa License Key active garnuhos.`;
          await ackReply(lockedAck);
          openView(intent.studioId, intent.taskPrompt);
          return;
        }
        const ack = `Hajur ${settings.userName || 'Boss'}, ${meta?.title ?? intent.studioId} kholdekai chhu.`;
        setVoiceLog((prev) => [...prev.slice(-18), { id: `vr-${Date.now()}`, speaker: 'roshni', text: ack }]);
        pushNotice(`Voice executed: ${meta?.title}`);
        openView(intent.studioId, intent.taskPrompt);
        return;
      }

      if (intent.kind === 'core_view' && intent.coreView) {
        if (isSubscriptionOnlyView(intent.coreView) && !entitlement?.hasActiveSubscription) {
          openView(intent.coreView);
          await ackReply(
            `Hajur ${settings.userName || 'Boss'}, yo feature Subscription Plan ma matra khulchha. Free ma daily 10 minute Voice ra Chat matra chalchha.`
          );
          return;
        }
        openView(intent.coreView);
        const ack = `Hajur ${settings.userName || 'Boss'}, ${intent.coreView} kholdeko chhu.`;
        setVoiceLog((prev) => [...prev.slice(-18), { id: `vr-${Date.now()}`, speaker: 'roshni', text: ack }]);
        return;
      }

      // Direct Voice Mode: respond directly by voice in ONE step (never write to Chat view)
      if (
        shouldStayInVoiceMode({
          source,
          activeView,
          runState: activeFlagRef.current ? 'active' : runState,
          intentKind: intent.kind,
        })
      ) {
        await runDirectVoiceTurn(q);
        return;
      }

      // Text query typed from Home while Voice Assistant is off -> switch to Chat & reply
      openView('chat');
      await sendChatMessage(q, undefined, { voiceMode: false, speakReply: false });
    },
    [activeView, entitlement?.hasActiveSubscription, entitlement?.hasPremiumFeaturesAccess, openView, pushNotice, runDirectVoiceTurn, runState, sendChatMessage, setRules, settings.phoneNumber, settings.userName, setSettings, speakResponse]
  );

  studioCommandHandlerRef.current = (cmd: string, source: 'voice' | 'text' = 'voice') => {
    void executeCommand(cmd, source);
  };

  // Silent Continuous Mic Capture + Web Audio VAD (only when Voice Assistant mic session is explicitly active)
  const isAssistantOn = voiceSessionActive;
  useEffect(() => {
    if (!isAssistantOn || !activeFlagRef.current) {
      activeFlagRef.current = false;
      pausedForSpeechRef.current = false;
      if (silenceCommitTimerRef.current) {
        window.clearTimeout(silenceCommitTimerRef.current);
        silenceCommitTimerRef.current = null;
      }
      interimTextRef.current = '';
      micCleanupRef.current?.();
      micCleanupRef.current = null;
      recognitionRef.current?.stop?.();
      recognitionRef.current = null;
      return;
    }

    let cancelled = false;

    const startSpeechRecognitionFallback = () => {
      const SpeechRec =
        (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

      if (!SpeechRec || recognitionRef.current || cancelled) return;

      let restartTimer: number | null = null;
      const commitUtterance = (raw: string) => {
        const cleaned = raw.trim();
        if (!cleaned || pausedForSpeechRef.current) return;
        const now = Date.now();
        if (lastCommittedRef.current.text === cleaned && now - lastCommittedRef.current.at < 2000) return;
        lastCommittedRef.current = { text: cleaned, at: now };
        interimTextRef.current = '';
        if (silenceCommitTimerRef.current) {
          window.clearTimeout(silenceCommitTimerRef.current);
          silenceCommitTimerRef.current = null;
        }
        studioCommandHandlerRef.current(cleaned, 'voice');
      };

      try {
        const rec = new SpeechRec() as {
          continuous: boolean;
          interimResults: boolean;
          maxAlternatives?: number;
          lang: string;
          onresult: (ev: {
            resultIndex?: number;
            results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
          }) => void;
          onend: () => void;
          onerror: (ev?: { error?: string }) => void;
          start: () => void;
          stop: () => void;
          abort?: () => void;
        };
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 3;
        rec.lang = settings.language === 'English' ? 'en-US' : 'hi-IN';

        rec.onresult = (ev) => {
          if (pausedForSpeechRef.current) return;
          const startIdx = typeof ev.resultIndex === 'number' ? ev.resultIndex : ev.results.length - 1;
          let finalChunk = '';
          let interimChunk = '';
          for (let i = startIdx; i < ev.results.length; i++) {
            const item = ev.results[i];
            const text = item?.[0]?.transcript?.trim() ?? '';
            if (!text) continue;
            if (item.isFinal) finalChunk += (finalChunk ? ' ' : '') + text;
            else interimChunk += (interimChunk ? ' ' : '') + text;
          }
          if (finalChunk) {
            commitUtterance(finalChunk);
            return;
          }
          if (interimChunk) {
            interimTextRef.current = interimChunk;
            if (silenceCommitTimerRef.current) window.clearTimeout(silenceCommitTimerRef.current);
            silenceCommitTimerRef.current = window.setTimeout(() => {
              if (interimTextRef.current && !pausedForSpeechRef.current) commitUtterance(interimTextRef.current);
            }, 500);
          }
        };

        rec.onerror = (ev) => {
          recEndedResolverRef.current?.();
          const errCode = ev?.error || '';
          if (errCode === 'not-allowed' || errCode === 'service-not-allowed') return;
          if (activeFlagRef.current && !pausedForSpeechRef.current) {
            restartTimer = window.setTimeout(() => {
              if (activeFlagRef.current && !pausedForSpeechRef.current) {
                try {
                  rec.start();
                } catch {
                  // ignore
                }
              }
            }, 320);
          }
        };

        rec.onend = () => {
          recEndedResolverRef.current?.();
          if (activeFlagRef.current && !pausedForSpeechRef.current) {
            restartTimer = window.setTimeout(() => {
              if (activeFlagRef.current && !pausedForSpeechRef.current) {
                try {
                  rec.start();
                } catch {
                  // ignore
                }
              }
            }, 220);
          }
        };

        rec.start();
        recognitionRef.current = rec;
        micCleanupRef.current = () => {
          if (restartTimer) window.clearTimeout(restartTimer);
          rec.stop();
        };
      } catch {
        // ignore if unsupported
      }
    };

    const startSilentMicVad = async () => {
      if (cancelled || !activeFlagRef.current || pausedForSpeechRef.current || micCleanupRef.current) {
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        startSpeechRecognitionFallback();
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: getMediaMicConstraints(),
        });

        if (cancelled || !activeFlagRef.current || pausedForSpeechRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) {
          stream.getTracks().forEach((t) => t.stop());
          startSpeechRecognitionFallback();
          return;
        }

        const audioCtx = new AudioCtx({ latencyHint: 'playback' });
        const source = audioCtx.createMediaStreamSource(stream);
        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        const silentGain = audioCtx.createGain();
        silentGain.gain.value = 0;

        let noiseFloor = 0.008;
        let inSpeech = false;
        let lastSpeechAt = 0;
        let speechStartAt = 0;
        const preRoll: Float32Array[] = [];
        let speechFrames: Float32Array[] = [];

        processor.onaudioprocess = (ev) => {
          if (!activeFlagRef.current || pausedForSpeechRef.current) {
            inSpeech = false;
            speechFrames = [];
            return;
          }

          const input = ev.inputBuffer.getChannelData(0);
          const copy = new Float32Array(input.length);
          copy.set(input);
          const rms = computeRmsLevel(copy);
          const now = Date.now();
          const triggerLevel = Math.max(0.015, noiseFloor * 2.2);

          if (!inSpeech) {
            noiseFloor = Math.min(0.03, Math.max(0.004, noiseFloor * 0.96 + rms * 0.04));
            preRoll.push(copy);
            if (preRoll.length > 5) preRoll.shift();

            if (rms >= triggerLevel) {
              inSpeech = true;
              speechStartAt = now;
              lastSpeechAt = now;
              speechFrames = [...preRoll];
              preRoll.length = 0;
            }
            return;
          }

          speechFrames.push(copy);
          if (rms >= Math.max(0.011, noiseFloor * 1.5)) {
            lastSpeechAt = now;
          }

          const silenceElapsed = now - lastSpeechAt;
          const totalElapsed = now - speechStartAt;

          if (silenceElapsed >= 620 || totalElapsed >= 11500) {
            const captured = speechFrames;
            const spokeLongEnough = lastSpeechAt - speechStartAt >= 200;
            inSpeech = false;
            speechFrames = [];

            if (spokeLongEnough && captured.length > 0) {
              let totalLen = 0;
              for (const f of captured) totalLen += f.length;
              const merged = new Float32Array(totalLen);
              let off = 0;
              for (const f of captured) {
                merged.set(f, off);
                off += f.length;
              }
              const pcm16k = downsampleFloat32To16kPcm(merged, audioCtx.sampleRate);
              const wavBytes = encode16kPcmToWavBytes(pcm16k);
              const wavBase64 = uint8ToBase64(wavBytes);
              void voiceAudioHandlerRef.current(wavBase64);
            }
          }
        };

        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(audioCtx.destination);

        micCleanupRef.current = () => {
          try {
            processor.disconnect();
            source.disconnect();
            silentGain.disconnect();
          } catch {
            // ignore
          }
          stream.getTracks().forEach((t) => t.stop());
          void audioCtx.close().catch(() => {});
        };
      } catch {
        // Headless test environment or mic permission unavailable — stay silently active for text prompts
      }
    };

    startMicCaptureRef.current = () => {
      if (!cancelled && activeFlagRef.current && !pausedForSpeechRef.current) {
        void startSilentMicVad();
      }
    };

    if (!pausedForSpeechRef.current) {
      startMicCaptureRef.current();
    }

    return () => {
      cancelled = true;
      startMicCaptureRef.current = () => {};
      if (silenceCommitTimerRef.current) {
        window.clearTimeout(silenceCommitTimerRef.current);
        silenceCommitTimerRef.current = null;
      }
      if (!activeFlagRef.current) {
        micCleanupRef.current?.();
        micCleanupRef.current = null;
        recognitionRef.current?.stop?.();
        recognitionRef.current = null;
      }
    };
  }, [isAssistantOn, settings.language]);

  // Periodic 10s heartbeat while Voice Assistant is ON to deduct from shared 10-min daily free trial
  const isLicensed = Boolean(entitlement?.activeLicense);
  useEffect(() => {
    if (!isAssistantOn || isLicensed) return;
    const id = window.setInterval(() => {
      void recordTrialHeartbeat('voice', 10)
        .then((next) => {
          if (!next) return;
          setEntitlement(next);
          if (!next.canUseAi) {
            activeFlagRef.current = false;
            setVoiceSessionActive(false);
            pausedForSpeechRef.current = false;
            stopMediaAudio();
            micCleanupRef.current?.();
            micCleanupRef.current = null;
            recognitionRef.current?.stop?.();
            recognitionRef.current = null;
            setRunState('idle');
            pushNotice('Daily 10-minute free trial finished. Activate a License Key or Upgrade.');
            openView('license');
          }
        })
        .catch(() => {});
    }, 10000);
    return () => window.clearInterval(id);
  }, [isAssistantOn, isLicensed, openView, pushNotice]);

  const toggleAssistant = useCallback(() => {
    if (runState === 'idle') {
      if (entitlement && !entitlement.canUseAi) {
        pushNotice('Daily 10-minute free trial finished. Activate a License Key or Upgrade to unlock Voice & Text.');
        openView('license');
        return;
      }
      const cueText = getActivationCuePhrase('on', settings.activationSound);
      primeMediaAudio();
      activeFlagRef.current = true;
      setVoiceSessionActive(true);
      pausedForSpeechRef.current = Boolean(cueText);
      setRunState('active');
      pushNotice('ROSHNI active.');
      if (cueText) {
        void playVoiceCue(cueText, settings.voiceName || 'Aoede')
          .catch(() => {})
          .finally(() => {
            pausedForSpeechRef.current = false;
            if (activeFlagRef.current) {
              startMicCaptureRef.current();
            }
          });
      }
    } else {
      const cueText = getActivationCuePhrase('off', settings.activationSound);
      activeFlagRef.current = false;
      setVoiceSessionActive(false);
      pausedForSpeechRef.current = false;
      stopMediaAudio();
      micCleanupRef.current?.();
      micCleanupRef.current = null;
      recognitionRef.current?.stop?.();
      recognitionRef.current = null;
      setRunState('idle');
      pushNotice('ROSHNI stopped.');
      if (cueText) {
        window.setTimeout(() => {
          if (!activeFlagRef.current) {
            void playVoiceCue(cueText, settings.voiceName || 'Aoede');
          }
        }, 140);
      }
    }
  }, [entitlement, openView, pushNotice, runState, settings.activationSound, settings.voiceName]);

  const saveCreation = useCallback(
    (item: Omit<SavedCreation, 'id' | 'createdAt'>) => {
      const entry: SavedCreation = {
        ...item,
        id: `cr-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      setCreations((prev) => [entry, ...prev]);
      pushNotice(`Saved "${item.title}" to Yaadein.`);
    },
    [pushNotice, setCreations]
  );

  const getMeta = (id: StudioId) => STUDIOS_CATALOG.find((s) => s.id === id)!;

  return (
    <div
      data-testid="roshni-app-root"
      data-assistant-active={runState !== 'idle' ? 'true' : 'false'}
      className="w-full sm:max-w-[420px] sm:mx-auto min-h-[100dvh] relative overflow-x-hidden text-slate-900 dark:text-slate-100 transition-colors duration-200 sm:shadow-2xl sm:border-x sm:border-white/40 dark:sm:border-slate-800/70 sm:rounded-[28px]"
    >
      {/* Google Gemini Running 4-Edge Border Lighting when ROSHNI is active */}
      <EdgeLightingOverlay enabled={settings.edgeLightingEnabled} runState={runState} />
      <OfflineIndicator />

      {/* Screen Flashlight Overlay (Mobile Control fallback) */}
      {screenTorch && (
        <div className="fixed inset-0 z-[10000] bg-white flex flex-col items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => {
              void setHardwareTorch(false);
              setScreenTorch(false);
            }}
            className="px-6 py-3 rounded-full bg-slate-900 text-white text-sm font-bold shadow-lg cursor-pointer"
          >
            Off Flashlight
          </button>
        </div>
      )}

      {/* Live Voice Timer Pill */}
      {timerLeft !== null && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-40 neu-card px-4 py-1.5 rounded-full text-xs font-bold text-blue-700 dark:text-sky-300 flex items-center gap-2">
          <span>
            Timer: {Math.floor(timerLeft / 60)}:{String(timerLeft % 60).padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={() => setTimerLeft(null)}
            className="text-rose-600 font-bold cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {showLaunchSplash && (
        <LaunchSplashScreen onFinish={() => setShowLaunchSplash(false)} />
      )}

      {!showLaunchSplash && !settings.aiSetupCompleted && (
        <AiPersonalizationModal
          initialSettings={settings}
          userEmail={firebaseUser?.email ?? null}
          isSuperAdmin={canAccessSuperAdmin}
          authBusy={authBusy}
          authError={authError}
          onSignInGoogle={handleSignInGoogle}
          onComplete={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
        />
      )}

      <NavigationChrome
        activeView={activeView}
        runState={runState}
        notifications={notifications}
        branding={entitlement?.branding}
        assistantNameOverride={settings.assistantName}
        entitlement={entitlement}
        showSuperAdminMenu={canAccessSuperAdmin}
        userEmail={firebaseUser?.email ?? null}
        authBusy={authBusy}
        authError={authError}
        onSignInGoogle={() => void handleSignInGoogle()}
        onSignOutGoogle={() => void handleSignOutGoogle()}
        onNavigate={(v) => openView(v)}
        onToggleAssistant={toggleAssistant}
      />

      <main className="relative z-10">
        {activeView === 'home' && (
          <HomeView
            settings={settings}
            runState={runState}
            branding={entitlement?.branding}
            entitlement={entitlement}
            onToggleAssistant={toggleAssistant}
            onSubmitPrompt={(q) => void executeCommand(q, runState !== 'idle' ? 'voice' : 'text')}
            onNavigate={(v, p) => openView(v, p)}
          />
        )}

        {activeView === 'studio-hub' && (
          <StudioHub
            hasPremiumFeaturesAccess={Boolean(
              entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription
            )}
            onOpenStudio={(id) => openView(id)}
            onRunVoiceCommand={(cmd) => void executeCommand(cmd, 'voice')}
            onUnlockPremium={() => openView('license')}
          />
        )}

        {activeView === 'chat' && (
          <ChatView
            messages={messages}
            settings={settings}
            rules={rules}
            entitlement={entitlement}
            onOpenLicense={() => openView('license')}
            onSendMessage={async (text, att) => {
              await sendChatMessage(text, att, { voiceMode: false, speakReply: false });
            }}
            onOpenStudio={(id, p) => openView(id, p)}
            onSpeakText={speakResponse}
            isBusy={runState === 'thinking'}
          />
        )}

        {activeView === 'license' && entitlement && (
          <LicenseSubscriptionView
            entitlement={entitlement}
            firebaseUser={firebaseUser}
            onEntitlementUpdated={(next) => setEntitlement(next)}
            onRefreshEntitlement={refreshEntitlement}
            onOpenStudios={() => openView('studio-hub')}
            onOpenAdmin={() => openView('admin')}
          />
        )}

        {activeView === 'admin' && canAccessSuperAdmin && entitlement && (
          <AdminDashboardView
            firebaseUser={firebaseUser}
            entitlement={entitlement}
            onRefreshEntitlement={refreshEntitlement}
          />
        )}

        {activeView === 'scan' && (
          <ScanView
            assistantName={settings.assistantName}
            onThinkingChange={handleThinkingChange}
          />
        )}

        {activeView === 'yaadein' && (
          <YaadeinView
            memories={memories}
            creations={creations}
            rules={rules}
            onAddMemory={(m) =>
              setMemories((prev) => [
                { ...m, id: `mem-${Date.now()}`, createdAt: new Date().toISOString() },
                ...prev,
              ])
            }
            onDeleteMemory={(id) => setMemories((prev) => prev.filter((m) => m.id !== id))}
            onOpenCreation={(item) => openView(item.studioId, item.prompt, item.payload)}
            onDeleteCreation={(id) => setCreations((prev) => prev.filter((c) => c.id !== id))}
            onRunRoutine={(p) => void executeCommand(p)}
            onRestoreBackup={(b) => {
              setRules(b.rules);
              setMemories(b.memories);
              setCreations(b.creations);
            }}
          />
        )}

        {activeView === 'settings' && (
          <SettingsView
            settings={settings}
            onUpdate={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            showSuperAdminPanel={canAccessSuperAdmin}
            ownerEmail={firebaseUser?.email ?? null}
            onOpenAdminPanel={() => openView('admin')}
          />
        )}

        {activeView === 'rules' && (
          <RulesView
            rules={rules}
            onAddRule={(text) =>
              setRules((prev) => [
                { id: `rule-${Date.now()}`, text, enabled: true, createdAt: new Date().toISOString() },
                ...prev,
              ])
            }
            onToggleRule={(id) =>
              setRules((prev) => prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)))
            }
            onDeleteRule={(id) => setRules((prev) => prev.filter((r) => r.id !== id))}
          />
        )}

        {/* Subscription-Only Core Modules (Markets, Documents, Terminal, Browser, BHAPUMA Home) */}
        {isSubscriptionOnlyView(activeView) && !entitlement?.hasActiveSubscription && (
          <div data-testid="subscription-gate-screen" className="w-full px-3 pt-2 pb-24 space-y-4">
            <button
              type="button"
              onClick={() => openView('home')}
              className="neu-pill px-3.5 py-2 rounded-full text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Home
            </button>

            <div className="neu-card rounded-3xl p-5 border border-blue-400/35 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-blue-500/15 text-blue-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-[10px] font-mono font-bold text-blue-600 dark:text-sky-300 uppercase">
                    Subscription Plan Required
                  </div>
                  <h1 className="text-lg font-extrabold text-slate-900 dark:text-white capitalize">
                    {activeView === 'roshni-home' ? 'BHAPUMA Home' : activeView} Locked
                  </h1>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Without a Subscription Plan, you get <strong>10 minutes/day Free</strong> for <strong>Voice Command &amp; Text Chat only</strong>.
                  </p>
                </div>
              </div>

              <div className="neu-inset rounded-2xl p-3.5 space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                <p className="font-bold text-slate-900 dark:text-white">
                  Unlock with Subscription Plan or Activate a License Key
                </p>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  Every Subscription Plan (NPR 111–9,631) or License Key unlocks EVERYTHING: unlimited Voice &amp; Chat, all 18+ Creation Studios, Markets, Documents, Terminal, Browser, and BHAPUMA Home.
                </p>
              </div>

              <button
                type="button"
                onClick={() => openView('license')}
                data-testid="sub-gate-go-plans-btn"
                className="neu-btn-blue w-full py-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Unlock className="w-4 h-4" />
                Activate License Key or Subscribe (NPR 111+)
              </button>
            </div>
          </div>
        )}

        {entitlement?.hasActiveSubscription && activeView === 'terminal' && (
          <TerminalView onExecuteVoiceCommand={(q) => void executeCommand(q)} />
        )}
        {entitlement?.hasActiveSubscription && activeView === 'browser' && (
          <BrowserView onOpenResearch={(q) => openView('research-assistant', q)} />
        )}
        {entitlement?.hasActiveSubscription && activeView === 'roshni-home' && (
          <RoshniHomeView onNavigate={(v) => openView(v)} />
        )}
        {entitlement?.hasActiveSubscription && activeView === 'markets' && (
          <MarketsView onOpenResearch={(q) => openView('research-assistant', q)} />
        )}
        {entitlement?.hasActiveSubscription && activeView === 'documents' && (
          <DocumentsView
            hasPremiumFeaturesAccess={Boolean(
              entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription
            )}
            onNavigate={(v) => openView(v)}
          />
        )}
        {activeView === 'pc-link' && <PcLinkView onNavigate={(v) => openView(v)} />}

        {/* 18 Creation Studios (unlocked by any Subscription Plan or License Key) */}
        {(() => {
          const activeStudioMeta = STUDIOS_CATALOG.find((s) => s.id === activeView);
          if (!activeStudioMeta) return null;
          const canOpenStudio = Boolean(
            entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription
          );
          if (!canOpenStudio) {
            return (
              <div data-testid="premium-studio-lock-screen" className="w-full px-3 pt-2 pb-24 space-y-4">
                <button
                  type="button"
                  onClick={() => openView('studio-hub')}
                  className="neu-pill px-3.5 py-2 rounded-full text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to PREMIUM BHAPUMA STUDIO
                </button>

                <div className="neu-card rounded-3xl p-5 border border-amber-400/40 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <div className="text-[10px] font-mono font-bold text-amber-600 dark:text-amber-300 uppercase">
                        Studio #{String(activeStudioMeta.number).padStart(2, '0')} · Locked
                      </div>
                      <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
                        {activeStudioMeta.title}
                      </h1>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {activeStudioMeta.description}
                      </p>
                    </div>
                  </div>

                  <div className="neu-inset rounded-2xl p-3.5 space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                    <p className="font-bold text-slate-900 dark:text-white">
                      Subscription Plan or License Key Required
                    </p>
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      Every Subscription Plan (NPR 111–9,631) and License Key unlocks all 18 Creation Studios automatically — no separate purchase is required.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openView('license')}
                    data-testid="locked-studio-go-purchase-btn"
                    className="neu-btn-blue w-full py-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Unlock className="w-4 h-4" />
                    Subscribe (NPR 111+) or Activate Key
                  </button>
                </div>
              </div>
            );
          }
          return null;
        })()}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'android-builder' && (
          <AndroidBuilderStudio
            key={studioLaunch.nonce}
            meta={getMeta('android-builder')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'website-builder' && (
          <WebsiteBuilderStudio
            key={studioLaunch.nonce}
            meta={getMeta('website-builder')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'maps-explorer' && (
          <MapsExplorerStudio
            key={studioLaunch.nonce}
            meta={getMeta('maps-explorer')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'game-creator' && (
          <GameCreatorStudio
            key={studioLaunch.nonce}
            meta={getMeta('game-creator')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'three-studio' && (
          <ThreeDStudio
            key={studioLaunch.nonce}
            meta={getMeta('three-studio')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'xr-studio' && (
          <ThreeDStudio
            key={studioLaunch.nonce}
            meta={getMeta('xr-studio')}
            isXr
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'image-generator' && (
          <ImageGeneratorStudio
            key={studioLaunch.nonce}
            meta={getMeta('image-generator')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'video-creator' && (
          <VideoCreatorStudio
            key={studioLaunch.nonce}
            meta={getMeta('video-creator')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'music-creator' && (
          <MusicCreatorStudio
            key={studioLaunch.nonce}
            meta={getMeta('music-creator')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'tts-studio' && (
          <TtsStudio
            key={studioLaunch.nonce}
            meta={getMeta('tts-studio')}
            initialPrompt={studioLaunch.prompt}
            defaultVoiceName={settings.voiceName}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'voice-assistant' && (
          <VoiceAssistantStudio
            meta={getMeta('voice-assistant')}
            runState={runState}
            voiceName={settings.voiceName}
            homeOrbMode={settings.homeOrbMode}
            homeOrbImageUrl={settings.homeOrbImageUrl}
            homeOrbRingEnabled={settings.homeOrbRingEnabled !== false}
            onToggleAssistant={toggleAssistant}
            onVoiceCommand={(q) => void executeCommand(q, 'voice')}
            onTestVoice={() =>
              void speakResponse(
                `Hajur ${settings.userName || 'Boss'}, namaste! Ma ${settings.assistantName || 'ROSHNI'} hoon, BHARAT PUN MAGAR ra BHAPUMA ko realistic ${settings.aiGender === 'male' ? 'male' : 'female'} voice assistant. Tapai ko lagi ke sewa garna sakchhu?`
              )
            }
            transcriptLog={voiceLog}
            onBack={() => openView('home')}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'code-generator' && (
          <CodeGeneratorStudio
            key={studioLaunch.nonce}
            meta={getMeta('code-generator')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'design-studio' && (
          <DesignStudio
            key={studioLaunch.nonce}
            meta={getMeta('design-studio')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'database-builder' && (
          <DatabaseBuilderStudio
            key={studioLaunch.nonce}
            meta={getMeta('database-builder')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'smart-lock' && (
          <SmartLockStudio
            key={studioLaunch.nonce}
            meta={getMeta('smart-lock')}
            devices={smartLocks}
            logs={smartLockLogs}
            onUpdateDevices={setSmartLocks}
            onAddLog={(entry) =>
              setSmartLockLogs((prev) => [
                {
                  ...entry,
                  id: `lk-${Date.now()}`,
                  timestamp: new Date().toLocaleTimeString(),
                },
                ...prev.slice(0, 29),
              ])
            }
            initialPrompt={studioLaunch.prompt}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'file-analyzer' && (
          <FileAnalyzerStudio
            key={studioLaunch.nonce}
            meta={getMeta('file-analyzer')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'workspace-tools' && (
          <WorkspaceToolsStudio
            key={studioLaunch.nonce}
            meta={getMeta('workspace-tools')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
        {(entitlement?.hasPremiumFeaturesAccess || entitlement?.hasActiveSubscription) && activeView === 'research-assistant' && (
          <ResearchAssistantStudio
            key={studioLaunch.nonce}
            meta={getMeta('research-assistant')}
            initialPrompt={studioLaunch.prompt}
            initialPayload={studioLaunch.payload}
            onBack={() => openView('studio-hub')}
            onSaveCreation={saveCreation}
            onThinkingChange={handleThinkingChange}
          />
        )}
      </main>
    </div>
  );
}
