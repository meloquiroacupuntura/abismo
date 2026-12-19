import { useEffect, useRef } from 'react';
import { drawCharacterSprite } from '../game/renderer';
import { CharacterClass } from '../game/types';

interface ClassPreviewCanvasProps {
  cls: CharacterClass;
  selected: boolean;
}

export function ClassPreviewCanvas({ cls, selected }: ClassPreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = 112;
    const h = 112;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    let rafId = 0;
    const start = performance.now();

    const render = (now: number) => {
      const t = (now - start) / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Subtle forest clearing pedestal glow
      const bg = ctx.createRadialGradient(w / 2, h / 2 + 8, 6, w / 2, h / 2 + 8, 50);
      bg.addColorStop(
        0,
        cls === 'archer'
          ? selected
            ? 'rgba(52, 211, 153, 0.24)'
            : 'rgba(52, 211, 153, 0.12)'
          : cls === 'assassin'
            ? selected
              ? 'rgba(249, 115, 22, 0.28)'
              : 'rgba(249, 115, 22, 0.14)'
            : selected
              ? 'rgba(239, 68, 68, 0.24)'
              : 'rgba(239, 68, 68, 0.12)'
      );
      bg.addColorStop(1, 'rgba(15, 23, 19, 0)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Stone circle base
      ctx.fillStyle = 'rgba(42, 54, 47, 0.65)';
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2 + 25, 34, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      const aimAngle = Math.sin(t * 1.4) * 0.45 - 0.12;
      const walkPhase = selected ? t * 8.5 : t * 4.2;
      const cycle = (t * (cls === 'gunslinger' ? 3.2 : cls === 'assassin' ? 2.6 : 1.35)) % 1;
      const recoilLeft = cycle < 0.2 ? 1 - cycle / 0.2 : 0;
      const recoilRight =
        (cls === 'gunslinger' || cls === 'assassin') && cycle > 0.5 && cycle < 0.7
          ? 1 - (cycle - 0.5) / 0.2
          : 0;
      const bowDraw = cls === 'archer' ? cycle : 0;
      const bowReleaseVib = cls === 'archer' && cycle < 0.16 ? 1 - cycle / 0.16 : 0;

      const scarfTrail =
        cls === 'gunslinger' || cls === 'assassin'
          ? Array.from({ length: 6 }, (_, i) => ({
              x: -i * 5.2,
              y: -4 + Math.sin(t * 6 + i * 0.7) * 2.5,
            }))
          : undefined;

      ctx.save();
      ctx.translate(w / 2, h / 2 + 6);
      ctx.scale(1.4, 1.4);
      drawCharacterSprite(ctx, {
        cls: cls === 'assassin' ? 'gunslinger' : cls,
        x: 0,
        y: 0,
        aimAngle,
        walkPhase,
        recoilLeft,
        recoilRight,
        bowDraw,
        bowReleaseVib,
        scarfTrail,
        time: t,
      });
      ctx.restore();

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [cls, selected]);

  return (
    <canvas
      ref={canvasRef}
      className="shrink-0 rounded-lg bg-[#0d1511]/80 border border-white/10"
      aria-hidden="true"
    />
  );
}
