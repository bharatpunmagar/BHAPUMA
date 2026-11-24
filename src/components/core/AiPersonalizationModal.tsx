import { useEffect, useState, type FormEvent } from 'react';
import {
  Camera,
  Check,
  LogIn,
  MapPin,
  Mic,
  Bell,
  Play,
  RefreshCw,
  Server,
  ShieldCheck,
  User,
  Volume2,
} from 'lucide-react';
import type { RoshniSettings } from '../../types/roshni';
import {
  AI_NAME_SUGGESTIONS,
  FEMALE_VOICES,
  getDefaultAiNameForGender,
  getDefaultVoiceForGender,
  inferGenderFromExampleName,
  inferGenderFromVoice,
  MALE_VOICES,
  resolvePersonalizationOnGenderChange,
  sanitizeAssistantName,
  type AiGender,
  type AiVoiceName,
} from '../../utils/aiPersonalization';
import {
  hasAndroidNativeBridge,
  openAndroidNotificationAccess,
  prewarmOfflineNepaliVoiceCache,
  readSetupPermissionStatus,
  requestAllInitialSetupPermissions,
  requestOneTimeSetupPermissions,
  type SetupPermissionStatus,
} from '../../utils/deviceCompanion';
import { playRoshniVoice, primeMediaAudio } from '../../utils/audioPlayer';
import {
  getSavedCustomServerUrl,
  probeRoshniServerHealth,
  saveCustomServerUrl,
  type ServerHealthSnapshot,
} from '../../utils/serverConnection';

interface AiPersonalizationModalProps {
  initialSettings: RoshniSettings;
  userEmail?: string | null;
  isSuperAdmin?: boolean;
  authBusy?: boolean;
  authError?: string | null;
  onSignInGoogle?: () => Promise<void> | void;
  onComplete: (patch: Partial<RoshniSettings>) => void;
}

export function AiPersonalizationModal({
  initialSettings,
  userEmail,
  isSuperAdmin = false,
  authBusy = false,
  authError = null,
  onSignInGoogle,
  onComplete,
}: AiPersonalizationModalProps) {
  const startingGender: AiGender =
    initialSettings.aiGender ?? inferGenderFromVoice(initialSettings.voiceName);
  const [aiGender, setAiGender] = useState<AiGender>(startingGender);
  const [assistantName, setAssistantName] = useState<string>(
    initialSettings.assistantName?.trim() || getDefaultAiNameForGender(startingGender)
  );
  const [voiceName, setVoiceName] = useState<AiVoiceName>(
    initialSettings.voiceName || getDefaultVoiceForGender(startingGender)
  );
  const [previewingVoice, setPreviewingVoice] = useState(false);

  const [serverHealth, setServerHealth] = useState<ServerHealthSnapshot | null>(null);
  const [checkingServer, setCheckingServer] = useState(true);
  const [showCustomServer, setShowCustomServer] = useState<boolean>(() => Boolean(getSavedCustomServerUrl()));
  const [customServerInput, setCustomServerInput] = useState<string>(() => getSavedCustomServerUrl());
  const [serverFeedback, setServerFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [permStatus, setPermStatus] = useState<SetupPermissionStatus>({
    notifications: 'prompt',
    microphone: 'prompt',
    camera: 'prompt',
    location: 'prompt',
    notificationListener: 'unsupported',
  });
  const [grantingPerms, setGrantingPerms] = useState(false);

  const checkServer = async (explicitUrl?: string) => {
    setCheckingServer(true);
    try {
      const snap = await probeRoshniServerHealth(explicitUrl);
      setServerHealth(snap);
      return snap;
    } finally {
      setCheckingServer(false);
    }
  };

  const refreshPermStatus = async () => {
    const status = await readSetupPermissionStatus();
    setPermStatus(status);
  };

  useEffect(() => {
    void checkServer();
    void refreshPermStatus();
  }, []);

  const handleSaveCustomServer = async (reset = false) => {
    setServerFeedback(null);
    const saved = saveCustomServerUrl(reset ? '' : customServerInput);
    if (!saved.ok) {
      setServerFeedback({ type: 'err', text: saved.error || 'Enter a valid https:// server URL.' });
      return;
    }
    if (reset) {
      setCustomServerInput('');
    }
    const snap = await checkServer(saved.normalized);
    if (snap.online) {
      setServerFeedback({
        type: 'ok',
        text: `Connected (${snap.model || 'Gemini 2.5 Flash'}) · Ready`,
      });
    } else {
      setServerFeedback({
        type: 'err',
        text: 'Server unreachable right now. Bundled offline English voice remains ready.',
      });
    }
  };

  const handleGrantAllPermissions = async () => {
    if (grantingPerms) return;
    setGrantingPerms(true);
    try {
      const res = await requestAllInitialSetupPermissions();
      setPermStatus(res.status);
    } finally {
      setGrantingPerms(false);
    }
  };

  const handleSelectGender = (nextGender: AiGender) => {
    const resolved = resolvePersonalizationOnGenderChange({
      nextGender,
      currentName: assistantName,
      currentVoice: voiceName,
    });
    setAiGender(resolved.aiGender);
    setAssistantName(resolved.assistantName);
    setVoiceName(resolved.voiceName);
  };

  const handleExamplePick = (exampleName: string) => {
    const inferredGender = inferGenderFromExampleName(exampleName, aiGender);
    setAssistantName(exampleName);
    if (inferredGender !== aiGender) {
      setAiGender(inferredGender);
      setVoiceName(getDefaultVoiceForGender(inferredGender));
    }
  };

  const handleVoicePreview = async () => {
    if (previewingVoice) return;
    primeMediaAudio();
    setPreviewingVoice(true);
    try {
      await playRoshniVoice({
        text: 'Hello, I am BHAPUMA AI, ready to help you.',
        voiceName,
      });
    } catch {
      // fallback already handled inside playRoshniVoice
    } finally {
      setPreviewingVoice(false);
    }
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const finalName = sanitizeAssistantName(assistantName, aiGender);
    void requestOneTimeSetupPermissions({ includeBrowserMediaAndLocation: false });
    void prewarmOfflineNepaliVoiceCache(voiceName);
    onComplete({
      aiGender,
      assistantName: finalName,
      voiceName,
      aiSetupCompleted: true,
    });
  };

  const voiceOptions = aiGender === 'male' ? MALE_VOICES : FEMALE_VOICES;
  const isNativeApk = hasAndroidNativeBridge();

  return (
    <div
      data-testid="ai-personalization-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-setup-title"
      className="fixed inset-0 sm:inset-y-0 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-[420px] sm:rounded-[28px] z-[9000] bg-slate-950/60 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 overflow-y-auto"
    >
      <form
        onSubmit={handleSave}
        className="w-full max-w-[392px] bg-[#e6eefc] dark:bg-[#131b2c] rounded-[28px] shadow-2xl border border-white/60 dark:border-slate-700/60 p-4 sm:p-5 space-y-3 my-auto"
      >
        <div className="text-center space-y-1">
          <div className="mx-auto w-11 h-11 rounded-2xl overflow-hidden bg-[#030612] shadow-md ring-1 ring-blue-300/40 flex items-center justify-center">
            <img
              src="/assets/aistudio/file_00000000f4448211968ddbb824714066_13770536.png"
              alt="BHAPUMA"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="text-[10px] font-mono font-bold tracking-widest uppercase text-blue-700 dark:text-sky-400">
            BHAPUMA AI INITIAL SETUP
          </div>
          <h2
            id="ai-setup-title"
            className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-snug"
          >
            Personalize Assistant, Server &amp; Permissions
          </h2>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            Configure your AI voice, optional custom hosted server, and all device permissions once upfront.
          </p>
        </div>

        {/* 1. AI Server Connection & Custom Hosted Server Option */}
        <div
          data-testid="setup-server-status-card"
          className="neu-inset rounded-2xl px-3.5 py-2.5 space-y-2 text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Server
                className={`w-4 h-4 shrink-0 ${
                  serverHealth?.online
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              />
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
                  {checkingServer
                    ? 'Checking BHAPUMA AI Server...'
                    : serverHealth?.online
                      ? `Online · ${serverHealth.model || 'Gemini 2.5 Flash'} Ready`
                      : 'Offline Mode · Bundled English Voice Ready'}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  API keys stay server-side · 10-min/day trial &amp; license protected
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void checkServer()}
              disabled={checkingServer}
              aria-label="Retry server check"
              className="neu-pill px-2.5 py-1 rounded-xl text-[10px] font-bold text-blue-700 dark:text-sky-300 flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${checkingServer ? 'animate-spin' : ''}`} />
              Check
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-slate-300/40 dark:border-slate-700/40">
            <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
              {customServerInput ? 'Custom Hosted Server Active' : 'Using Default BHAPUMA Cloud Server'}
            </span>
            <button
              type="button"
              data-testid="setup-custom-server-toggle"
              onClick={() => setShowCustomServer((v) => !v)}
              className="text-[10px] font-bold text-blue-700 dark:text-sky-300 underline cursor-pointer shrink-0"
            >
              {showCustomServer ? 'Hide Custom Server' : 'Use Own Server'}
            </button>
          </div>

          {showCustomServer && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[10px] leading-snug text-slate-600 dark:text-slate-300">
                To run on your own Gemini quota, deploy the BHAPUMA backend server with your server-side <code className="font-mono">GEMINI_API_KEY</code> env var and connect its URL below (keys are never entered in the app UI):
              </p>
              <div className="flex items-center gap-1.5">
                <input
                  type="url"
                  data-testid="setup-custom-server-input"
                  value={customServerInput}
                  onChange={(e) => setCustomServerInput(e.target.value)}
                  placeholder="https://your-bhapuma-server.run.app"
                  className="neu-card flex-1 min-w-0 rounded-xl px-2.5 py-1.5 text-[11px] font-mono text-slate-900 dark:text-white focus:outline-none"
                />
                <button
                  type="button"
                  data-testid="setup-custom-server-save-btn"
                  disabled={checkingServer}
                  onClick={() => void handleSaveCustomServer(false)}
                  className="neu-btn-blue px-2.5 py-1.5 rounded-xl text-[10px] font-bold shrink-0 cursor-pointer"
                >
                  Connect
                </button>
                {customServerInput && (
                  <button
                    type="button"
                    disabled={checkingServer}
                    onClick={() => void handleSaveCustomServer(true)}
                    className="neu-pill px-2 py-1.5 rounded-xl text-[10px] font-bold text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
                  >
                    Default
                  </button>
                )}
              </div>
              {serverFeedback && (
                <div
                  className={`text-[10px] font-semibold px-2 py-1 rounded-lg ${
                    serverFeedback.type === 'ok'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {serverFeedback.text}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. All Essential Permissions Setup Right at Startup */}
        <div
          data-testid="setup-permissions-card"
          className="neu-inset rounded-2xl px-3.5 py-2.5 space-y-2 text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                All Permissions Setup (One-Time)
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Allow Notifications, Mic, Camera &amp; Location upfront
              </div>
            </div>
            <button
              type="button"
              data-testid="setup-grant-all-permissions-btn"
              disabled={grantingPerms}
              onClick={() => void handleGrantAllPermissions()}
              className="neu-btn-blue px-2.5 py-1.5 rounded-xl text-[10px] font-bold shrink-0 cursor-pointer disabled:opacity-60"
            >
              {grantingPerms ? 'Allowing...' : 'Grant All'}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {[
              { id: 'notifications', label: 'Alerts', Icon: Bell, state: permStatus.notifications },
              { id: 'microphone', label: 'Mic', Icon: Mic, state: permStatus.microphone },
              { id: 'camera', label: 'Camera', Icon: Camera, state: permStatus.camera },
              { id: 'location', label: 'Location', Icon: MapPin, state: permStatus.location },
            ].map(({ id, label, Icon, state }) => {
              const granted = state === 'granted';
              return (
                <div
                  key={id}
                  data-testid={`setup-perm-${id}`}
                  className={`rounded-xl px-2 py-1.5 text-center border text-[10px] font-bold flex flex-col items-center gap-0.5 ${
                    granted
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                      : 'bg-white/40 dark:bg-slate-800/40 border-slate-300/40 dark:border-slate-700/40 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{label}</span>
                  <span className="text-[9px] font-mono opacity-80">
                    {granted ? 'OK' : state === 'denied' ? 'Off' : 'Ready'}
                  </span>
                </div>
              );
            })}
          </div>

          {isNativeApk && (
            <button
              type="button"
              data-testid="setup-message-listener-btn"
              onClick={() => openAndroidNotificationAccess()}
              className="neu-pill w-full py-1.5 px-3 rounded-xl text-[10px] font-bold text-blue-700 dark:text-sky-300 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Bell className="w-3 h-3" />
              {permStatus.notificationListener === 'granted'
                ? 'Message Notification Read Access: Granted'
                : 'Enable Cross-App Message Voice Alerts (Optional)'}
            </button>
          )}
        </div>

        {/* 3. Female AI vs Male AI */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="setup-gender-female"
            onClick={() => handleSelectGender('female')}
            className={`rounded-2xl p-2.5 text-left transition-transform active:scale-[0.99] cursor-pointer space-y-0.5 ${
              aiGender === 'female'
                ? 'neu-btn-blue text-white ring-2 ring-blue-300/70'
                : 'neu-card text-slate-800 dark:text-slate-100 hover:ring-1 hover:ring-blue-400'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold">Female AI</span>
              {aiGender === 'female' && <Check className="w-4 h-4 shrink-0" />}
            </div>
            <div
              className={`text-[10px] font-bold ${
                aiGender === 'female' ? 'text-white/95' : 'text-blue-700 dark:text-sky-400'
              }`}
            >
              ROSHNI · Aoede Voice
            </div>
          </button>

          <button
            type="button"
            data-testid="setup-gender-male"
            onClick={() => handleSelectGender('male')}
            className={`rounded-2xl p-2.5 text-left transition-transform active:scale-[0.99] cursor-pointer space-y-0.5 ${
              aiGender === 'male'
                ? 'neu-btn-blue text-white ring-2 ring-blue-300/70'
                : 'neu-card text-slate-800 dark:text-slate-100 hover:ring-1 hover:ring-blue-400'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold">Male AI</span>
              {aiGender === 'male' && <Check className="w-4 h-4 shrink-0" />}
            </div>
            <div
              className={`text-[10px] font-bold ${
                aiGender === 'male' ? 'text-white/95' : 'text-blue-700 dark:text-sky-400'
              }`}
            >
              ROSHAN · Puck Voice
            </div>
          </button>
        </div>

        {/* 4. Custom AI Name + Examples */}
        <div className="space-y-1.5">
          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
              Custom AI Assistant Name
            </span>
            <input
              type="text"
              data-testid="setup-ai-name-input"
              value={assistantName}
              onChange={(e) => setAssistantName(e.target.value)}
              placeholder={aiGender === 'male' ? 'ROSHAN' : 'ROSHNI'}
              maxLength={32}
              className="neu-inset w-full rounded-xl px-3 py-1.5 text-sm font-bold text-slate-900 dark:text-white focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap gap-1.5">
            {AI_NAME_SUGGESTIONS.map(({ name: example }) => {
              const selected = assistantName.trim().toLowerCase() === example.toLowerCase();
              return (
                <button
                  key={example}
                  type="button"
                  onClick={() => handleExamplePick(example)}
                  className={`px-2 py-0.5 rounded-xl text-[10px] font-semibold cursor-pointer ${
                    selected
                      ? 'neu-btn-blue text-white'
                      : 'neu-pill text-slate-700 dark:text-slate-200 hover:text-blue-600'
                  }`}
                >
                  {example}
                </button>
              );
            })}
          </div>
        </div>

        {/* 5. Voice Selector + Studio English Voice Preview */}
        <div className="space-y-1">
          <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
            Selected Voice ({aiGender === 'male' ? 'Male' : 'Female'})
          </span>
          <div className="flex items-center gap-2">
            <select
              data-testid="setup-ai-voice-select"
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value as AiVoiceName)}
              className="neu-inset flex-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none"
            >
              {voiceOptions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="setup-voice-preview-btn"
              disabled={previewingVoice}
              onClick={() => void handleVoicePreview()}
              className="neu-pill px-3 py-1.5 rounded-xl text-[11px] font-bold text-blue-700 dark:text-sky-300 flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Play className="w-3.5 h-3.5" />
              {previewingVoice ? 'Playing...' : 'Test Voice'}
            </button>
          </div>
        </div>

        {/* 6. Optional Google Account Sign-In */}
        {onSignInGoogle && (
          <div className="space-y-1">
            {userEmail ? (
              <div
                data-testid="setup-google-signedin-badge"
                className="neu-inset rounded-2xl px-3.5 py-2 text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2"
              >
                <span className="truncate">Signed in: {userEmail}</span>
                <span className="flex items-center gap-1 shrink-0">
                  {isSuperAdmin && (
                    <span
                      data-testid="setup-admin-ready-badge"
                      className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-sans font-extrabold uppercase"
                    >
                      Admin Panel Ready
                    </span>
                  )}
                  <Check className="w-4 h-4 shrink-0" />
                </span>
              </div>
            ) : (
              <button
                type="button"
                data-testid="setup-google-signin-btn"
                disabled={authBusy}
                onClick={() => void onSignInGoogle()}
                className="neu-pill w-full py-2 px-3.5 rounded-2xl text-xs font-bold text-blue-700 dark:text-sky-300 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" />
                {authBusy ? 'Signing in with Google...' : 'Sign in with Google (Optional)'}
              </button>
            )}
            {authError && (
              <div
                data-testid="setup-google-auth-error"
                className="rounded-xl bg-rose-500/15 px-3 py-1.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300"
              >
                {authError}
              </div>
            )}
          </div>
        )}

        <div
          data-testid="setup-offline-voice-note"
          className="neu-inset rounded-2xl px-3 py-2 flex items-start gap-2 text-left"
        >
          <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <p className="text-[10px] leading-snug text-slate-600 dark:text-slate-300">
            <strong className="text-slate-800 dark:text-slate-100">Free Offline English Alerts:</strong>{' '}
            Hourly chimes (&ldquo;It is 1 o&apos;clock.&rdquo;), battery, charger, internet &amp; incoming message alerts work offline in natural English.
          </p>
        </div>

        <button
          type="submit"
          data-testid="setup-save-continue-btn"
          className="neu-btn-blue w-full py-2.5 rounded-2xl text-xs font-extrabold tracking-wide cursor-pointer"
        >
          Save Setup &amp; Start
        </button>
      </form>
    </div>
  );
}

