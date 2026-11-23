import { useEffect, useRef } from 'react';
import type { AssistantRunState, HomeOrbMode } from '../types/roshni';
import { resolveHomeOrbVisual } from '../utils/studioLogic';

interface RoshniOrbProps {
  runState: AssistantRunState;
  onToggle: () => void;
  size?: number;
  orbMode?: HomeOrbMode;
  customImageUrl?: string;
  ringEnabled?: boolean;
}

const SIRI_RING_MASK = {
  WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
  WebkitMaskComposite: 'xor' as const,
  mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
  maskComposite: 'exclude' as const,
};

/**
 * iPhone Pro Max / Apple Intelligence Siri Liquid Orb & Custom Home Icon:
 * - Default mode: Translucent obsidian-iris glass sphere with layered iridescent Siri fluid waves
 * - Custom mode: User's gallery photo or official BHAPUMA emblem centered cleanly inside the glass sphere
 * - Outer rotating Siri spectrum aura ring that breathes softly on standby and surges when active
 */
export function RoshniOrb({
  runState,
  onToggle,
  size = 216,
  orbMode = 'siri',
  customImageUrl,
  ringEnabled = true,
}: RoshniOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<AssistantRunState>(runState);
  stateRef.current = runState;

  const visual = resolveHomeOrbVisual(orbMode, customImageUrl);

  useEffect(() => {
    if (visual.mode !== 'siri') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const dim = size - 40;
    canvas.width = dim * dpr;
    canvas.height = dim * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const waves = [
      { color: '255, 46, 147', freq: 1.45, speed: 0.036, amp: 0.24, phase: 0.0, rot: -0.26 },
      { color: '168, 85, 247', freq: 1.75, speed: -0.031, amp: 0.22, phase: 1.3, rot: -0.08 },
      { color: '59, 130, 246', freq: 1.35, speed: 0.028, amp: 0.23, phase: 2.5, rot: 0.10 },
      { color: '56, 189, 248', freq: 1.85, speed: -0.042, amp: 0.20, phase: 3.8, rot: 0.28 },
      { color: '251, 113, 133', freq: 1.55, speed: 0.033, amp: 0.19, phase: 5.0, rot: 0.44 },
    ];

    let t = 0;
    let rafId = 0;
    const reducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const draw = () => {
      const st = stateRef.current;
      const isThinkingState = st === 'thinking' || st === 'speaking';
      const isActiveState = st !== 'idle';
      const energy = isThinkingState ? 1.48 : isActiveState ? 1.22 : 0.78;
      t += isThinkingState ? 0.85 : isActiveState ? 0.62 : 0.36;

      const cx = dim / 2;
      const cy = dim / 2;
      const radius = dim * 0.49;

      ctx.clearRect(0, 0, dim, dim);

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      const baseGrad = ctx.createRadialGradient(cx * 0.85, cy * 0.78, 6, cx, cy, radius);
      baseGrad.addColorStop(0, '#2a1859');
      baseGrad.addColorStop(0.52, '#101536');
      baseGrad.addColorStop(1, '#050712');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, dim, dim);

      ctx.globalCompositeOperation = 'screen';
      waves.forEach((w, idx) => {
        const orbitAngle = t * w.speed + w.phase;
        const lobeX = cx + Math.cos(orbitAngle) * (dim * 0.14 * energy);
        const lobeY = cy + Math.sin(orbitAngle * 1.15) * (dim * 0.14 * energy);
        const lobeR = dim * (0.36 + 0.05 * Math.sin(t * 0.04 + idx));

        const g = ctx.createRadialGradient(lobeX, lobeY, 2, lobeX, lobeY, lobeR);
        const lobeAlpha = isActiveState ? 0.62 : 0.44;
        g.addColorStop(0, `rgba(${w.color}, ${lobeAlpha})`);
        g.addColorStop(0.55, `rgba(${w.color}, ${(lobeAlpha * 0.38).toFixed(2)})`);
        g.addColorStop(1, `rgba(${w.color}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(lobeX, lobeY, lobeR, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(w.rot + Math.sin(t * 0.015 + w.phase) * 0.22);

        const span = radius * 0.98;
        const step = 1.5;
        const upperPts: Array<{ x: number; y: number }> = [];
        const lowerPts: Array<{ x: number; y: number }> = [];

        for (let x = -span; x <= span; x += step) {
          const norm = x / span;
          const envelope = Math.pow(Math.max(0, 1 - norm * norm), 1.55);
          const primary =
            Math.sin(norm * w.freq * Math.PI + t * 0.065 + w.phase) *
            (dim * w.amp * energy) *
            envelope;
          const secondary =
            Math.cos(norm * (w.freq * 0.72) * Math.PI - t * 0.048 + w.phase) *
            (dim * w.amp * 0.45 * energy) *
            envelope;
          upperPts.push({ x, y: primary });
          lowerPts.push({ x, y: -primary * 0.55 + secondary });
        }

        ctx.beginPath();
        ctx.moveTo(upperPts[0].x, upperPts[0].y);
        for (let i = 1; i < upperPts.length; i++) {
          ctx.lineTo(upperPts[i].x, upperPts[i].y);
        }
        for (let i = lowerPts.length - 1; i >= 0; i--) {
          ctx.lineTo(lowerPts[i].x, lowerPts[i].y);
        }
        ctx.closePath();

        const ribbonFill = ctx.createLinearGradient(-span, 0, span, 0);
        const fillOpacity = isThinkingState ? 0.38 : isActiveState ? 0.30 : 0.22;
        ribbonFill.addColorStop(0, `rgba(${w.color}, 0)`);
        ribbonFill.addColorStop(0.25, `rgba(${w.color}, ${fillOpacity})`);
        ribbonFill.addColorStop(0.5, `rgba(255, 255, 255, ${(fillOpacity * 0.65).toFixed(2)})`);
        ribbonFill.addColorStop(0.75, `rgba(${w.color}, ${fillOpacity})`);
        ribbonFill.addColorStop(1, `rgba(${w.color}, 0)`);
        ctx.fillStyle = ribbonFill;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(upperPts[0].x, upperPts[0].y);
        for (let i = 1; i < upperPts.length; i++) {
          ctx.lineTo(upperPts[i].x, upperPts[i].y);
        }
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = `rgba(${w.color}, ${isActiveState ? 0.78 : 0.55})`;
        ctx.lineWidth = isThinkingState ? 2.4 : isActiveState ? 2.0 : 1.5;
        ctx.stroke();

        ctx.restore();
      });

      ctx.globalCompositeOperation = 'source-over';
      const innerDepth = ctx.createRadialGradient(cx, cy, radius * 0.58, cx, cy, radius);
      innerDepth.addColorStop(0, 'rgba(5, 7, 18, 0)');
      innerDepth.addColorStop(0.82, 'rgba(6, 8, 22, 0.28)');
      innerDepth.addColorStop(1, 'rgba(4, 6, 18, 0.65)');
      ctx.fillStyle = innerDepth;
      ctx.fillRect(0, 0, dim, dim);

      const gloss = ctx.createRadialGradient(
        cx - radius * 0.28,
        cy - radius * 0.34,
        2,
        cx - radius * 0.18,
        cy - radius * 0.24,
        radius * 0.68
      );
      gloss.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
      gloss.addColorStop(0.35, 'rgba(224, 242, 254, 0.16)');
      gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = gloss;
      ctx.fillRect(0, 0, dim, dim);

      ctx.restore();

      if (!reducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [size, visual.mode]);

  const isRunning = runState !== 'idle';
  const isThinking = runState === 'thinking' || runState === 'speaking';

  return (
    <div
      data-testid="roshni-siri-orb"
      data-orb-style="iphone-promax-siri-orb"
      data-orb-mode={orbMode}
      className="relative flex items-center justify-center select-none"
      style={{ width: size + 36, height: size + 20 }}
    >
      {/* Ambient Siri Soft Halo Bloom Behind Orb */}
      {ringEnabled && (
        <div
          aria-hidden="true"
          className={`absolute rounded-full pointer-events-none transition-all duration-300 ${
            isRunning ? 'animate-orb-breathe' : ''
          }`}
          style={{
            width: size + 4,
            height: size + 4,
            background:
              'conic-gradient(from 0deg, rgba(255,46,147,0.48), rgba(157,78,221,0.48), rgba(59,130,246,0.48), rgba(56,189,248,0.48), rgba(251,113,133,0.48), rgba(255,46,147,0.48))',
            filter: isThinking ? 'blur(22px)' : isRunning ? 'blur(18px)' : 'blur(14px)',
            opacity: isThinking ? 0.92 : isRunning ? 0.78 : 0.46,
          }}
        />
      )}

      {/* Rotating Apple Intelligence Iridescent Outer Ring */}
      {ringEnabled && (
        <div
          aria-hidden="true"
          className="absolute rounded-full pointer-events-none animate-orb-spin"
          style={{
            width: size - 18,
            height: size - 18,
            padding: isThinking ? '5px' : isRunning ? '4px' : '3px',
            background:
              'conic-gradient(from 40deg, #ff2e93, #a855f7, #3b82f6, #38bdf8, #fb7185, #ff2e93)',
            boxShadow: isRunning
              ? '0 0 26px rgba(168, 85, 247, 0.55)'
              : '0 0 14px rgba(59, 130, 246, 0.28)',
            ...SIRI_RING_MASK,
          }}
        />
      )}

      {/* Clickable iPhone Siri Liquid Glass Orb or Custom Gallery/Emblem Core */}
      <button
        type="button"
        onClick={onToggle}
        aria-label={isRunning ? 'Stop ROSHNI Assistant' : 'Activate ROSHNI Assistant'}
        className={`relative rounded-full overflow-hidden flex items-center justify-center transition-transform duration-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-500 cursor-pointer ${
          isRunning ? 'animate-orb-breathe' : ''
        }`}
        style={{
          width: size - 40,
          height: size - 40,
          background: 'radial-gradient(circle at 38% 30%, #24194d 0%, #0d122b 68%, #050711 100%)',
          boxShadow: isThinking
            ? '0 0 0 3px rgba(255, 255, 255, 0.55), 0 0 42px rgba(255, 46, 147, 0.55), 0 0 64px rgba(56, 189, 248, 0.45)'
            : isRunning
            ? '0 0 0 2.5px rgba(255, 255, 255, 0.42), 0 0 32px rgba(168, 85, 247, 0.45), 0 0 48px rgba(56, 189, 248, 0.35)'
            : '0 0 0 2px rgba(255, 255, 255, 0.28), 0 12px 32px rgba(139, 92, 246, 0.28)',
        }}
      >
        {visual.mode === 'image' && visual.imageUrl ? (
          <>
            <img
              src={visual.imageUrl}
              alt={visual.label}
              data-testid="roshni-orb-custom-image"
              className="w-full h-full rounded-full object-cover pointer-events-none select-none"
            />
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-full pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 32% 24%, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 54%)',
                boxShadow: 'inset 0 0 18px rgba(5, 7, 18, 0.35)',
              }}
            />
          </>
        ) : (
          <canvas
            ref={canvasRef}
            className="rounded-full pointer-events-none"
            style={{ width: size - 40, height: size - 40 }}
          />
        )}
      </button>
    </div>
  );
}
