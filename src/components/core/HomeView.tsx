import { useState, type FormEvent } from 'react';
import { BookOpen, Calendar, Clock, Heart, KeyRound, Lock, Music, Paperclip, Pencil, Send, Sun } from 'lucide-react';
import type { BrandingConfig, EntitlementState } from '../../types/license';
import type { AssistantRunState, CoreViewId, RoshniSettings } from '../../types/roshni';
import { RoshniOrb } from '../RoshniOrb';

interface HomeViewProps {
  settings: RoshniSettings;
  runState: AssistantRunState;
  branding?: BrandingConfig;
  entitlement?: EntitlementState | null;
  onToggleAssistant: () => void;
  onSubmitPrompt: (text: string) => void;
  onNavigate: (view: CoreViewId, initialPrompt?: string) => void;
}

export function HomeView({
  settings,
  runState,
  branding,
  entitlement,
  onToggleAssistant,
  onSubmitPrompt,
  onNavigate,
}: HomeViewProps) {
  const [input, setInput] = useState('');

  const now = new Date();
  const dayNumber = now.getDate();
  const dayLabel = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short' });
  const isLocked = entitlement ? !entitlement.canUseAi : false;
  const activeLic = entitlement?.activeLicense;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isLocked) {
      onNavigate('license');
      return;
    }
    const q = input.trim();
    if (!q) return;
    setInput('');
    onSubmitPrompt(q);
  };

  return (
    <div className="w-full px-3.5 pt-1 pb-20 min-h-[calc(100dvh-56px)] flex flex-col justify-between gap-2">
      {/* Compact Mobile Greeting Row with Remaining Free Trial / Plan indicator */}
      <div className="flex items-start justify-between gap-2.5">
        <div>
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300 leading-tight">
            {branding?.welcomeMessage || 'Good morning,'}
          </p>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
            {settings.userName}
          </h1>
        </div>

        {entitlement && (
          <button
            type="button"
            onClick={() => onNavigate('license')}
            data-testid="home-trial-badge"
            className={`neu-pill px-2.5 py-1.5 rounded-full text-[10px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0 ${
              isLocked
                ? 'text-rose-600 dark:text-rose-400'
                : activeLic
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-blue-700 dark:text-sky-300'
            }`}
          >
            {isLocked ? (
              <Lock className="w-3 h-3" />
            ) : activeLic ? (
              <KeyRound className="w-3 h-3" />
            ) : (
              <Clock className="w-3 h-3" />
            )}
            <span className="font-mono tabular-nums">
              {activeLic
                ? activeLic.planName
                : isLocked
                ? '00:00 · Locked'
                : `${entitlement.trial.formattedRemaining} Free`}
            </span>
          </button>
        )}
      </div>

      {/* Central Siri / Customizable Home Icon Orb */}
      <div data-testid="roshni-orb-stage" className="flex-1 flex flex-col items-center justify-center py-2">
        <RoshniOrb
          runState={runState}
          onToggle={onToggleAssistant}
          size={184}
          orbMode={settings.homeOrbMode}
          customImageUrl={settings.homeOrbImageUrl}
          ringEnabled={settings.homeOrbRingEnabled !== false}
        />
      </div>

      {/* Compact Quick Actions + Context Cards + Prompt Bar */}
      <div className="space-y-2">
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onNavigate('music-creator', `${settings.favouriteSong || 'Chill synth'} beat gaana banao`)}
            className="neu-pill rounded-xl py-2 px-2 flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer hover:ring-1 hover:ring-blue-400"
          >
            <Music className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
            <span>Gaane</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('research-assistant')}
            className="neu-pill rounded-xl py-2 px-2 flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer hover:ring-1 hover:ring-blue-400"
          >
            <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
            <span>Padhai</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('yaadein')}
            className="neu-pill rounded-xl py-2 px-2 flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer hover:ring-1 hover:ring-blue-400"
          >
            <Pencil className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
            <span>Journal</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="neu-card rounded-2xl p-2.5 space-y-0.5">
            <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              <Sun className="w-3 h-3 text-amber-500 shrink-0" />
              <span>Mausam</span>
            </div>
            <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums leading-tight">
              12°
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Clear · 82%</div>
          </div>

          <div className="neu-card rounded-2xl p-2.5 space-y-0.5">
            <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              <Calendar className="w-3 h-3 text-blue-600 dark:text-sky-400 shrink-0" />
              <span>Aaj</span>
            </div>
            <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums leading-tight">
              {dayNumber}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{dayLabel}</div>
          </div>

          <div className="neu-card rounded-2xl p-2.5 space-y-0.5">
            <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              <Heart className="w-3 h-3 text-rose-500 fill-rose-400 shrink-0" />
              <span>Mood</span>
            </div>
            <div className="text-xs font-extrabold text-slate-900 dark:text-white leading-tight pt-0.5">
              Pyaar bhari
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Sab badhiya</div>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="neu-inset rounded-full px-2.5 py-1.5 flex items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => onNavigate('file-analyzer')}
            aria-label="Attach or analyze file"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 cursor-pointer shrink-0"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isLocked
                ? 'Daily 10-min limit finished. Tap to Activate / Upgrade...'
                : `${settings.assistantName?.trim() || branding?.assistantName || 'ROSHNI'} se kuch bhi poochho...`
            }
            aria-label={`Ask ${settings.assistantName?.trim() || 'ROSHNI'} anything`}
            data-testid="home-prompt-input"
            className="flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none min-w-0"
          />

          <button
            type="submit"
            aria-label="Send prompt to ROSHNI"
            data-testid="home-prompt-submit"
            className="neu-circle-btn w-8 h-8 rounded-full flex items-center justify-center text-blue-600 dark:text-sky-400 shrink-0 cursor-pointer"
          >
            {isLocked ? <Lock className="w-3.5 h-3.5 text-rose-600" /> : <Send className="w-3.5 h-3.5" />}
          </button>
        </form>
      </div>
    </div>
  );
}
