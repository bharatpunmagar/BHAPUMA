import { useEffect, useState, type FormEvent } from 'react';
import { Bell, Check, LogIn, Play, RefreshCw, Server, User, Volume2 } from 'lucide-react';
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
  prewarmOfflineNepaliVoiceCache,
  requestOneTimeSetupPermissions,
} from '../../utils/deviceCompanion';
import { playRoshniVoice, primeMediaAudio } from '../../utils/audioPlayer';
import {
  probeRoshniServerHealth,
  type ServerHealthSnapshot,
} from '../../utils/serverConnection';

interface AiPersonalizationModalProps {
  initialSettings: RoshniSettings;
  userEmail?: string | null;
  authBusy?: boolean;
  authError?: string | null;
  onSignInGoogle?: () => Promise<void> | void;
  onComplete: (patch: Partial<RoshniSettings>) => void;
}

export function AiPersonalizationModal({
  initialSettings,
  userEmail,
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

  const checkServer = async () => {
    setCheckingServer(true);
    try {
      const snap = await probeRoshniServerHealth();
      setServerHealth(snap);
    } finally {
      setCheckingServer(false);
    }
  };

  useEffect(() => {
    void checkServer();
  }, []);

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
      const sampleText =
        aiGender === 'male'
          ? 'Namaste hajur, ma BHAPUMA AI taiyar chhu.'
          : 'नमस्ते हजुर, म भापुमा एआई तयार छु।';
      await playRoshniVoice({
        text: sampleText,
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
    void requestOneTimeSetupPermissions();
    void prewarmOfflineNepaliVoiceCache(voiceName);
    onComplete({
      aiGender,
      assistantName: finalName,
      voiceName,
      aiSetupCompleted: true,
    });
  };

  const voiceOptions = aiGender === 'male' ? MALE_VOICES : FEMALE_VOICES;

  return (
    <div
      data-testid="ai-personalization-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-setup-title"
      className="fixed inset-0 sm:inset-y-0 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-[420px] sm:rounded-[28px] z-[9000] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3.5 overflow-y-auto"
    >
      <form
        onSubmit={handleSave}
        className="w-full max-w-[390px] bg-[#e6eefc] dark:bg-[#131b2c] rounded-[28px] shadow-2xl border border-white/60 dark:border-slate-700/60 p-4 sm:p-5 space-y-3.5 my-auto"
      >
        <div className="text-center space-y-1.5">
          <div className="mx-auto w-12 h-12 rounded-2xl overflow-hidden bg-[#030612] shadow-md ring-1 ring-blue-300/40 flex items-center justify-center">
            <img
              src="/assets/aistudio/file_00000000f4448211968ddbb824714066_13770536.png"
              alt="BHAPUMA"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="text-[10px] font-mono font-bold tracking-widest uppercase text-blue-700 dark:text-sky-400">
            BHAPUMA AI SETUP
          </div>
          <h2
            id="ai-setup-title"
            className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-snug"
          >
            Choose Your Personal AI Assistant
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Select your companion, test the natural voice, sign in optionally, and start immediately.
          </p>
        </div>

        {/* Live AI Server Status Card */}
        <div
          data-testid="setup-server-status-card"
          className="neu-inset rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
        >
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
                    ? `Online · ${serverHealth.model || 'Gemini 2.5 Flash'} Active`
                    : 'Offline Local Mode · Free Bundled Voice Ready'}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                {serverHealth?.online
                  ? 'Natural cloud voice & Gemini AI managed securely on server'
                  : 'Connect internet or configure hosted server in Settings'}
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
            Retry
          </button>
        </div>

        {/* 1. Female AI vs Male AI */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="setup-gender-female"
            onClick={() => handleSelectGender('female')}
            className={`rounded-2xl p-3 text-left transition-transform active:scale-[0.99] cursor-pointer space-y-1 ${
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
              className={`text-[11px] font-bold ${
                aiGender === 'female' ? 'text-white/95' : 'text-blue-700 dark:text-sky-400'
              }`}
            >
              Default: ROSHNI
            </div>
            <div
              className={`text-[10px] ${
                aiGender === 'female' ? 'text-white/80' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Female Voice (Aoede)
            </div>
          </button>

          <button
            type="button"
            data-testid="setup-gender-male"
            onClick={() => handleSelectGender('male')}
            className={`rounded-2xl p-3 text-left transition-transform active:scale-[0.99] cursor-pointer space-y-1 ${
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
              className={`text-[11px] font-bold ${
                aiGender === 'male' ? 'text-white/95' : 'text-blue-700 dark:text-sky-400'
              }`}
            >
              Default: ROSHAN
            </div>
            <div
              className={`text-[10px] ${
                aiGender === 'male' ? 'text-white/80' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Male Voice (Puck)
            </div>
          </button>
        </div>

        {/* 2. Custom AI Name + Examples */}
        <div className="space-y-2">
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
              className="neu-inset w-full rounded-xl px-3.5 py-2 text-sm font-bold text-slate-900 dark:text-white focus:outline-none"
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
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer ${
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

        {/* 3. Voice Selector + Instant Realistic Voice Preview */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
            Selected Voice ({aiGender === 'male' ? 'Male' : 'Female'})
          </span>
          <div className="flex items-center gap-2">
            <select
              data-testid="setup-ai-voice-select"
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value as AiVoiceName)}
              className="neu-inset flex-1 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none"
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
              className="neu-pill px-3 py-2 rounded-xl text-[11px] font-bold text-blue-700 dark:text-sky-300 flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Play className="w-3.5 h-3.5" />
              {previewingVoice ? 'Playing...' : 'Test Voice'}
            </button>
          </div>
        </div>

        {/* 4. Optional Google Account Sync right on Startup */}
        {onSignInGoogle && (
          <div className="space-y-1.5">
            {userEmail ? (
              <div
                data-testid="setup-google-signedin-badge"
                className="neu-inset rounded-2xl px-3.5 py-2 text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2"
              >
                <span className="truncate">Signed in: {userEmail}</span>
                <Check className="w-4 h-4 shrink-0" />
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
                className="rounded-xl bg-rose-500/15 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:text-rose-300"
              >
                {authError}
              </div>
            )}
          </div>
        )}

        <div
          data-testid="setup-offline-voice-note"
          className="neu-inset rounded-2xl px-3.5 py-2 flex items-start gap-2.5 text-left"
        >
          <Bell className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
              One-Time Setup · Offline Nepali Voice Alerts (Free)
            </div>
            <p className="text-[10px] leading-snug text-slate-600 dark:text-slate-300">
              Natural Nepali clock, battery &amp; internet alerts work offline without mic. Notification permission is asked once now.
            </p>
          </div>
        </div>

        <button
          type="submit"
          data-testid="setup-save-continue-btn"
          className="neu-btn-blue w-full py-3 rounded-2xl text-xs font-extrabold tracking-wide cursor-pointer"
        >
          Save Preferences &amp; Start
        </button>
      </form>
    </div>
  );
}
