import type { StudioParticles } from '@sampledge/contracts';
import { rand } from './timeline.js';

const CONFETTI = ['#F43F5E', '#F59E0B', '#22C55E', '#0EA5E9', '#A855F7', '#FDE047'];

/**
 * Particles are a pure function of time (no state), so the editor, the viewer and every export
 * frame agree. `box` is the area they live in (layer bounds, or the whole canvas).
 */
export function drawParticles(
  ctx: CanvasRenderingContext2D,
  kind: StudioParticles,
  box: { x: number; y: number; w: number; h: number },
  t: number,
  unit: number,
) {
  if (kind === 'none') return;
  const n = kind === 'smoke' ? 10 : kind === 'confetti' ? 36 : 26;
  const s = t / 1000;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const r1 = rand(i * 3.1 + 1);
    const r2 = rand(i * 5.7 + 2);
    const r3 = rand(i * 9.3 + 3);
    const life = 2.5 + r3 * 3;
    const ph = ((s + r1 * life) % life) / life; // 0..1 through this particle's life
    const fade = Math.sin(ph * Math.PI);
    let x = box.x + r2 * box.w;
    let y = box.y + r1 * box.h;
    const size = unit * (0.5 + r3);
    switch (kind) {
      case 'sparkle': {
        const tw = Math.max(0, Math.sin(ph * Math.PI * 2 + r1 * 6));
        ctx.globalAlpha = tw * 0.95;
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = '#FFF7C2';
        ctx.shadowBlur = size * 3;
        star4(ctx, x, y, size * 2.2 * (0.5 + tw));
        break;
      }
      case 'stars': {
        y = box.y + box.h * (1 - ph);
        ctx.globalAlpha = fade;
        ctx.fillStyle = r1 > 0.5 ? '#FFFFFF' : '#FDE68A';
        star4(ctx, x, y, size * 1.6);
        break;
      }
      case 'confetti': {
        y = box.y - box.h * 0.1 + box.h * 1.2 * ph;
        x += Math.sin(ph * 8 + r1 * 6) * unit * 3;
        ctx.globalAlpha = 1 - ph * 0.3;
        ctx.fillStyle = CONFETTI[i % CONFETTI.length]!;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ph * 10 + r2 * 6);
        ctx.fillRect(-size * 1.2, -size * 0.5, size * 2.4, size);
        ctx.restore();
        break;
      }
      case 'embers': {
        y = box.y + box.h * (1.1 - ph * 1.3);
        x += Math.sin(ph * 6 + r1 * 5) * unit * 2;
        ctx.globalAlpha = fade;
        ctx.fillStyle = r1 > 0.5 ? '#FFB020' : '#FF5A1F';
        ctx.shadowColor = '#FF7A00';
        ctx.shadowBlur = size * 4;
        dot(ctx, x, y, size * 0.8);
        break;
      }
      case 'snow': {
        y = box.y - box.h * 0.1 + box.h * 1.2 * ph;
        x += Math.sin(ph * 5 + r1 * 4) * unit * 3;
        ctx.globalAlpha = 0.85 * fade + 0.15;
        ctx.fillStyle = '#FFFFFF';
        dot(ctx, x, y, size);
        break;
      }
      case 'bubbles': {
        y = box.y + box.h * (1.1 - ph * 1.25);
        x += Math.sin(ph * 4 + r2 * 6) * unit * 2;
        ctx.globalAlpha = fade * 0.8;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(1, unit * 0.4);
        ctx.beginPath();
        ctx.arc(x, y, size * 2, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'smoke': {
        y = box.y + box.h * (1 - ph * 0.9);
        x += Math.sin(ph * 3 + r1 * 4) * unit * 6;
        const rad = unit * (8 + ph * 18) * (0.6 + r3);
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, `rgba(220,220,220,${0.22 * fade})`);
        g.addColorStop(1, 'rgba(220,220,220,0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        break;
      }
      case 'hearts': {
        y = box.y + box.h * (1.1 - ph * 1.2);
        ctx.globalAlpha = fade;
        ctx.fillStyle = r1 > 0.5 ? '#FF4D6D' : '#FF8FAB';
        heart(ctx, x, y, size * 2.2);
        break;
      }
    }
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
  ctx.fill();
}

function star4(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const rr = k % 2 === 0 ? r : r * 0.28;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

export function heart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.35);
  ctx.bezierCurveTo(x - s, y - s * 0.3, x - s * 0.45, y - s, x, y - s * 0.45);
  ctx.bezierCurveTo(x + s * 0.45, y - s, x + s, y - s * 0.3, x, y + s * 0.35);
  ctx.fill();
}
