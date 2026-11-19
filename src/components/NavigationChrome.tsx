import { useState } from 'react';
import {
  Bell,
  Bot,
  Camera,
  ChevronDown,
  ChevronRight,
  FileText,
  Globe,
  Home,
  KeyRound,
  Laptop,
  Lock,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Scale,
  Settings,
  ShieldCheck,
  Sparkles,
  Terminal,
  TrendingUp,
  X,
} from 'lucide-react';
import { STUDIOS_CATALOG } from '../data/presets';
import type { BrandingConfig, EntitlementState } from '../types/license';
import type { AssistantRunState, CoreViewId } from '../types/roshni';

interface NavigationChromeProps {
  activeView: CoreViewId;
  runState: AssistantRunState;
  notifications: string[];
  branding?: BrandingConfig;
  assistantNameOverride?: string;
  entitlement?: EntitlementState | null;
  onNavigate: (view: CoreViewId) => void;
  onToggleAssistant: () => void;
}

export function NavigationChrome({
  activeView,
  runState,
  notifications,
  branding,
  assistantNameOverride,
  entitlement,
  onNavigate,
  onToggleAssistant,
}: NavigationChromeProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [studiosExpanded, setStudiosExpanded] = useState(false);
  const isRunning = runState !== 'idle';
  const isStudioView = STUDIOS_CATALOG.some((s) => s.id === activeView);
  const hasPremiumAccess = Boolean(entitlement?.hasPremiumFeaturesAccess);
  const hasSubAccess = Boolean(entitlement?.hasActiveSubscription);
  const assistantName = assistantNameOverride?.trim() || branding?.assistantName || 'ROSHNI';
  const topTitle = activeView === 'scan' ? 'Scanner' : assistantName;
  const brandTagline = branding?.brandTagline || 'by BHARAT PUN MAGAR';
  const profileName = branding?.profileName || 'BHAPUMA';
  const footerText = branding?.footerText || 'v5.2.56 · BHARAT PUN MAGAR · BHAPUMA';

  const navAndClose = (view: CoreViewId) => {
    setDrawerOpen(false);
    setBellOpen(false);
    onNavigate(view);
  };

  return (
    <>
      {/* Compact Mobile Top Bar */}
      <header className="sticky top-0 z-30 px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
            data-testid="drawer-open-btn"
            className="neu-circle-btn w-9 h-9 rounded-full flex items-center justify-center text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => navAndClose('home')}
            className="text-left cursor-pointer"
          >
            <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white font-display">
              {topTitle}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 relative">
          {(isRunning || isStudioView) && (
            <button
              type="button"
              onClick={onToggleAssistant}
              data-testid="topbar-mic-btn"
              aria-label={isRunning ? 'Stop ROSHNI' : 'Start ROSHNI voice'}
              className={`px-3 py-1.5 rounded-full text-[11px] font-bold shadow-md flex items-center gap-1 cursor-pointer ${
                isRunning ? 'bg-rose-600 text-white' : 'neu-btn-blue'
              }`}
            >
              {isRunning ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => setBellOpen((b) => !b)}
            aria-label="Notifications"
            className="neu-circle-btn w-9 h-9 rounded-full flex items-center justify-center text-slate-800 dark:text-slate-100 relative cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {notifications.length > 0 && (
              <span className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-rose-500" />
            )}
          </button>

          {bellOpen && (
            <div className="absolute right-0 top-14 w-72 neu-card rounded-3xl p-4 space-y-2 z-50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white">{assistantName} Updates</span>
                <button
                  type="button"
                  onClick={() => setBellOpen(false)}
                  className="text-xs text-slate-500 cursor-pointer"
                >
                  Close
                </button>
              </div>
              {notifications.slice(0, 5).map((n, i) => (
                <div key={i} className="neu-inset rounded-xl px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
                  {n}
                </div>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Slide-out Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 sm:inset-y-0 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-[420px] sm:rounded-[28px] overflow-hidden z-50 flex">
          <div
            className="absolute inset-0 bg-slate-950/45"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />

          <aside
            aria-label="ROSHNI Drawer Menu"
            className="relative z-10 w-[300px] max-w-[85vw] h-full bg-[#dce7f7] dark:bg-[#0f1523] shadow-2xl flex flex-col justify-between overflow-y-auto p-4"
          >
            <div className="space-y-4">
              {/* Brand Header: Dynamic Branding (defaults to ROSHNI / BHARAT PUN MAGAR / BHAPUMA) */}
              <div className="neu-card rounded-3xl p-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-slate-950 flex items-center justify-center shrink-0 shadow-inner overflow-hidden">
                    {branding?.logoUrl ? (
                      <img src={branding.logoUrl} alt={assistantName} className="w-full h-full object-cover" />
                    ) : (
                      <svg viewBox="0 0 36 36" className="w-7 h-7" aria-hidden="true">
                        <circle cx="18" cy="18" r="14" fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="3 2" />
                        <circle cx="18" cy="18" r="7" fill="#f59e0b" />
                      </svg>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                      {assistantName}
                    </div>
                    <div className="text-[11px] font-semibold text-blue-700 dark:text-sky-400 truncate">
                      {brandTagline}
                    </div>
                    <div className="text-[10px] font-mono font-bold tracking-wider text-slate-500 dark:text-slate-400">
                      {profileName}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close drawer"
                  className="neu-circle-btn w-8 h-8 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* HOME Section */}
              <div className="space-y-1">
                <div className="px-2 text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  HOME
                </div>
                <DrawerItem
                  icon={Home}
                  label="Home"
                  active={activeView === 'home'}
                  onClick={() => navAndClose('home')}
                />
                <DrawerItem
                  icon={Bot}
                  label="BHAPUMA Home"
                  active={activeView === 'roshni-home'}
                  locked={!hasSubAccess}
                  onClick={() => navAndClose('roshni-home')}
                />
                <DrawerItem
                  icon={Mic}
                  label="Voice Command Hub"
                  active={activeView === 'voice-assistant'}
                  locked={!hasPremiumAccess}
                  onClick={() => navAndClose('voice-assistant')}
                />
              </div>

              {/* CREATION STUDIOS Section (18+ Capabilities — single option collapsed behind arrow until tapped) */}
              <div className="space-y-1">
                <div className="px-2 text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  CREATION STUDIOS (18+)
                </div>
                <button
                  type="button"
                  onClick={() => setStudiosExpanded((prev) => !prev)}
                  aria-expanded={studiosExpanded}
                  data-testid="drawer-studios-arrow-btn"
                  className={`w-full px-3.5 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer ${
                    activeView === 'studio-hub' || isStudioView
                      ? 'neu-btn-blue text-white'
                      : 'text-slate-800 dark:text-slate-100 hover:bg-white/40 dark:hover:bg-white/5'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Sparkles
                      className={`w-4 h-4 shrink-0 ${
                        activeView === 'studio-hub' || isStudioView
                          ? 'text-white'
                          : 'text-blue-600 dark:text-sky-400'
                      }`}
                    />
                    <span className="truncate">18+ Features List</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {!hasPremiumAccess && <Lock className="w-3.5 h-3.5 text-amber-500" />}
                    {studiosExpanded ? (
                      <ChevronDown className="w-4 h-4 shrink-0 opacity-80" />
                    ) : (
                      <ChevronRight className="w-4 h-4 shrink-0 opacity-80" />
                    )}
                  </span>
                </button>
                {studiosExpanded && (
                  <div data-testid="drawer-studios-list" className="pl-3 space-y-1">
                    {STUDIOS_CATALOG.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => navAndClose(st.id)}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer ${
                          activeView === st.id
                            ? 'neu-btn-blue text-white'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-white/40 dark:hover:bg-white/5'
                        }`}
                      >
                        <span className="truncate">
                          {String(st.number).padStart(2, '0')}. {st.shortTitle}
                        </span>
                        {!hasPremiumAccess && <Lock className="w-3 h-3 text-amber-500 shrink-0" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* KAAM-KAAJ Section */}
              <div className="space-y-1">
                <div className="px-2 text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  KAAM-KAAJ
                </div>
                <DrawerItem
                  icon={TrendingUp}
                  label="Markets"
                  active={activeView === 'markets'}
                  locked={!hasSubAccess}
                  onClick={() => navAndClose('markets')}
                />
                <DrawerItem
                  icon={FileText}
                  label="Documents"
                  active={activeView === 'documents'}
                  locked={!hasSubAccess}
                  onClick={() => navAndClose('documents')}
                />
                <DrawerItem
                  icon={Terminal}
                  label="Terminal"
                  active={activeView === 'terminal'}
                  locked={!hasSubAccess}
                  onClick={() => navAndClose('terminal')}
                />
                <DrawerItem
                  icon={Globe}
                  label="Browser"
                  active={activeView === 'browser'}
                  locked={!hasSubAccess}
                  onClick={() => navAndClose('browser')}
                />
              </div>

              {/* SYSTEM Section */}
              <div className="space-y-1">
                <div className="px-2 text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  SYSTEM
                </div>
                <DrawerItem
                  icon={KeyRound}
                  label="License & Subscription"
                  active={activeView === 'license'}
                  testId="drawer-license-btn"
                  onClick={() => navAndClose('license')}
                />
                <DrawerItem
                  icon={ShieldCheck}
                  label="Admin Dashboard"
                  active={activeView === 'admin'}
                  testId="drawer-admin-btn"
                  onClick={() => navAndClose('admin')}
                />
                <DrawerItem
                  icon={Settings}
                  label="Settings"
                  active={activeView === 'settings'}
                  onClick={() => navAndClose('settings')}
                />
                <DrawerItem
                  icon={Scale}
                  label="BHAPUMA Rules"
                  active={activeView === 'rules'}
                  onClick={() => navAndClose('rules')}
                />
                <DrawerItem
                  icon={Laptop}
                  label="PC <-> Phone"
                  active={activeView === 'pc-link'}
                  onClick={() => navAndClose('pc-link')}
                />
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-slate-400/25 text-[11px] font-mono text-slate-500 dark:text-slate-400 text-center">
              {footerText}
            </div>
          </aside>
        </div>
      )}

      {/* Compact Mobile Bottom Dock */}
      {!isStudioView && (
        <nav
          aria-label="Primary bottom navigation"
          className="fixed bottom-2 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[396px] z-30 neu-card rounded-[22px] px-2 py-1 flex items-center justify-around"
        >
          <DockBtn
            icon={Home}
            label="Home"
            active={activeView === 'home'}
            testId="dock-home-btn"
            onClick={() => navAndClose('home')}
          />
          <DockBtn
            icon={Camera}
            label="Scan"
            active={activeView === 'scan'}
            onClick={() => navAndClose('scan')}
          />

          {/* Raised Center Mic Button */}
          <button
            type="button"
            onClick={onToggleAssistant}
            aria-label={isRunning ? 'Turn off ROSHNI voice assistant' : 'Turn on ROSHNI voice assistant'}
            data-testid="dock-mic-btn"
            className={`-mt-5 w-12 h-12 rounded-full flex items-center justify-center shadow-xl transition-transform active:scale-95 cursor-pointer ${
              isRunning
                ? 'bg-gradient-to-br from-rose-500 to-rose-600 text-white ring-4 ring-rose-300/60'
                : 'neu-btn-blue ring-4 ring-[#dce7f7] dark:ring-[#0f1523]'
            }`}
          >
            {isRunning ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <DockBtn
            icon={Sparkles}
            label="Yaadein"
            active={activeView === 'yaadein'}
            onClick={() => navAndClose('yaadein')}
          />
          <DockBtn
            icon={MessageSquare}
            label="Chat"
            active={activeView === 'chat'}
            onClick={() => navAndClose('chat')}
          />
        </nav>
      )}
    </>
  );
}

function DrawerItem({
  icon: Icon,
  label,
  active,
  locked,
  testId,
  onClick,
}: {
  icon: typeof Home;
  label: string;
  active: boolean;
  locked?: boolean;
  testId?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className={`w-full px-3.5 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer ${
        active
          ? 'neu-btn-blue text-white'
          : 'text-slate-800 dark:text-slate-100 hover:bg-white/40 dark:hover:bg-white/5'
      }`}
    >
      <span className="flex items-center gap-3 min-w-0">
        <Icon className="w-4 h-4 shrink-0" />
        <span className="truncate">{label}</span>
      </span>
      {locked && !active && <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
    </button>
  );
}

function DockBtn({
  icon: Icon,
  label,
  active,
  testId,
  onClick,
}: {
  icon: typeof Home;
  label: string;
  active: boolean;
  testId?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className={`px-2 py-1 rounded-2xl flex flex-col items-center gap-0.5 text-[9.5px] font-bold cursor-pointer ${
        active
          ? 'neu-btn-blue text-white'
          : 'text-slate-700 dark:text-slate-200'
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
      <span>{label}</span>
    </button>
  );
}
