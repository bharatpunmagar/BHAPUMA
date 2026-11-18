import { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronRight, Lock, Mic, Search, Sparkles, Unlock } from 'lucide-react';
import { STUDIOS_CATALOG } from '../data/presets';
import { formatNprPrice } from '../utils/licenseLogic';
import type { StudioId, StudioMeta } from '../types/roshni';

const CATEGORIES: Array<'All' | StudioMeta['category']> = [
  'All',
  'Apps & Web',
  '3D & Games',
  'Media & Audio',
  'Code & Data',
  'Productivity & IoT',
];

export function StudioHub({
  hasPremiumFeaturesAccess = false,
  premiumPriceNpr = null,
  onOpenStudio,
  onRunVoiceCommand,
  onUnlockPremium,
}: {
  hasPremiumFeaturesAccess?: boolean;
  premiumPriceNpr?: number | null;
  onOpenStudio: (id: StudioId) => void;
  onRunVoiceCommand: (cmd: string) => void;
  onUnlockPremium?: () => void;
}) {
  const [category, setCategory] = useState<'All' | StudioMeta['category']>('All');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return STUDIOS_CATALOG.filter((s) => {
      if (category !== 'All' && s.category !== category) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.voiceExample.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  const showList = expanded || query.trim().length > 0 || category !== 'All';

  return (
    <div className="w-full px-3 pt-1.5 pb-24 space-y-3.5">
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[10px] font-semibold tracking-wide text-blue-600 dark:text-blue-400">
              BHAPUMA · 18+ STUDIOS
            </p>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              ROSHNI Creation Studios
            </h1>
          </div>
          <span
            data-testid="hub-premium-status-badge"
            className={`px-2.5 py-1 rounded-full text-[10px] font-bold flex items-center gap-1 shrink-0 ${
              hasPremiumFeaturesAccess
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
            }`}
          >
            {hasPremiumFeaturesAccess ? (
              <>
                <Unlock className="w-3 h-3" /> Unlocked
              </>
            ) : (
              <>
                <Lock className="w-3 h-3" /> Locked
              </>
            )}
          </span>
        </div>

        {!hasPremiumFeaturesAccess && (
          <div
            data-testid="hub-premium-lock-banner"
            className="neu-card rounded-3xl p-4 border border-amber-400/40 space-y-2.5"
          >
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div className="space-y-1 min-w-0">
                <h2 className="text-xs font-extrabold text-slate-900 dark:text-white">
                  18 Premium Features Package Required
                </h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  All 18 Creation Studios are sold separately from AI Subscription plans. Purchase and verify the 18 Premium Features package to unlock them.
                </p>
                <p className="text-[11px] font-bold text-blue-700 dark:text-sky-300">
                  {typeof premiumPriceNpr === 'number' && premiumPriceNpr > 0
                    ? `Package Price: ${formatNprPrice(premiumPriceNpr)}`
                    : 'Package Price: Not yet configured by Admin'}
                </p>
              </div>
            </div>
            {onUnlockPremium && (
              <button
                type="button"
                onClick={onUnlockPremium}
                data-testid="hub-unlock-premium-btn"
                className="neu-btn-blue w-full py-2.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                Go to Separate 18 Features Purchase
              </button>
            )}
          </div>
        )}

        <div className="neu-inset rounded-2xl px-3.5 py-2.5 flex items-center gap-2 w-full">
          <Search className="w-4 h-4 text-slate-500 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 18+ studios..."
            aria-label="Search studios"
            className="bg-transparent w-full text-sm text-slate-900 dark:text-white focus:outline-none"
          />
        </div>
      </div>

      {/* Collapsible Arrow Control for 18+ Features */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={showList}
        data-testid="hub-studios-arrow-btn"
        className="neu-card w-full rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer hover:ring-1 hover:ring-blue-400"
      >
        <div className="flex items-center gap-3 text-left min-w-0">
          <div className="w-9 h-9 rounded-xl neu-btn-blue flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
              18+ Creation Features
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {showList
                ? 'Tap arrow to collapse list'
                : hasPremiumFeaturesAccess
                  ? 'Tap arrow to open all 18+ studios'
                  : 'Locked — tap arrow to inspect all 18+ studios'}
            </div>
          </div>
        </div>
        <span className="neu-circle-btn w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-blue-600 dark:text-sky-400">
          {showList ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
        </span>
      </button>

      {showList && (
        <div data-testid="hub-studios-list" className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                  category === cat ? 'neu-btn-blue' : 'neu-pill text-slate-700 dark:text-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3">
            {filtered.map((studio) => (
              <div key={studio.id} className="neu-card rounded-3xl p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                      #{String(studio.number).padStart(2, '0')}
                    </span>
                    <span className="flex items-center gap-1.5">
                      {!hasPremiumFeaturesAccess && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                          <Lock className="w-2.5 h-2.5" /> Locked
                        </span>
                      )}
                      <span>{studio.modeTag}</span>
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">{studio.title}</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {studio.description}
                  </p>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => onRunVoiceCommand(studio.voiceExample)}
                    className="neu-inset w-full rounded-xl px-3 py-2 text-left text-[11px] text-slate-700 dark:text-slate-200 flex items-center gap-2 hover:ring-1 hover:ring-blue-400 cursor-pointer"
                    title="Run this voice command now"
                  >
                    <Mic className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span className="truncate">&ldquo;{studio.voiceExample}&rdquo;</span>
                  </button>

                  {hasPremiumFeaturesAccess ? (
                    <button
                      type="button"
                      onClick={() => onOpenStudio(studio.id)}
                      className="neu-btn-blue w-full py-2.5 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      Open Studio
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenStudio(studio.id)}
                      className="neu-pill w-full py-2.5 rounded-2xl text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Locked · Separate 18 Features Package
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

