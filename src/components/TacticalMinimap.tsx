import { RefObject, useEffect, useRef } from 'react';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../game/config';
import { GameEngine } from '../game/engine';

interface TacticalMinimapProps {
  engineRef: RefObject<GameEngine | null>;
}

const SIZE = 168;
const CLUSTER_CELL = 11;

export function TacticalMinimap({ engineRef }: TacticalMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const draw = () => {
      const engine = engineRef.current;
      if (!engine) return;
      const snap = engine.getMinimapSnapshot();

      ctx.clearRect(0, 0, SIZE, SIZE);

      // Matte tactical dark slate background
      ctx.fillStyle = 'rgba(8, 12, 10, 0.94)';
      ctx.fillRect(0, 0, SIZE, SIZE);

      // Subtle tactical grid
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        const p = (SIZE / 4) * i;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, SIZE);
        ctx.moveTo(0, p);
        ctx.lineTo(SIZE, p);
        ctx.stroke();
      }

      // Central sanctum marker
      ctx.strokeStyle = 'rgba(229, 185, 92, 0.28)';
      ctx.beginPath();
      ctx.arc(SIZE * 0.5, SIZE * 0.5, 11, 0, Math.PI * 2);
      ctx.stroke();

      const sx = SIZE / WORLD_WIDTH;
      const sy = SIZE / WORLD_HEIGHT;

      // Nearby runic buff obelisks
      for (const sh of snap.shrines) {
        const shx = sh.x * sx;
        const shy = sh.y * sy;
        ctx.strokeStyle = sh.ready ? '#34d399' : '#475569';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(shx, shy, 4.4, 0, Math.PI * 2);
        ctx.stroke();
        if (sh.ready) {
          ctx.fillStyle = 'rgba(52, 211, 153, 0.28)';
          ctx.fill();
        }
      }

      // Instant heal drops
      ctx.fillStyle = '#6ee7b7';
      for (const h of snap.healDrops) {
        const hx = h.x * sx;
        const hy = h.y * sy;
        ctx.fillRect(hx - 2.6, hy - 0.85, 5.2, 1.7);
        ctx.fillRect(hx - 0.85, hy - 2.6, 1.7, 5.2);
      }

      // Reward chests
      for (const c of snap.chests) {
        const cx = c.x * sx;
        const cy = c.y * sy;
        ctx.fillStyle =
          c.rarity === 'mythic' ? '#c084fc' : c.rarity === 'rare' ? '#38bdf8' : '#f5d073';
        ctx.fillRect(cx - 2.8, cy - 2.8, 5.6, 5.6);
        ctx.strokeStyle = '#090b0f';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(cx - 2.8, cy - 2.8, 5.6, 5.6);
      }

      // Active dynamic map objective
      if (snap.objective) {
        const ox = snap.objective.x * sx;
        const oy = snap.objective.y * sy;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(ox, oy, 6.4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#7dd3fc';
        ctx.beginPath();
        ctx.moveTo(ox, oy - 3.6);
        ctx.lineTo(ox + 3.6, oy);
        ctx.lineTo(ox, oy + 3.6);
        ctx.lineTo(ox - 3.6, oy);
        ctx.closePath();
        ctx.fill();
      }

      // Common monsters grouped into readable spatial clusters
      const clusters = new Map<string, { sumX: number; sumY: number; count: number }>();
      for (const e of snap.enemies) {
        const ex = e.x * sx;
        const ey = e.y * sy;
        if (e.isPillar) {
          ctx.fillStyle = '#c084fc';
          ctx.strokeStyle = '#090b0f';
          ctx.lineWidth = 0.7;
          ctx.fillRect(ex - 2.2, ey - 2.2, 4.4, 4.4);
          ctx.strokeRect(ex - 2.2, ey - 2.2, 4.4, 4.4);
          continue;
        }
        const gx = Math.floor(ex / CLUSTER_CELL);
        const gy = Math.floor(ey / CLUSTER_CELL);
        const key = `${gx},${gy}`;
        const existing = clusters.get(key);
        if (existing) {
          existing.sumX += ex;
          existing.sumY += ey;
          existing.count += 1;
        } else {
          clusters.set(key, { sumX: ex, sumY: ey, count: 1 });
        }
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 7.5px ui-monospace, SFMono-Regular, monospace';
      for (const cl of clusters.values()) {
        const cx = cl.sumX / cl.count;
        const cy = cl.sumY / cl.count;
        if (cl.count === 1) {
          ctx.fillStyle = 'rgba(248, 113, 113, 0.85)';
          ctx.beginPath();
          ctx.arc(cx, cy, 1.9, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const outerR = Math.min(10.5, 3.4 + Math.sqrt(cl.count) * 1.55);
          ctx.fillStyle = 'rgba(220, 38, 38, 0.28)';
          ctx.beginPath();
          ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
          ctx.lineWidth = 0.8;
          ctx.stroke();

          ctx.fillStyle = 'rgba(239, 68, 68, 0.9)';
          ctx.beginPath();
          ctx.arc(cx, cy, Math.min(5.2, 2.2 + Math.sqrt(cl.count) * 0.55), 0, Math.PI * 2);
          ctx.fill();

          if (cl.count >= 4) {
            ctx.fillStyle = '#fef2f2';
            ctx.fillText(cl.count > 99 ? '99+' : String(cl.count), cx, cy + 0.3);
          }
        }
      }

      // Highlighted mini-boss golden diamonds with subtle halo ring
      for (const mb of snap.miniBosses) {
        const mx = mb.x * sx;
        const my = mb.y * sy;
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(mx, my, 5.8, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = '#090d0b';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(mx, my - 4.1);
        ctx.lineTo(mx + 4.1, my);
        ctx.lineTo(mx, my + 4.1);
        ctx.lineTo(mx - 4.1, my);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Highlighted final boss crimson diamond + alert ring
      if (snap.boss.active) {
        const bx = snap.boss.x * sx;
        const by = snap.boss.y * sy;
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.65)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(bx, by, 8.2, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#fef2f2';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(bx, by - 5.6);
        ctx.lineTo(bx + 5.6, by);
        ctx.lineTo(bx, by + 5.6);
        ctx.lineTo(bx - 5.6, by);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // ALL online co-op allies highlighted with bold cyan chevrons & clamped names
      ctx.font = 'bold 8px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      for (const a of snap.allies) {
        const rawX = a.x * sx;
        const rawY = a.y * sy;
        const ax = Math.max(7, Math.min(SIZE - 7, rawX));
        const ay = Math.max(7, Math.min(SIZE - 7, rawY));
        const shortName = (a.name || 'Aliado').slice(0, 8);
        if (a.downed) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(ax, ay, 6, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#f87171';
          ctx.fillRect(ax - 3, ay - 0.9, 6, 1.8);
          ctx.fillRect(ax - 0.9, ay - 3, 1.8, 6);
        } else {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(ax, ay, 6.2, 0, Math.PI * 2);
          ctx.stroke();

          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(a.aimAngle || 0);
          ctx.fillStyle = '#38bdf8';
          ctx.strokeStyle = '#090b0f';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(5.2, 0);
          ctx.lineTo(-3.5, -3.1);
          ctx.lineTo(-2, 0);
          ctx.lineTo(-3.5, 3.1);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        const labelW = shortName.length * 5.1 + 5;
        const lx = Math.max(labelW * 0.5 + 2, Math.min(SIZE - labelW * 0.5 - 2, ax));
        const ly = Math.max(12, ay - 7);
        ctx.fillStyle = 'rgba(9, 11, 15, 0.9)';
        ctx.fillRect(lx - labelW * 0.5, ly - 9, labelW, 9.5);
        ctx.fillStyle = a.downed ? '#fca5a5' : '#bae6fd';
        ctx.fillText(shortName, lx, ly);
      }

      // Local player directional chevron
      const px = snap.playerX * sx;
      const py = snap.playerY * sy;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(snap.aimAngle);
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#090b0f';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(5.5, 0);
      ctx.lineTo(-3.7, -3.4);
      ctx.lineTo(-2.1, 0);
      ctx.lineTo(-3.7, 3.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    draw();
    const timer = window.setInterval(draw, 65);
    return () => window.clearInterval(timer);
  }, [engineRef]);

  return (
    <div className="relative border border-white/15 bg-[#090b0f] overflow-hidden">
      <canvas
        ref={canvasRef}
        style={{ width: SIZE, height: SIZE }}
        className="block"
        aria-label="Minimapa tático de Abismo"
      />
      <div className="pointer-events-none flex items-center justify-between border-t border-white/10 bg-[#07090d] px-1.5 py-0.5 font-mono-num text-[8px] tracking-[0.09em] uppercase">
        <span className="text-red-400">Horda</span>
        <span className="text-amber-300">Chefe</span>
        <span className="text-sky-300">Aliado</span>
      </div>
    </div>
  );
}
