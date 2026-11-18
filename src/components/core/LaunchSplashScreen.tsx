import { useEffect, useState } from 'react';

interface LaunchSplashScreenProps {
  onFinish: () => void;
}

export function LaunchSplashScreen({ onFinish }: LaunchSplashScreenProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setExiting(true);
    }, 1850);
    const doneTimer = window.setTimeout(() => {
      onFinish();
    }, 2250);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onFinish]);

  const handleSkip = () => {
    setExiting(true);
    window.setTimeout(onFinish, 180);
  };

  return (
    <div
      data-testid="launch-splash-screen"
      onClick={handleSkip}
      role="status"
      aria-label="BHAPUMA ASSISTANT BHARAT PUN MAGAR"
      className={`fixed inset-0 sm:inset-y-0 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-[420px] sm:rounded-[28px] z-[9500] overflow-hidden bg-[#0a1020] text-white flex flex-col items-center justify-center px-6 cursor-pointer select-none transition-[opacity,transform] duration-300 ease-out ${
        exiting ? 'opacity-0 scale-[1.02]' : 'opacity-100 scale-100'
      }`}
    >
      {/* Subtle layered atmospheric radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(59,130,246,0.28)_0%,rgba(14,165,233,0.1)_38%,transparent_72%)]"
      />

      {/* Animated Orbital Core Emblem */}
      <div className="relative w-28 h-28 mb-7 flex items-center justify-center animate-launch-orb">
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-full border border-sky-400/35 border-dashed animate-orb-spin"
        />
        <div
          aria-hidden="true"
          className="absolute inset-2.5 rounded-full border border-blue-400/50 shadow-[0_0_28px_rgba(59,130,246,0.45)] animate-orb-breathe"
        />
        <div className="relative w-14 h-14 rounded-full bg-gradient-to-br from-[#62b0ff] via-[#2f80ed] to-[#1d4ed8] shadow-[0_0_32px_rgba(96,165,250,0.65)] flex items-center justify-center">
          <span className="font-display text-xl font-black tracking-tight text-white">B</span>
        </div>
      </div>

      {/* Staggered Animated Typography: BHAPUMA / ASSISTANT / BHARAT PUN MAGAR */}
      <div className="relative text-center space-y-2.5 max-w-[340px]">
        <div className="relative overflow-hidden py-0.5 animate-launch-title">
          <h1 className="font-display text-4xl font-black tracking-[0.2em] text-transparent bg-clip-text bg-gradient-to-r from-white via-sky-200 to-blue-300 leading-none pl-[0.2em]">
            BHAPUMA
          </h1>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent -skew-x-12 animate-launch-sheen"
          />
        </div>

        <div className="text-xs font-extrabold uppercase text-sky-300 pl-[0.44em] animate-launch-subtitle">
          ASSISTANT
        </div>

        <div className="mx-auto w-28 h-px bg-gradient-to-r from-transparent via-sky-400/80 to-transparent origin-center animate-launch-divider" />

        <div className="pt-1 text-xs font-mono font-bold tracking-[0.22em] text-slate-200 pl-[0.22em] animate-launch-creator">
          BHARAT PUN MAGAR
        </div>
      </div>

      <button
        type="button"
        data-testid="launch-splash-skip"
        onClick={(e) => {
          e.stopPropagation();
          handleSkip();
        }}
        className="mt-10 px-4 py-2 rounded-full text-[11px] font-semibold tracking-wider text-sky-200/80 hover:text-white border border-sky-400/25 hover:border-sky-300/50 transition-colors cursor-pointer animate-launch-hint"
      >
        Tap to continue
      </button>
    </div>
  );
}
