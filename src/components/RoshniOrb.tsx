import { useEffect, useRef } from 'react';
import type { AssistantRunState } from '../types/roshni';

interface RoshniOrbProps {
  runState: AssistantRunState;
  onToggle: () => void;
  size?: number;
}

/**
 * Interactive Neural Constellation Orb inspired by the reference screenshot:
 * - Dark obsidian sphere with animated golden-amber neural constellation filaments
 * - Radial acoustic tick halo that shifts from coral-rose (standby) to luminous sky-blue / violet (active/thinking)
 * - Clicking toggles ROSHNI active/off (never auto-turns off until user stops it)
 */
export function RoshniOrb({ runState, onToggle, size = 216 }: RoshniOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<AssistantRunState>(runState);
  stateRef.current = runState;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const dim = size - 40;
    canvas.width = dim * dpr;
    canvas.height = dim * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const nodes = Array.from({ length: 28 }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 28);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      return {
        x: Math.sin(phi) * Math.cos(theta),
        y: Math.sin(phi) * Math.sin(theta),
        z: Math.cos(phi),
      };
    });

    let angle = 0;
    let rafId = 0;
    const reducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const draw = () => {
      const st = stateRef.current;
      const speed = st === 'thinking' ? 0.028 : st === 'listening' || st === 'active' || st === 'speaking' ? 0.015 : 0.006;
      angle += speed;

      const cx = dim / 2;
      const cy = dim / 2;
      const r = dim * 0.36;

      ctx.clearRect(0, 0, dim, dim);

      // Subtle inner sphere glow
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, dim * 0.48);
      if (st === 'thinking') {
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
        grad.addColorStop(0.65, 'rgba(30, 58, 138, 0.16)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else if (st !== 'idle') {
        grad.addColorStop(0, 'rgba(245, 158, 11, 0.32)');
        grad.addColorStop(0.65, 'rgba(59, 130, 246, 0.16)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        grad.addColorStop(0, 'rgba(245, 158, 11, 0.22)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, dim, dim);

      // Project 3D neural constellation nodes
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const cosB = Math.cos(angle * 0.6);
      const sinB = Math.sin(angle * 0.6);

      const projected = nodes.map((n) => {
        const x1 = n.x * cosA - n.z * sinA;
        const z1 = n.x * sinA + n.z * cosA;
        const y2 = n.y * cosB - z1 * sinB;
        const z2 = n.y * sinB + z1 * cosB;
        return {
          px: cx + x1 * r,
          py: cy + y2 * r,
          z: z2,
        };
      });

      // Draw orbital rings
      ctx.strokeStyle = st === 'thinking' ? 'rgba(96, 165, 250, 0.45)' : 'rgba(251, 146, 60, 0.35)';
      ctx.lineWidth = 0.9;
      for (let ring = 0; ring < 3; ring++) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, r * 1.15, r * 0.38, angle * 0.4 + ring * 1.05, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Synaptic links
      for (let i = 0; i < projected.length; i++) {
        for (let j = i + 1; j < projected.length; j++) {
          const dx = projected[i].px - projected[j].px;
          const dy = projected[i].py - projected[j].py;
          const dist = Math.hypot(dx, dy);
          if (dist < r * 0.95) {
            const alpha = (1 - dist / (r * 0.95)) * 0.55;
            ctx.strokeStyle =
              st === 'thinking'
                ? `rgba(125, 211, 252, ${alpha})`
                : `rgba(251, 191, 36, ${alpha})`;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(projected[i].px, projected[i].py);
            ctx.lineTo(projected[j].px, projected[j].py);
            ctx.stroke();
          }
        }
      }

      // Nodes
      projected.forEach((p) => {
        const depthAlpha = 0.4 + (p.z + 1) * 0.3;
        ctx.fillStyle =
          st === 'thinking'
            ? `rgba(186, 230, 253, ${depthAlpha})`
            : `rgba(253, 224, 71, ${depthAlpha})`;
        ctx.beginPath();
        ctx.arc(p.px, p.py, p.z > 0 ? 2.1 : 1.3, 0, Math.PI * 2);
        ctx.fill();
      });

      if (!reducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [size]);

  const isRunning = runState !== 'idle';
  const ringColor =
    runState === 'thinking'
      ? 'rgba(59, 130, 246, 0.72)'
      : isRunning
      ? 'rgba(56, 189, 248, 0.65)'
      : 'rgba(244, 114, 128, 0.55)';

  return (
    <div className="relative flex items-center justify-center select-none" style={{ width: size + 28, height: size + 12 }}>
      {/* Faint technical circuit backdrop matching screenshot */}
      <svg
        viewBox="0 0 320 260"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-45"
        aria-hidden="true"
      >
        <path d="M18 140 L78 140 L102 118" fill="none" stroke="#9db4d8" strokeWidth="1" />
        <path d="M220 124 L252 124 L288 94" fill="none" stroke="#9db4d8" strokeWidth="1" />
        <path d="M160 20 L160 44" fill="none" stroke="#9db4d8" strokeWidth="1" strokeDasharray="3 3" />
        <circle cx="160" cy="130" r="118" fill="none" stroke="#b6c8e4" strokeWidth="0.7" strokeDasharray="4 6" />
        <text x="26" y="134" fontSize="7" fill="#7c93b8" fontFamily="monospace">CORE</text>
        <text x="256" y="118" fontSize="7" fill="#7c93b8" fontFamily="monospace">NEURAL</text>
        <text x="218" y="218" fontSize="7" fill="#7c93b8" fontFamily="monospace">SYS 01</text>
      </svg>

      {/* Outer radial ticks halo */}
      <svg
        viewBox="0 0 240 240"
        className={`absolute pointer-events-none ${isRunning ? 'animate-orb-spin' : ''}`}
        style={{ width: size + 16, height: size + 16 }}
        aria-hidden="true"
      >
        {Array.from({ length: 64 }).map((_, idx) => {
          const deg = (idx * 360) / 64;
          const len = idx % 4 === 0 ? 12 : 7;
          return (
            <line
              key={idx}
              x1="120"
              y1="14"
              x2="120"
              y2={14 + len}
              stroke={ringColor}
              strokeWidth={idx % 4 === 0 ? 1.6 : 1}
              transform={`rotate(${deg} 120 120)`}
            />
          );
        })}
      </svg>

      {/* Clickable Obsidian Orb Core */}
      <button
        type="button"
        onClick={onToggle}
        aria-label={isRunning ? 'Stop ROSHNI Assistant' : 'Activate ROSHNI Assistant'}
        className={`relative rounded-full flex items-center justify-center transition-transform duration-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-500 cursor-pointer ${
          isRunning ? 'animate-orb-breathe' : ''
        }`}
        style={{
          width: size - 40,
          height: size - 40,
          background: 'radial-gradient(circle at 38% 32%, #191d28 0%, #07090f 75%, #030407 100%)',
          boxShadow:
            runState === 'thinking'
              ? '0 0 0 4px rgba(56, 189, 248, 0.7), 0 0 38px rgba(59, 130, 246, 0.55)'
              : isRunning
              ? '0 0 0 4px rgba(56, 189, 248, 0.58), 0 0 28px rgba(59, 130, 246, 0.4)'
              : '0 0 0 4px rgba(244, 114, 128, 0.55), 0 12px 30px rgba(244, 114, 128, 0.22)',
        }}
      >
        <canvas
          ref={canvasRef}
          className="rounded-full pointer-events-none"
          style={{ width: size - 40, height: size - 40 }}
        />
      </button>
    </div>
  );
}
