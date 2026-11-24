import { useState, type FormEvent } from 'react';
import {
  Check,
  FileText,
  Globe,
  Home,
  Laptop,
  Plus,
  Search,
  ShieldCheck,
  Terminal as TerminalIcon,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { STUDIOS_CATALOG } from '../../data/presets';
import {
  AI_NAME_SUGGESTIONS,
  FEMALE_VOICES,
  inferGenderFromExampleName,
  inferGenderFromVoice,
  MALE_VOICES,
  resolvePersonalizationOnGenderChange,
  sanitizeAssistantName,
  type AiGender,
  type AiVoiceName,
} from '../../utils/aiPersonalization';
import { buildGithubApkUrls, OFFICIAL_APK_LOGO_URL } from '../../utils/studioLogic';
import { HomeOrbCustomizerPanel } from '../HomeOrbCustomizer';
import { buildAuthHeaders } from '../../utils/licenseApi';
import {
  getSavedCustomServerUrl,
  probeRoshniServerHealth,
  resolveApiUrl,
  saveCustomServerUrl,
  type ServerHealthSnapshot,
} from '../../utils/serverConnection';
import {
  formatBatteryFullSpeech,
  formatChargerConnectedSpeech,
  formatChargerDisconnectedSpeech,
  formatHourlyTimeSpeech,
  formatInternetConnectedSpeech,
  formatInternetDisconnectedSpeech,
  formatLowBatterySpeech,
  formatPlatformMessageSpeech,
  getOfflineNepaliCacheCount,
  hasAndroidNativeBridge,
  openAndroidNotificationAccess,
  prewarmOfflineNepaliVoiceCache,
  readCurrentBatterySnapshot,
  requestCompanionNotificationPermission,
  speakNepaliOfflineAlert,
} from '../../utils/deviceCompanion';
import { PWAInstallButton } from '../PWAStatusUI';
import type { CoreViewId, RoshniRule, RoshniSettings } from '../../types/roshni';

export function SettingsView({
  settings,
  onUpdate,
  showSuperAdminPanel = false,
  ownerEmail,
  onOpenAdminPanel,
}: {
  settings: RoshniSettings;
  onUpdate: (patch: Partial<RoshniSettings>) => void;
  showSuperAdminPanel?: boolean;
  ownerEmail?: string | null;
  onOpenAdminPanel?: () => void;
}) {
  const aiGender: AiGender = settings.aiGender ?? inferGenderFromVoice(settings.voiceName);
  const assistantDisplayName = settings.assistantName?.trim() || 'ROSHNI';
  const [cacheCount, setCacheCount] = useState<number | null>(null);
  const [cachingVoices, setCachingVoices] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState<string>(() => getSavedCustomServerUrl());
  const [serverCheckBusy, setServerCheckBusy] = useState(false);
  const [serverHealth, setServerHealth] = useState<ServerHealthSnapshot | null>(null);
  const [serverMsg, setServerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSaveAndTestServer = async (clearUrl = false) => {
    setServerMsg(null);
    const saved = saveCustomServerUrl(clearUrl ? '' : serverUrlInput);
    if (!saved.ok) {
      setServerMsg({ type: 'err', text: saved.error || 'Invalid URL' });
      return;
    }
    if (clearUrl) setServerUrlInput('');
    setServerCheckBusy(true);
    try {
      const snap = await probeRoshniServerHealth(saved.normalized);
      setServerHealth(snap);
      if (snap.online) {
        setServerMsg({
          type: 'ok',
          text: `Connected (${snap.model || 'Gemini 2.5 Flash'}) — ${snap.serverUrl}`,
        });
        const winBridge = (
          window as unknown as {
            BhapumaNativeBridge?: { reloadBestServer?: () => void };
          }
        ).BhapumaNativeBridge;
        if (saved.normalized) {
          winBridge?.reloadBestServer?.();
        }
      } else {
        setServerMsg({
          type: 'err',
          text: 'Server did not respond yet. Check URL or use Free Offline Voice Mode.',
        });
      }
    } finally {
      setServerCheckBusy(false);
    }
  };

  const handleAiGenderSwitch = (nextGender: AiGender) => {
    const resolved = resolvePersonalizationOnGenderChange({
      nextGender,
      currentName: settings.assistantName || '',
      currentVoice: settings.voiceName,
    });
    onUpdate({
      ...resolved,
      aiSetupCompleted: true,
    });
  };

  return (
    <div className="max-w-3xl mx-auto px-4 pt-3 pb-28 space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          {assistantDisplayName} Settings
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          {assistantDisplayName} · Created by BHARAT PUN MAGAR · Brand: BHAPUMA
        </p>
      </div>

      {showSuperAdminPanel && onOpenAdminPanel && (
        <section
          data-testid="settings-admin-card"
          className="neu-card rounded-3xl p-4 border border-emerald-500/35 flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Super Admin Control Center</span>
            </h2>
            <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate">
              {ownerEmail || 'brt.pun.mgr@gmail.com'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAdminPanel}
            data-testid="settings-open-admin-btn"
            className="px-3.5 py-2 rounded-2xl bg-emerald-600 text-white text-xs font-extrabold shadow-md shrink-0 cursor-pointer"
          >
            Open Admin Panel
          </button>
        </section>
      )}

      {/* AI Personalization (Gender, Custom AI Name, Voice) */}
      <section data-testid="settings-ai-personalization" className="neu-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            AI Assistant Personalization
          </h2>
          <span className="neu-pill px-2.5 py-1 rounded-full text-[10px] font-bold text-blue-700 dark:text-sky-300">
            {aiGender === 'male' ? 'Male AI' : 'Female AI'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="settings-ai-gender-female"
            onClick={() => handleAiGenderSwitch('female')}
            className={`rounded-2xl p-3 text-left transition-transform active:scale-[0.99] cursor-pointer space-y-0.5 ${
              aiGender === 'female'
                ? 'neu-btn-blue text-white'
                : 'neu-inset text-slate-800 dark:text-slate-100'
            }`}
          >
            <div className="text-xs font-extrabold">Female AI</div>
            <div className={`text-[10px] ${aiGender === 'female' ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'}`}>
              Default: ROSHNI · Female Voice
            </div>
          </button>

          <button
            type="button"
            data-testid="settings-ai-gender-male"
            onClick={() => handleAiGenderSwitch('male')}
            className={`rounded-2xl p-3 text-left transition-transform active:scale-[0.99] cursor-pointer space-y-0.5 ${
              aiGender === 'male'
                ? 'neu-btn-blue text-white'
                : 'neu-inset text-slate-800 dark:text-slate-100'
            }`}
          >
            <div className="text-xs font-extrabold">Male AI</div>
            <div className={`text-[10px] ${aiGender === 'male' ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'}`}>
              Default: ROSHAN · Male Voice
            </div>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">AI Name</span>
            <input
              type="text"
              data-testid="settings-ai-name-input"
              value={settings.assistantName}
              maxLength={32}
              onChange={(e) =>
                onUpdate({ assistantName: e.target.value, aiSetupCompleted: true })
              }
              onBlur={(e) =>
                onUpdate({
                  assistantName: sanitizeAssistantName(e.target.value, aiGender),
                  aiSetupCompleted: true,
                })
              }
              placeholder={aiGender === 'male' ? 'ROSHAN' : 'ROSHNI'}
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Voice (Existing Engine)</span>
            <select
              data-testid="settings-ai-voice-select"
              value={settings.voiceName}
              onChange={(e) => {
                const nextVoice = e.target.value as AiVoiceName;
                onUpdate({
                  voiceName: nextVoice,
                  aiGender: inferGenderFromVoice(nextVoice),
                  aiSetupCompleted: true,
                });
              }}
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            >
              <optgroup label="Female Voices">
                {FEMALE_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Male Voices">
                {MALE_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
            Suggestions:
          </span>
          {AI_NAME_SUGGESTIONS.map(({ name: example }) => {
            const selected = assistantDisplayName.toLowerCase() === example.toLowerCase();
            return (
              <button
                key={example}
                type="button"
                onClick={() => {
                  const inferredGender = inferGenderFromExampleName(example, aiGender);
                  const nextVoice =
                    inferredGender === aiGender
                      ? settings.voiceName
                      : resolvePersonalizationOnGenderChange({
                          nextGender: inferredGender,
                          currentName: example,
                          currentVoice: settings.voiceName,
                        }).voiceName;
                  onUpdate({
                    aiGender: inferredGender,
                    assistantName: example,
                    voiceName: nextVoice,
                    aiSetupCompleted: true,
                  });
                }}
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
      </section>

      {/* Personal */}
      <section className="neu-card rounded-3xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">Personal</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">User Name</span>
            <input
              type="text"
              value={settings.userName}
              onChange={(e) => onUpdate({ userName: e.target.value })}
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Phone Number</span>
            <input
              type="text"
              value={settings.phoneNumber}
              onChange={(e) => onUpdate({ phoneNumber: e.target.value })}
              data-testid="settings-phone-input"
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Gender</span>
            <select
              value={settings.gender}
              onChange={(e) => onUpdate({ gender: e.target.value as RoshniSettings['gender'] })}
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            >
              <option value="Ladka">Ladka</option>
              <option value="Ladki">Ladki</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Music App</span>
            <select
              value={settings.musicApp}
              onChange={(e) => onUpdate({ musicApp: e.target.value as RoshniSettings['musicApp'] })}
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            >
              <option value="YT Music">YT Music</option>
              <option value="Spotify">Spotify</option>
              <option value="YouTube">YouTube</option>
            </select>
          </label>

          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Favourite Song</span>
            <input
              type="text"
              value={settings.favouriteSong}
              onChange={(e) => onUpdate({ favouriteSong: e.target.value })}
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            />
          </label>
        </div>

        <div className="neu-inset rounded-2xl px-4 py-3 text-xs text-slate-700 dark:text-slate-200 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>AI Engine: Gemini 2.5 Flash managed automatically on server (API keys stay server-side).</span>
        </div>

        <div
          data-testid="settings-server-url-card"
          className="neu-inset rounded-2xl p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Online AI Server URL (Optional for APK)
            </span>
            {serverHealth && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  serverHealth.online
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {serverHealth.online ? 'Server Online' : 'Offline Mode'}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            If you host your own BHAPUMA backend server (with Gemini configured server-side), enter its <code className="font-mono">https://</code> URL below so the APK uses live Gemini voice &amp; chat online.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="url"
              value={serverUrlInput}
              onChange={(e) => setServerUrlInput(e.target.value)}
              placeholder="https://your-bhapuma-server.run.app"
              data-testid="settings-server-url-input"
              className="neu-card flex-1 min-w-[180px] rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none"
            />
            <button
              type="button"
              disabled={serverCheckBusy}
              onClick={() => void handleSaveAndTestServer(false)}
              data-testid="settings-server-save-btn"
              className="neu-btn-blue px-3.5 py-2 rounded-xl text-[11px] font-bold cursor-pointer disabled:opacity-60"
            >
              {serverCheckBusy ? 'Connecting...' : 'Save & Test'}
            </button>
            {serverUrlInput && (
              <button
                type="button"
                disabled={serverCheckBusy}
                onClick={() => void handleSaveAndTestServer(true)}
                className="neu-pill px-3 py-2 rounded-xl text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
          {serverMsg && (
            <div
              data-testid="settings-server-feedback"
              className={`rounded-xl px-3 py-2 text-[11px] font-semibold ${
                serverMsg.type === 'ok'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
              }`}
            >
              {serverMsg.text}
            </div>
          )}
        </div>
      </section>

      {/* Character Intelligence, Persona, Language, Auto-Sleep */}
      <section className="neu-card rounded-3xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          {assistantDisplayName} Intelligence &amp; Voice
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Persona</span>
            <select
              value={settings.persona}
              onChange={(e) => onUpdate({ persona: e.target.value as RoshniSettings['persona'] })}
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            >
              <option value="Friendly">Friendly</option>
              <option value="Romantic">Romantic</option>
              <option value="Venom">Venom</option>
              <option value="Professional">Professional</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Secret Mode Level</span>
            <select
              value={settings.secretLevel}
              onChange={(e) => onUpdate({ secretLevel: e.target.value as RoshniSettings['secretLevel'] })}
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            >
              <option value="Friendly">Friendly</option>
              <option value="Romantic">Romantic</option>
              <option value="Intense (18+)">Intense (18+)</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Language Understanding</span>
            <select
              value={settings.language}
              onChange={(e) => onUpdate({ language: e.target.value as RoshniSettings['language'] })}
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            >
              <option value="Nepali + Hinglish">Nepali + Hinglish</option>
              <option value="Hinglish">Hinglish</option>
              <option value="Hindi">Hindi</option>
              <option value="English">English</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Awaaz (Voice)</span>
            <select
              value={settings.voiceName}
              onChange={(e) => onUpdate({ voiceName: e.target.value as RoshniSettings['voiceName'] })}
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            >
              <option value="Aoede">Aoede (Female · Realistic &amp; Warm)</option>
              <option value="Kore">Kore (Female · Clear &amp; Bright)</option>
              <option value="Leda">Leda (Female · Soft &amp; Gentle)</option>
              <option value="Zephyr">Zephyr (Female · Energetic)</option>
              <option value="Puck">Puck (Male)</option>
              <option value="Fenrir">Fenrir (Male)</option>
              <option value="Charon">Charon (Male)</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              ON / OFF Voice Cue
            </span>
            <select
              value={settings.activationSound === 'off' ? 'off' : 'voice'}
              onChange={(e) => {
                const mode = e.target.value as 'voice' | 'off';
                onUpdate({ activationSound: mode });
              }}
              data-testid="settings-activation-sound"
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            >
              <option value="voice">Voice Cue (&quot;Mic activated&quot; / &quot;Mic deactivated&quot;)</option>
              <option value="off">Silent (No Sound)</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Auto-Sleep (Default: Kabhi nahi)
            </span>
            <select
              value={settings.autoSleep}
              onChange={(e) => onUpdate({ autoSleep: e.target.value as RoshniSettings['autoSleep'] })}
              className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            >
              <option value="Kabhi nahi">Kabhi nahi (Recommended · Persistent)</option>
              <option value="5 min">5 min</option>
              <option value="10 min">10 min</option>
              <option value="20 min">20 min</option>
              <option value="45 min">45 min</option>
            </select>
          </label>
        </div>
      </section>

      {/* Home Logo Icon & Gallery Photo Customizer */}
      <section
        data-testid="settings-home-orb-customizer"
        className="neu-card rounded-3xl p-5 space-y-3"
      >
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            BHAPUMA Home Logo Icon &amp; Gallery Photo
          </h2>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            Pick a photo from your phone gallery, choose a BHAPUMA emblem, or keep the animated Siri orb on your Home screen.
          </p>
        </div>
        <HomeOrbCustomizerPanel settings={settings} onUpdate={onUpdate} />
      </section>

      {/* Screen Edge Lighting & Appearance */}
      <section className="neu-card rounded-3xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">Screen Edge Lighting &amp; Controls</h2>
        {[
          {
            key: 'edgeLightingEnabled' as const,
            label: `iPhone Pro Max Siri Edge & Orb Lighting (Auto-runs when ${assistantDisplayName} is active)`,
          },
          { key: 'darkMode' as const, label: 'Dark Mode' },
          { key: 'wakeWordEnabled' as const, label: `Continuous Voice Loop ("${assistantDisplayName}...")` },
          { key: 'autoMemory' as const, label: 'Auto Memory Save' },
          { key: 'callAnnouncement' as const, label: 'Call Announcement' },
          { key: 'loudspeaker' as const, label: 'Media Sound Speaker Output (STREAM_MUSIC · No Call Audio)' },
          { key: 'drivingMode' as const, label: 'Driving Hands-Free Mode' },
          { key: 'batterySaver' as const, label: 'Battery Saver' },
        ].map((item) => {
          const val = settings[item.key];
          return (
            <label
              key={item.key}
              className="neu-inset rounded-2xl px-4 py-3 flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                {item.label}
              </span>
              <input
                type="checkbox"
                checked={val}
                onChange={(e) => onUpdate({ [item.key]: e.target.checked })}
                className="w-4 h-4 accent-blue-600 cursor-pointer"
              />
            </label>
          );
        })}
      </section>

      {/* Free Unlimited Offline & Background Companion Alerts */}
      <section
        data-testid="settings-free-companion-alerts"
        className="neu-card rounded-3xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Free Unlimited Offline &amp; Background Alerts (Natural English Voice)
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Free for everyone · zero 10-min trial usage · no microphone needed. Android background execution follows system battery/notification rules.
            </p>
          </div>
          <span className="neu-pill px-2.5 py-1 rounded-full text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
            FREE · OFFLINE ENGLISH
          </span>
        </div>

        <div className="space-y-2.5">
          {[
            {
              key: 'backgroundCompanionEnabled' as const,
              label: 'Keep Background & App-Off Companion Service Active',
              defaultVal: true,
            },
            {
              key: 'chargerVoiceAlerts' as const,
              label: 'Charger Connect / Disconnect English Voice ("Charger connected...")',
              defaultVal: true,
            },
            {
              key: 'batteryFullAlerts' as const,
              label: 'Battery Full 100% English Voice ("Battery is fully charged.")',
              defaultVal: true,
            },
            {
              key: 'lowBatteryAlerts' as const,
              label: 'Low Battery English Warning (Even When App Is Off)',
              defaultVal: true,
            },
            {
              key: 'hourlyTimeAlerts' as const,
              label: 'Hourly Clock English Chime ("It is 1 o\'clock.", "It is 2 o\'clock.")',
              defaultVal: true,
            },
            {
              key: 'connectivityAlerts' as const,
              label: 'Internet Connect / Disconnect Voice ("Internet connected / disconnected.")',
              defaultVal: true,
            },
            {
              key: 'messageArrivalAlerts' as const,
              label: 'Incoming Message English Voice Alert Across All Platforms',
              defaultVal: true,
            },
          ].map((item) => {
            const checked = settings[item.key] ?? item.defaultVal;
            return (
              <label
                key={item.key}
                className="neu-inset rounded-2xl px-4 py-3 flex items-center justify-between gap-3 cursor-pointer"
              >
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {item.label}
                </span>
                <input
                  type="checkbox"
                  checked={checked}
                  data-testid={`toggle-${item.key}`}
                  onChange={(e) => onUpdate({ [item.key]: e.target.checked })}
                  className="w-4 h-4 accent-blue-600 cursor-pointer"
                />
              </label>
            );
          })}

          <label className="neu-inset rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Low Battery Alert Threshold
            </span>
            <select
              value={settings.lowBatteryThreshold ?? 20}
              onChange={(e) => onUpdate({ lowBatteryThreshold: Number(e.target.value) })}
              className="neu-pill rounded-xl px-3 py-1 text-xs font-bold text-slate-900 dark:text-white"
            >
              <option value={15}>15%</option>
              <option value={20}>20%</option>
              <option value={25}>25%</option>
              <option value={30}>30%</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="test-charger-alert-btn"
            onClick={() => {
              void readCurrentBatterySnapshot().then((snap) => {
                const pct = snap?.percent ?? 82;
                const msg = snap?.charging
                  ? formatChargerConnectedSpeech(pct)
                  : formatChargerDisconnectedSpeech(pct);
                void speakNepaliOfflineAlert(msg, { voiceName: settings.voiceName });
              });
            }}
            className="neu-pill px-3 py-2 rounded-xl text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            Test Charger Voice
          </button>

          <button
            type="button"
            data-testid="test-battery-full-btn"
            onClick={() => {
              void speakNepaliOfflineAlert(formatBatteryFullSpeech(), {
                voiceName: settings.voiceName,
              });
            }}
            className="neu-pill px-3 py-2 rounded-xl text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            Test Full Charge
          </button>

          <button
            type="button"
            data-testid="test-hourly-chime-btn"
            onClick={() => {
              const now = new Date();
              void speakNepaliOfflineAlert(formatHourlyTimeSpeech(now), {
                voiceName: settings.voiceName,
              });
            }}
            className="neu-pill px-3 py-2 rounded-xl text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            Test Clock Chime
          </button>

          <button
            type="button"
            data-testid="test-low-battery-btn"
            onClick={() => {
              void speakNepaliOfflineAlert(
                formatLowBatterySpeech(settings.lowBatteryThreshold ?? 20),
                { voiceName: settings.voiceName }
              );
            }}
            className="neu-pill px-3 py-2 rounded-xl text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            Test Low Battery
          </button>

          <button
            type="button"
            data-testid="test-connectivity-alert-btn"
            onClick={() => {
              const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
              const msg = online
                ? formatInternetConnectedSpeech()
                : formatInternetDisconnectedSpeech();
              void speakNepaliOfflineAlert(msg, { voiceName: settings.voiceName });
            }}
            className="neu-pill px-3 py-2 rounded-xl text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            Test Internet Alert
          </button>

          <button
            type="button"
            data-testid="test-message-alert-btn"
            onClick={() => {
              void speakNepaliOfflineAlert(formatPlatformMessageSpeech('WhatsApp'), {
                voiceName: settings.voiceName,
              });
            }}
            className="neu-pill px-3 py-2 rounded-xl text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            Test Message Alert
          </button>

          <button
            type="button"
            data-testid="cache-nepali-voice-btn"
            disabled={cachingVoices}
            onClick={() => {
              setCachingVoices(true);
              void prewarmOfflineNepaliVoiceCache(settings.voiceName || 'Aoede', 18)
                .then(() => getOfflineNepaliCacheCount(settings.voiceName || 'Aoede'))
                .then((cnt) => setCacheCount(cnt))
                .finally(() => setCachingVoices(false));
            }}
            className="neu-pill px-3 py-2 rounded-xl text-[11px] font-bold text-blue-700 dark:text-sky-300 cursor-pointer disabled:opacity-60"
          >
            {cachingVoices
              ? 'Caching English Clips...'
              : cacheCount !== null
                ? `Offline Voice Cache (${cacheCount})`
                : 'Cache English Voice Offline'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (hasAndroidNativeBridge()) {
                openAndroidNotificationAccess();
              } else {
                void requestCompanionNotificationPermission();
              }
            }}
            className="neu-btn-blue px-3 py-2 rounded-xl text-[11px] font-bold cursor-pointer"
          >
            {hasAndroidNativeBridge() ? 'Grant Message Read Access' : 'Enable Alert Permissions'}
          </button>

          <PWAInstallButton />
        </div>
      </section>
    </div>
  );
}

export function RulesView({
  rules,
  onAddRule,
  onToggleRule,
  onDeleteRule,
}: {
  rules: RoshniRule[];
  onAddRule: (text: string) => void;
  onToggleRule: (id: string) => void;
  onDeleteRule: (id: string) => void;
}) {
  const [text, setText] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onAddRule(text.trim());
    setText('');
  };

  return (
    <div className="max-w-3xl mx-auto px-4 pt-3 pb-28 space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">BHAPUMA Rules</h1>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Ye rules tum BHAPUMA AI assistant ke liye set karte ho. Assistant inhe apne style se upar rakhta hai — ya bas bol do: &ldquo;ab se hamesha...&rdquo; aur wo khud yahan save kar dega.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder='e.g. "Keep answers short and reply in Nepali + Hinglish"'
          aria-label="New rule text"
          data-testid="new-rule-input"
          className="neu-inset w-full rounded-2xl px-4 py-3 text-sm text-slate-900 dark:text-white"
        />
        <button
          type="submit"
          data-testid="add-rule-btn"
          className="neu-btn-blue w-full py-3 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Rule jodo
        </button>
      </form>

      <div className="space-y-2.5">
        {rules.length === 0 ? (
          <p className="text-xs text-slate-600 dark:text-slate-300 font-semibold">
            Abhi koi rule nahi — BHAPUMA Assistant apne default pe chal raha hai.
          </p>
        ) : (
          rules.map((rule) => (
            <div
              key={rule.id}
              data-testid="rule-item"
              className="neu-card rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => onToggleRule(rule.id)}
                className="flex items-center gap-3 text-left flex-1 cursor-pointer"
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                    rule.enabled ? 'bg-blue-600 text-white' : 'neu-inset text-transparent'
                  }`}
                >
                  <Check className="w-3 h-3" />
                </span>
                <span
                  className={`text-sm ${
                    rule.enabled
                      ? 'text-slate-900 dark:text-white font-medium'
                      : 'text-slate-400 line-through'
                  }`}
                >
                  {rule.text}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onDeleteRule(rule.id)}
                aria-label="Delete rule"
                className="text-rose-600 p-1.5 rounded-full hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function TerminalView({
  onExecuteVoiceCommand,
}: {
  onExecuteVoiceCommand: (cmd: string) => void;
}) {
  const [allowed, setAllowed] = useState(false);
  const [cmd, setCmd] = useState('');
  const [lines, setLines] = useState<string[]>([
    'roshni@termux:~ $',
    'Abhi tak koi command nahi chali. Bolke dekho ya type karo: "mere liye ek website banao" or "help".',
  ]);

  const runCmd = (e: FormEvent) => {
    e.preventDefault();
    const q = cmd.trim();
    if (!q) return;
    setCmd('');
    const lower = q.toLowerCase();
    if (lower === 'clear') {
      setLines(['roshni@termux:~ $']);
      return;
    }
    if (lower === 'help') {
      setLines((prev) => [
        ...prev,
        `roshni@termux:~ $ ${q}`,
        'Available commands: whoami | studios | clear | OR any natural language command (routes straight to ROSHNI Studios).',
      ]);
      return;
    }
    if (lower === 'whoami') {
      setLines((prev) => [
        ...prev,
        `roshni@termux:~ $ ${q}`,
        'ROSHNI v5.2.56 · Created by BHARAT PUN MAGAR · Brand: BHAPUMA · Contact: 9704227689',
      ]);
      return;
    }
    if (lower === 'studios') {
      setLines((prev) => [
        ...prev,
        `roshni@termux:~ $ ${q}`,
        STUDIOS_CATALOG.map((s) => `${String(s.number).padStart(2, '0')}. ${s.title}`).join('\n'),
      ]);
      return;
    }

    setLines((prev) => [
      ...prev,
      `roshni@termux:~ $ ${q}`,
      'Dispatching natural-language task to ROSHNI Creation Engine...',
    ]);
    onExecuteVoiceCommand(q);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 pt-3 pb-28 space-y-3">
      <div className="rounded-3xl overflow-hidden bg-slate-950 text-slate-100 shadow-xl border border-slate-800">
        <div className="px-4 py-3 bg-slate-900 flex items-center justify-between text-xs font-mono">
          <div className="flex items-center gap-2 text-emerald-400 font-bold">
            <TerminalIcon className="w-4 h-4" />
            roshni@termux
          </div>
          <span className="text-slate-400">Web Command Sandbox</span>
        </div>

        {!allowed && (
          <div className="m-4 rounded-2xl bg-slate-100 text-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 max-w-md">
              <div className="font-bold text-sm">Termux commands</div>
              <p className="text-xs text-slate-600">
                Taaki ROSHNI tumhare liye web sandbox & studio commands chala sake. Native OS shell access is sandboxed in browser.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAllowed(true)}
              className="neu-btn-blue px-5 py-2.5 rounded-2xl text-xs font-bold cursor-pointer"
            >
              Allow karo
            </button>
          </div>
        )}

        <div className="p-4 font-mono text-xs space-y-2 min-h-[280px] max-h-[380px] overflow-y-auto whitespace-pre-wrap">
          {lines.map((line, i) => (
            <div
              key={i}
              className={line.startsWith('roshni@termux') ? 'text-emerald-400 font-semibold' : 'text-slate-300'}
            >
              {line}
            </div>
          ))}
        </div>

        <form onSubmit={runCmd} className="p-3 bg-slate-900 border-t border-slate-800 flex gap-2">
          <span className="text-emerald-400 font-mono text-xs self-center">$</span>
          <input
            type="text"
            value={cmd}
            onChange={(e) => setCmd(e.target.value)}
            placeholder='Type "help", "studios", or "Website bana do BHAPUMA"...'
            className="flex-1 bg-transparent font-mono text-xs text-white focus:outline-none"
          />
          <button
            type="submit"
            className="neu-btn-blue px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
          >
            Run
          </button>
        </form>
      </div>
    </div>
  );
}

export function BrowserView({ onOpenResearch }: { onOpenResearch: (q: string) => void }) {
  const [query, setQuery] = useState('');
  const [summary, setSummary] = useState('');
  const [sources, setSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const searchWeb = async (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(resolveApiUrl('/api/ai/research'), {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ source: 'core_browser', query: q }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not run web search.');
        return;
      }
      setSummary(data.text || '');
      setSources(Array.isArray(data.sources) ? data.sources : []);
    } catch {
      setErrorMsg('Network error while searching.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 pt-3 pb-28 space-y-4">
      <div className="neu-card rounded-3xl p-4 space-y-3">
        <form onSubmit={searchWeb} className="flex flex-wrap gap-2">
          <div className="neu-inset flex-1 min-w-[200px] rounded-full px-4 py-2.5 flex items-center gap-2">
            <Globe className="w-4 h-4 text-blue-600 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search web or enter URL topic..."
              className="bg-transparent w-full text-sm text-slate-900 dark:text-white focus:outline-none"
            />
          </div>
          <button type="submit" disabled={loading} className="neu-btn-blue px-5 py-2.5 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Search className="w-3.5 h-3.5" />
            {loading ? 'Searching...' : 'Search'}
          </button>
          <button
            type="button"
            onClick={() => onOpenResearch(query || 'Latest AI news')}
            className="neu-pill px-4 py-2.5 rounded-full text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            Deep Research Studio
          </button>
        </form>
      </div>

      {errorMsg && (
        <div className="neu-card rounded-2xl p-4 text-xs font-semibold text-rose-600 dark:text-rose-400">
          {errorMsg}
        </div>
      )}

      {summary && (
        <div className="neu-card rounded-3xl p-5 space-y-3">
          <div className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
            {summary}
          </div>
          {sources.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-300/40 dark:border-slate-700/50">
              {sources.map((s, idx) => (
                <a
                  key={idx}
                  href={s.uri}
                  target="_blank"
                  rel="noreferrer"
                  className="block text-xs text-blue-600 dark:text-sky-400 hover:underline truncate"
                >
                  {s.title} — {s.uri}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function RoshniHomeView({ onNavigate }: { onNavigate: (v: CoreViewId) => void }) {
  const [devices, setDevices] = useState([
    { id: 'd1', name: 'Studio Ambient Lights', status: 'ON · 78%', on: true },
    { id: 'd2', name: 'BHAPUMA Smart AC', status: '22°C Eco', on: true },
    { id: 'd3', name: 'BHAPUMA Voice Speaker', status: 'Standby Ready', on: true },
  ]);

  return (
    <div className="max-w-3xl mx-auto px-4 pt-3 pb-28 space-y-4">
      <div className="neu-card rounded-3xl p-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Home className="w-5 h-5 text-blue-600" />
            BHAPUMA Home
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Preview Mode: Local Smart Home Hub simulation · Pair Smart Locks in Studio #15.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('smart-lock')}
          className="neu-btn-blue px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
        >
          Smart Locks
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {devices.map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() =>
              setDevices((prev) =>
                prev.map((x) => (x.id === d.id ? { ...x, on: !x.on } : x))
              )
            }
            className="neu-card rounded-3xl p-4 text-left space-y-2 cursor-pointer"
          >
            <div className="text-sm font-bold text-slate-900 dark:text-white">{d.name}</div>
            <div className="text-xs text-slate-500">{d.status}</div>
            <span
              className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold ${
                d.on ? 'bg-blue-600 text-white' : 'neu-inset text-slate-600'
              }`}
            >
              {d.on ? 'Active' : 'Off'}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function MarketsView({
  onOpenResearch,
}: {
  onOpenResearch?: (q: string) => void;
}) {
  const [selectedSymbol, setSelectedSymbol] = useState<string>('');
  const [brief, setBrief] = useState<string>('');
  const [sources, setSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [loadingSymbol, setLoadingSymbol] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  const items = [
    { symbol: 'NEPSE', name: 'Nepal Stock Index', note: 'Live Nepal market brief' },
    { symbol: 'BTC / USD', name: 'Bitcoin', note: 'Live crypto price & trend' },
    { symbol: 'GOLD', name: 'Gold Spot', note: 'Nepal & global bullion brief' },
    { symbol: 'NIFTY 50', name: 'NSE India', note: 'Market summary & movers' },
  ];

  const loadMarketBrief = async (symbol: string, name: string) => {
    setSelectedSymbol(symbol);
    setLoadingSymbol(symbol);
    setErrorMsg('');
    try {
      const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(resolveApiUrl('/api/ai/research'), {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          source: 'core_markets',
          query: `${name} (${symbol}) latest price and market update today`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not load live market update.');
        return;
      }
      setBrief(data.text || 'Market brief ready.');
      setSources(Array.isArray(data.sources) ? data.sources : []);
    } catch {
      setErrorMsg('Network error loading live market update.');
    } finally {
      setLoadingSymbol('');
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 pt-3 pb-28 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-blue-600" />
          Markets Watchlist
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Included in your Subscription Plan — tap any market for live grounded price &amp; trend updates.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {items.map((it) => (
          <button
            key={it.symbol}
            type="button"
            onClick={() => void loadMarketBrief(it.symbol, it.name)}
            disabled={loadingSymbol === it.symbol}
            className="neu-card rounded-3xl p-4 text-left space-y-1 hover:ring-1 hover:ring-blue-400 cursor-pointer"
          >
            <div className="text-sm font-bold text-slate-900 dark:text-white">{it.symbol}</div>
            <div className="text-xs text-slate-600 dark:text-slate-300">{it.name}</div>
            <div className="text-[11px] text-blue-600 dark:text-sky-400 font-semibold pt-1">
              {loadingSymbol === it.symbol ? 'Fetching live brief...' : it.note}
            </div>
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="neu-card rounded-2xl p-4 text-xs font-semibold text-rose-600 dark:text-rose-400">
          {errorMsg}
        </div>
      )}

      {brief && (
        <div className="neu-card rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
              {selectedSymbol} Live Market Brief
            </h2>
            {onOpenResearch && (
              <button
                type="button"
                onClick={() => onOpenResearch(`${selectedSymbol} deep market analysis`)}
                className="text-[11px] font-bold text-blue-600 dark:text-sky-400 cursor-pointer"
              >
                Open in Studio #18
              </button>
            )}
          </div>
          <div className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
            {brief}
          </div>
          {sources.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-slate-300/30 dark:border-slate-700/40">
              {sources.map((s, idx) => (
                <a
                  key={idx}
                  href={s.uri}
                  target="_blank"
                  rel="noreferrer"
                  className="block text-[11px] text-blue-600 dark:text-sky-400 hover:underline truncate"
                >
                  {s.title} — {s.uri}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function DocumentsView({
  hasPremiumFeaturesAccess = false,
  onNavigate,
}: {
  hasPremiumFeaturesAccess?: boolean;
  onNavigate: (v: CoreViewId) => void;
}) {
  const [noteText, setNoteText] = useState('');

  return (
    <div className="max-w-3xl mx-auto px-4 pt-3 pb-28 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <FileText className="w-5 h-5 text-blue-600" />
          Documents &amp; Workspace
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Quick Document Scratchpad, Saved Creations &amp; Studios #16–#17 are all unlocked with any Subscription Plan or License Key.
        </p>
      </div>

      <div className="neu-card rounded-3xl p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-900 dark:text-white">Quick Document Draft</span>
          <span className="text-[10px] font-mono text-slate-500">{noteText.length} chars</span>
        </div>
        <textarea
          rows={4}
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          placeholder="Write notes, scripts, or draft documents..."
          className="neu-inset w-full rounded-2xl p-3 text-xs text-slate-900 dark:text-white focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('yaadein')}
          className="neu-card rounded-3xl p-5 text-left space-y-2 cursor-pointer"
        >
          <div className="font-bold text-slate-900 dark:text-white">Saved Creations</div>
          <p className="text-xs text-slate-600 dark:text-slate-300">Open all saved builds &amp; backup bundles.</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('file-analyzer')}
          className="neu-card rounded-3xl p-5 text-left space-y-2 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="font-bold text-slate-900 dark:text-white">AI File Analyzer</span>
            {!hasPremiumFeaturesAccess && (
              <span className="text-[10px] font-bold text-amber-600 dark:text-amber-300">Included in Plan</span>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">Upload PDF, image, CSV, audio, or source code.</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('workspace-tools')}
          className="neu-card rounded-3xl p-5 text-left space-y-2 cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="font-bold text-slate-900 dark:text-white">Workspace Vault</span>
            {!hasPremiumFeaturesAccess && (
              <span className="text-[10px] font-bold text-amber-600 dark:text-amber-300">Included in Plan</span>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">Docs, Sheets, Slides, Gmail &amp; Calendar tools.</p>
        </button>
      </div>
    </div>
  );
}

export function PcLinkView({ onNavigate }: { onNavigate: (v: CoreViewId) => void }) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const [repoInput, setRepoInput] = useState('bharatpunmagar/roshni-ai');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const githubUrls = buildGithubApkUrls(repoInput);
  const pushSnippet = `git init && git add . && git commit -m "Release BHAPUMA APK v5.2.56" && git branch -M main && git remote add origin https://github.com/${githubUrls?.slug || 'USERNAME/roshni-ai'}.git && git push -u origin main`;

  return (
    <div className="max-w-3xl mx-auto px-4 pt-3 pb-28 space-y-4">
      <div className="neu-card rounded-3xl p-5 space-y-3">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Laptop className="w-5 h-5 text-blue-600" />
          PC &lt;-&gt; Phone &amp; GitHub APK Release
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Open this same BHAPUMA Creation Platform URL on your desktop browser and transfer projects seamlessly using JSON Backup in Yaadein.
        </p>
        <div className="neu-inset rounded-2xl px-4 py-3 font-mono text-xs text-slate-800 dark:text-slate-100 break-all">
          {origin}
        </div>
        <button
          type="button"
          onClick={() => onNavigate('yaadein')}
          className="neu-btn-blue px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer"
        >
          Open Backup &amp; Restore
        </button>
      </div>

      <div className="neu-card rounded-3xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={OFFICIAL_APK_LOGO_URL}
              alt="BHAPUMA Official APK Logo"
              data-testid="apk-official-logo-preview"
              className="w-11 h-11 rounded-2xl object-cover shadow-md ring-1 ring-white/25 shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                GitHub APK Release Pipeline
              </h2>
              <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                com.bhapuma.roshni · v5.2.56
              </div>
            </div>
          </div>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Native Android project (<code className="font-mono">android/</code>) and GitHub Actions workflow (
          <code className="font-mono">.github/workflows/release-apk.yml</code>) are ready in this codebase. Save/push to GitHub to automatically build and publish{' '}
          <strong className="text-slate-900 dark:text-white">BHAPUMA-v5.2.56.apk</strong> under GitHub Releases.
        </p>

        <label className="block space-y-1 text-xs">
          <span className="font-semibold text-slate-600 dark:text-slate-300">
            Your GitHub Repo (username/repo)
          </span>
          <input
            type="text"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="username/roshni-ai"
            data-testid="github-repo-input"
            className="neu-inset w-full rounded-xl px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white"
          />
        </label>

        {githubUrls && (
          <div className="flex flex-wrap gap-2">
            <a
              href={githubUrls.actionsUrl}
              target="_blank"
              rel="noreferrer"
              className="neu-btn-blue px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              Open GitHub APK Actions
            </a>
            <a
              href={githubUrls.releasesUrl}
              target="_blank"
              rel="noreferrer"
              className="neu-pill px-4 py-2 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5"
            >
              Open APK Releases Page
            </a>
          </div>
        )}

        <div className="neu-inset rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Terminal Push Command (or use AI Studio &ldquo;Save to GitHub&rdquo;)
            </span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(pushSnippet);
                setCopiedCmd(true);
                window.setTimeout(() => setCopiedCmd(false), 1800);
              }}
              className="text-[11px] font-bold text-blue-600 dark:text-sky-400 cursor-pointer"
            >
              {copiedCmd ? 'Copied!' : 'Copy command'}
            </button>
          </div>
          <pre className="font-mono text-[11px] text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all">
            {pushSnippet}
          </pre>
        </div>
      </div>
    </div>
  );
}
