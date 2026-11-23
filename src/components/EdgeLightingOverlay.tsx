import { useEffect, useRef } from 'react';
import type { AssistantRunState } from '../types/roshni';
import { computeEdgeLightingFrame } from '../utils/studioLogic';

interface EdgeLightingOverlayProps {
  enabled: boolean;
  runState: AssistantRunState;
}

const BORDER_RING_MASK = {
  WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
  WebkitMaskComposite: 'xor' as const,
  mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
  maskComposite: 'exclude' as const,
};

/**
 * Latest iPhone Pro Max / Apple Intelligence Siri Full-Perimeter Edge Border Effect:
 * - Rich, thick multi-layer iridescent Siri bezel light (Magenta -> Violet -> Electric Blue -> Cyan -> Orchid -> Coral)
 * - Deep inward OLED screen-edge plasma bloom so the border effect is lush and unmistakable (never faint)
 * - Counter-flowing liquid spectrum halo + dual specular highlights + glass outer bezel hairline
 * - Surges thicker, brighter, and faster when thinking or speaking; stays pointer-events-none.
 */
export function EdgeLightingOverlay({ enabled, runState }: EdgeLightingOverlayProps) {
  const isActive = enabled && runState !== 'idle';
  const isThinking = runState === 'thinking' || runState === 'speaking';

  const veilRef = useRef<HTMLDivElement | null>(null);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const rimRef = useRef<HTMLDivElement | null>(null);
  const cometRef = useRef<HTMLDivElement | null>(null);
  const bloomRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    if (!isActive) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const applyFrame = (t: number) => {
      const f = computeEdgeLightingFrame(t, isThinking);
      const [hMagenta, hViolet, hBlue, hCyan, hOrchid, hCoral] = f.hues;
      const sat = f.saturation;
      const lit = f.lightness;

      // Primary Apple Intelligence Siri liquid spectrum ribbon
      const siriSpectrum = `conic-gradient(from ${f.angleDeg}deg at 50% 50%, ${[
        `hsl(${hMagenta} ${sat}% ${lit}%) 0%`,
        `hsl(${hOrchid} ${sat}% ${lit + 3}%) 16%`,
        `hsl(${hViolet} ${sat}% ${lit + 2}%) 32%`,
        `hsl(${hBlue} ${sat}% ${lit}%) 49%`,
        `hsl(${hCyan} ${sat}% ${lit + 5}%) 66%`,
        `hsl(${hCoral} ${Math.max(92, sat - 2)}% ${lit + 4}%) 83%`,
        `hsl(${hMagenta} ${sat}% ${lit}%) 100%`,
      ].join(', ')})`;

      // Counter-rotating soft Siri chromatic plasma veil
      const siriCounterHalo = `conic-gradient(from ${f.counterAngleDeg}deg at 50% 50%, ${[
        `hsla(${hViolet}, ${sat}%, ${lit + 4}%, 0.96) 0%`,
        `hsla(${hCyan}, ${sat}%, ${lit + 6}%, 0.94) 24%`,
        `hsla(${hMagenta}, ${sat}%, ${lit + 2}%, 0.96) 50%`,
        `hsla(${hCoral}, ${sat}%, ${lit + 5}%, 0.90) 74%`,
        `hsla(${hViolet}, ${sat}%, ${lit + 4}%, 0.96) 100%`,
      ].join(', ')})`;

      // Traveling white-pearl / cyan / magenta specular bezel waves
      const flareAlpha = f.flareStrength;
      const specularSweeps = `conic-gradient(from ${f.cometAngleDeg}deg at 50% 50%, ${[
        `transparent 0%`,
        `hsla(${hCyan}, 100%, 76%, ${(flareAlpha * 0.96).toFixed(2)}) 8%`,
        `hsla(0, 0%, 100%, ${(flareAlpha * 0.95).toFixed(2)}) 12%`,
        `hsla(${hViolet}, 100%, 72%, ${(flareAlpha * 0.88).toFixed(2)}) 19%`,
        `transparent 31%`,
        `transparent 50%`,
        `hsla(${hMagenta}, 100%, 72%, ${(flareAlpha * 0.95).toFixed(2)}) 58%`,
        `hsla(0, 0%, 100%, ${(flareAlpha * 0.92).toFixed(2)}) 62%`,
        `hsla(${hCoral}, 100%, 74%, ${(flareAlpha * 0.85).toFixed(2)}) 69%`,
        `transparent 81%`,
        `transparent 100%`,
      ].join(', ')})`;

      if (veilRef.current) {
        veilRef.current.style.background = siriSpectrum;
        veilRef.current.style.filter = `blur(${f.bloomBlurPx}px) saturate(1.28)`;
        veilRef.current.style.opacity = String(Math.min(1, f.glowOpacity * (isThinking ? 0.98 : 0.90)));
      }

      if (haloRef.current) {
        haloRef.current.style.background = siriCounterHalo;
        haloRef.current.style.filter = `blur(${isThinking ? 9 : 6.5}px) saturate(1.25)`;
        haloRef.current.style.opacity = String(Math.min(1, f.glowOpacity * 0.95));
      }

      if (rimRef.current) {
        rimRef.current.style.background = siriSpectrum;
        rimRef.current.style.padding = `${f.borderThicknessPx}px`;
        rimRef.current.style.filter = 'saturate(1.22)';
        rimRef.current.style.opacity = String(f.glowOpacity);
      }

      if (cometRef.current) {
        cometRef.current.style.background = specularSweeps;
        cometRef.current.style.padding = `${Math.max(3.6, f.borderThicknessPx - 0.6)}px`;
        cometRef.current.style.opacity = String(Math.min(1, flareAlpha + 0.16));
      }

      if (bloomRef.current) {
        const magentaGlow = `hsla(${hMagenta}, 98%, 58%, ${isThinking ? 0.44 : 0.34})`;
        const violetGlow = `hsla(${hViolet}, 96%, 60%, ${isThinking ? 0.40 : 0.30})`;
        const cyanGlow = `hsla(${hCyan}, 98%, 58%, ${isThinking ? 0.36 : 0.26})`;
        bloomRef.current.style.boxShadow = [
          `inset 0 0 ${isThinking ? 28 : 20}px ${magentaGlow}`,
          `inset 0 0 ${isThinking ? 58 : 42}px ${violetGlow}`,
          `inset 0 0 ${isThinking ? 92 : 68}px ${cyanGlow}`,
        ].join(', ');
      }
    };

    if (reducedMotion) {
      applyFrame(1600);
      return;
    }

    const start = performance.now();
    let lastPaint = -100;
    const tick = (now: number) => {
      if (now - lastPaint >= 24) {
        lastPaint = now;
        applyFrame(now - start);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    applyFrame(0);
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isActive, isThinking]);

  const statusAttr = !isActive ? 'idle' : isThinking ? 'thinking' : 'active';

  return (
    <div
      data-testid="edge-lighting-overlay"
      data-edge-lighting={statusAttr}
      data-edge-style="iphone-promax-siri-edge"
      aria-hidden="true"
      className={`fixed inset-0 sm:inset-y-0 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-[420px] sm:rounded-[28px] overflow-hidden pointer-events-none z-40 transition-opacity duration-300 ${
        isActive ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Layer 1: Deep Inward iPhone Pro Max OLED Edge Bloom */}
      <div ref={bloomRef} className="absolute inset-0 rounded-[24px] sm:rounded-[28px]" />

      {/* Layer 2: Wide Blurred Apple Intelligence Siri Plasma Bezel */}
      <div
        ref={veilRef}
        className="absolute inset-0 rounded-[24px] sm:rounded-[28px]"
        style={{
          padding: isThinking ? '26px' : '19px',
          ...BORDER_RING_MASK,
        }}
      />

      {/* Layer 3: Counter-Flowing Iridescent Siri Chromatic Halo */}
      <div
        ref={haloRef}
        className="absolute inset-0 rounded-[24px] sm:rounded-[28px]"
        style={{
          padding: isThinking ? '13px' : '9px',
          ...BORDER_RING_MASK,
        }}
      />

      {/* Layer 4: Bold Liquid-Glass Siri Perimeter Ribbon */}
      <div
        ref={rimRef}
        className="absolute inset-0 rounded-[24px] sm:rounded-[28px]"
        style={{
          padding: '4.8px',
          ...BORDER_RING_MASK,
        }}
      />

      {/* Layer 5: Dual Traveling White-Cyan & Magenta Siri Specular Sweeps */}
      <div
        ref={cometRef}
        className="absolute inset-0 rounded-[24px] sm:rounded-[28px] mix-blend-screen"
        style={{
          padding: '4.2px',
          ...BORDER_RING_MASK,
        }}
      />

      {/* Layer 6: Subtle Super Retina Glass Bevel Inner Specular Rim */}
      <div
        className="absolute inset-[1px] rounded-[23px] sm:rounded-[27px] border border-white/35"
      />
    </div>
  );
}
