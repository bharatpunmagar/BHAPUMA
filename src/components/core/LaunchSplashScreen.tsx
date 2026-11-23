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
      className={`fixed inset-0 sm:inset-y-0 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-full sm:max-w-[420px] sm:rounded-[28px] z-[9500] overflow-hidden bg-[#0a1020] text-white flex flex-col items-center justify-center text-center px-6 cursor-pointer select-none transition-[opacity,transform] duration-300 ease-out ${
        exiting ? 'opacity-0 scale-[1.02]' : 'opacity-100 scale-100'
      }`}
    >
      {/* Subtle layered atmospheric radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(59,130,246,0.28)_0%,rgba(14,165,233,0.1)_38%,transparent_72%)]"
      />

      {/* Responsive Full-Width Centered Stack Sharing Exact Vertical Axis */}
      <div
        data-testid="launch-splash-stack"
        className="relative z-10 w-full flex flex-col items-center justify-center text-center gap-5"
      >
        {/* Animated Orbital Core Emblem (Logo) */}
        <div className="relative w-28 h-28 mx-auto flex items-center justify-center shrink-0 animate-launch-orb">
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-sky-400/35 border-dashed animate-orb-spin"
          />
          <div
            aria-hidden="true"
            className="absolute inset-2.5 rounded-full border border-blue-400/50 shadow-[0_0_28px_rgba(59,130,246,0.45)] animate-orb-breathe"
          />
          <div className="relative w-[74px] h-[74px] rounded-2xl overflow-hidden shadow-[0_0_32px_rgba(96,165,250,0.65)] ring-1 ring-sky-300/40 bg-[#030612] flex items-center justify-center">
            <img
              src="/assets/aistudio/file_00000000f4448211968ddbb824714066_13770536.png"
              alt="BHAPUMA"
              loading="eager"
              decoding="sync"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        {/* BHAPUMA Title */}
        <div className="relative w-full overflow-hidden py-0.5 flex items-center justify-center text-center animate-launch-title">
          <h1
            className="w-full text-center font-display text-[32px] sm:text-4xl font-black tracking-[0.2em] text-transparent bg-clip-text bg-gradient-to-r from-white via-sky-200 to-blue-300 leading-none"
            style={{ textIndent: '0.2em' }}
          >
            BHAPUMA
          </h1>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent -skew-x-12 animate-launch-sheen"
          />
        </div>

        {/* ASSISTANT Subtitle */}
        <div
          className="w-full text-center text-xs font-extrabold uppercase tracking-[0.44em] text-sky-300 leading-none animate-launch-subtitle"
          style={{ textIndent: '0.44em' }}
        >
          ASSISTANT
        </div>

        {/* Centered Divider & BHARAT PUN MAGAR Owner Name */}
        <div className="w-full flex flex-col items-center justify-center text-center gap-3.5">
          <div className="w-28 h-px mx-auto bg-gradient-to-r from-transparent via-sky-400/80 to-transparent origin-center animate-launch-divider" />
          <div
            className="w-full text-center text-[11px] sm:text-xs font-mono font-bold tracking-[0.22em] text-slate-200 leading-snug animate-launch-creator"
            style={{ textIndent: '0.22em' }}
          >
            BHARAT PUN MAGAR
          </div>
        </div>

        {/* Tap to continue Button */}
        <button
          type="button"
          data-testid="launch-splash-skip"
          onClick={(e) => {
            e.stopPropagation();
            handleSkip();
          }}
          className="mx-auto inline-flex items-center justify-center px-5 py-2 rounded-full text-[11px] font-semibold tracking-[0.08em] text-sky-200/85 hover:text-white border border-sky-400/25 hover:border-sky-300/50 transition-colors cursor-pointer animate-launch-hint text-center"
          style={{ textIndent: '0.08em' }}
        >
          Tap to continue
        </button>
      </div>
    </div>
  );
}
