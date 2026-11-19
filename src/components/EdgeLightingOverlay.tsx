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
 * Latest Google Gemini 4-Edge Liquid Aurora Border Lighting.
 * - Multi-layered edge glow:
 *   1) Deep blurred inward OLED aurora veil (bleeds light smoothly into all 4 edges)
 *   2) Counter-rotating chromatic mid halo
 *   3) Crisp 4-edge liquid-glass inner hairline
 *   4) Fast dual specular white-cyan & iris comet sweeps hugging the perimeter
 * - Hugs the 420px phone viewport seamlessly and stays pointer-events-none.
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
      const [hBlue, hCyan, hMint, hIris, hRose, hGold] = f.hues;
      const sat = f.saturation;
      const lit = f.lightness;

      // Primary Gemini Liquid Aurora Ribbon (non-uniform fluid stops)
      const auroraGradient = `conic-gradient(from ${f.angleDeg}deg at 50% 50%, ${[
        `hsl(${hBlue} ${sat}% ${lit}%) 0%`,
        `hsl(${hCyan} ${sat}% ${lit + 6}%) 16%`,
        `hsl(${hMint} ${Math.max(82, sat - 6)}% ${lit + 2}%) 29%`,
        `hsl(${hBlue} ${sat}% ${lit}%) 44%`,
        `hsl(${hIris} ${sat}% ${lit + 3}%) 61%`,
        `hsl(${hRose} ${Math.max(88, sat - 4)}% ${lit + 4}%) 78%`,
        `hsl(${hGold} ${sat}% ${lit + 8}%) 89%`,
        `hsl(${hBlue} ${sat}% ${lit}%) 100%`,
      ].join(', ')})`;

      // Counter-rotating soft diffuse plasma halo
      const haloGradient = `conic-gradient(from ${f.counterAngleDeg}deg at 50% 50%, ${[
        `hsla(${hCyan}, ${sat}%, ${lit + 8}%, 0.92) 0%`,
        `hsla(${hBlue}, ${sat}%, ${lit}%, 0.86) 24%`,
        `hsla(${hIris}, ${sat}%, ${lit + 5}%, 0.92) 50%`,
        `hsla(${hRose}, ${sat}%, ${lit + 4}%, 0.78) 74%`,
        `hsla(${hCyan}, ${sat}%, ${lit + 8}%, 0.92) 100%`,
      ].join(', ')})`;

      // Dual high-energy specular comet arcs racing along opposite edges
      const flareAlpha = f.flareStrength;
      const cometGradient = `conic-gradient(from ${f.cometAngleDeg}deg at 50% 50%, ${[
        `transparent 0%`,
        `hsla(${hCyan}, 100%, 78%, ${(flareAlpha * 0.95).toFixed(2)}) 7%`,
        `hsla(0, 0%, 100%, ${(flareAlpha * 0.9).toFixed(2)}) 11%`,
        `hsla(${hBlue}, 100%, 68%, ${(flareAlpha * 0.75).toFixed(2)}) 17%`,
        `transparent 28%`,
        `transparent 50%`,
        `hsla(${hIris}, 100%, 76%, ${(flareAlpha * 0.9).toFixed(2)}) 58%`,
        `hsla(0, 0%, 100%, ${(flareAlpha * 0.85).toFixed(2)}) 62%`,
        `hsla(${hRose}, 98%, 70%, ${(flareAlpha * 0.7).toFixed(2)}) 68%`,
        `transparent 79%`,
        `transparent 100%`,
      ].join(', ')})`;

      if (veilRef.current) {
        veilRef.current.style.background = auroraGradient;
        veilRef.current.style.filter = `blur(${f.bloomBlurPx}px)`;
        veilRef.current.style.opacity = String(Math.min(1, f.glowOpacity * (isThinking ? 0.95 : 0.78)));
      }

      if (haloRef.current) {
        haloRef.current.style.background = haloGradient;
        haloRef.current.style.filter = `blur(${isThinking ? 5.5 : 3.5}px)`;
        haloRef.current.style.opacity = String(Math.min(1, f.glowOpacity * 0.88));
      }

      if (rimRef.current) {
        rimRef.current.style.background = auroraGradient;
        rimRef.current.style.padding = `${f.borderThicknessPx}px`;
        rimRef.current.style.opacity = String(f.glowOpacity);
      }

      if (cometRef.current) {
        cometRef.current.style.background = cometGradient;
        cometRef.current.style.padding = `${Math.max(2, f.borderThicknessPx - 0.3)}px`;
        cometRef.current.style.opacity = String(Math.min(1, flareAlpha + 0.12));
      }

      if (bloomRef.current) {
        const blueGlow = `hsla(${hBlue}, 98%, 62%, ${isThinking ? 0.38 : 0.24})`;
        const cyanGlow = `hsla(${hCyan}, 98%, 64%, ${isThinking ? 0.32 : 0.2})`;
        const irisGlow = `hsla(${hIris}, 94%, 66%, ${isThinking ? 0.34 : 0.22})`;
        bloomRef.current.style.boxShadow = [
          `inset 0 0 ${isThinking ? 20 : 14}px ${blueGlow}`,
          `inset 0 0 ${isThinking ? 42 : 28}px ${cyanGlow}`,
          `inset 0 0 ${isThinking ? 68 : 44}px ${irisGlow}`,
        ].join(', ');
      }
    };

    if (reducedMotion) {
      applyFrame(1400);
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
      data-edge-style="gemini-latest-aurora"
      aria-hidden="true"
      className={`fixed inset-0 sm:inset-y-0 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-[420px] sm:rounded-[28px] overflow-hidden pointer-events-none z-40 transition-opacity duration-300 ${
        isActive ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Layer 1: Deep Inward Glass Ambient Vignette */}
      <div ref={bloomRef} className="absolute inset-0 sm:rounded-[28px]" />

      {/* Layer 2: Blurred Liquid-Aurora Inward Light Bleed */}
      <div
        ref={veilRef}
        className="absolute inset-0 sm:rounded-[28px]"
        style={{
          padding: isThinking ? '14px' : '10px',
          ...BORDER_RING_MASK,
        }}
      />

      {/* Layer 3: Counter-Rotating Chromatic Soft Halo */}
      <div
        ref={haloRef}
        className="absolute inset-0 sm:rounded-[28px]"
        style={{
          padding: isThinking ? '7px' : '5px',
          ...BORDER_RING_MASK,
        }}
      />

      {/* Layer 4: Crisp 4-Edge Gemini Liquid Rim Hairline */}
      <div
        ref={rimRef}
        className="absolute inset-0 sm:rounded-[28px]"
        style={{
          padding: '2.6px',
          ...BORDER_RING_MASK,
        }}
      />

      {/* Layer 5: Dual Traveling Specular Gemini Comet Sweeps */}
      <div
        ref={cometRef}
        className="absolute inset-0 sm:rounded-[28px] mix-blend-screen"
        style={{
          padding: '2.4px',
          ...BORDER_RING_MASK,
        }}
      />
    </div>
  );
}

