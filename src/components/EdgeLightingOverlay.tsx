import { useEffect, useRef } from 'react';
import type { AssistantRunState } from '../types/roshni';
import { computeEdgeLightingFrame } from '../utils/studioLogic';

interface EdgeLightingOverlayProps {
  enabled: boolean;
  runState: AssistantRunState;
}

/**
 * Google Gemini-Style Running 4-Edge Border Light Effect.
 * - Hugs all 4 borders of the 380px ROSHNI mobile screen (full viewport on phones,
 *   centered phone frame on desktop/tablet).
 * - Uses smooth rotating Gemini aurora palette (Google Blue -> Cyan -> Indigo -> Violet -> Magenta)
 *   with soft inward bloom and crisp rim light while never blocking touch interactions.
 */
export function EdgeLightingOverlay({ enabled, runState }: EdgeLightingOverlayProps) {
  const isActive = enabled && runState !== 'idle';
  const isThinking = runState === 'thinking' || runState === 'speaking';

  const frameRef = useRef<HTMLDivElement | null>(null);
  const auraRef = useRef<HTMLDivElement | null>(null);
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
      const stopColors = [
        `hsl(${f.hues[0]} ${f.saturation}% ${f.lightness}%) 0%`,
        `hsl(${f.hues[1]} ${f.saturation}% ${f.lightness + 4}%) 18%`,
        `hsl(${f.hues[2]} ${f.saturation}% ${f.lightness}%) 36%`,
        `hsl(${f.hues[3]} ${f.saturation}% ${f.lightness}%) 54%`,
        `hsl(${f.hues[4]} ${f.saturation}% ${f.lightness}%) 72%`,
        `hsl(${f.hues[5]} ${f.saturation}% ${f.lightness + 4}%) 88%`,
        `hsl(${f.hues[0]} ${f.saturation}% ${f.lightness}%) 100%`,
      ].join(', ');

      const gradient = `conic-gradient(from ${f.angleDeg}deg at 50% 50%, ${stopColors})`;

      if (frameRef.current) {
        frameRef.current.style.background = gradient;
        frameRef.current.style.opacity = String(f.glowOpacity);
      }
      if (auraRef.current) {
        const blueGlow = `hsla(${f.hues[0]}, 96%, 62%, ${isThinking ? 0.52 : 0.36})`;
        const cyanGlow = `hsla(${f.hues[1]}, 95%, 64%, ${isThinking ? 0.42 : 0.28})`;
        const violetGlow = `hsla(${f.hues[3]}, 92%, 65%, ${isThinking ? 0.44 : 0.3})`;
        auraRef.current.style.boxShadow = [
          `inset 0 0 ${isThinking ? 18 : 12}px ${blueGlow}`,
          `inset 0 0 ${isThinking ? 34 : 24}px ${cyanGlow}`,
          `inset 0 0 ${isThinking ? 52 : 36}px ${violetGlow}`,
        ].join(', ');
      }
    };

    if (frameRef.current) {
      frameRef.current.style.padding = isThinking ? '4.5px' : '3px';
    }

    if (reducedMotion) {
      applyFrame(1200);
      return;
    }

    const start = performance.now();
    let lastPaint = -100;
    const tick = (now: number) => {
      if (now - lastPaint >= 33) {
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
      aria-hidden="true"
      className={`fixed inset-0 sm:inset-y-0 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-[420px] sm:rounded-[28px] overflow-hidden pointer-events-none z-40 transition-opacity duration-300 ${
        isActive ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Gemini Soft Inward Aurora Bloom */}
      <div ref={auraRef} className="absolute inset-0 sm:rounded-[28px]" />

      {/* Crisp 4-Edge Running Gemini Rim Light */}
      <div
        ref={frameRef}
        className="absolute inset-0 sm:rounded-[28px]"
        style={{
          padding: '3.5px',
          WebkitMask:
            'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          maskComposite: 'exclude',
        }}
      />
    </div>
  );
}
