import type { MapDot } from './map-engine';
import type { Project } from './map-paint';

/** A point as it stands on the screen now. */
export interface Shown {
  dot: MapDot;
  x: number;
  y: number;
}

/**
 * Draws the way a storm came, the name of the chosen point and, on the flat map, the points
 * themselves (the globe has them in 3D). Returns what is on the screen, to find what was pressed.
 */
export function drawDots(
  g: CanvasRenderingContext2D,
  project: Project,
  dots: readonly MapDot[],
  chosen: string | null,
  onGlobe = false,
): Shown[] {
  const shown: Shown[] = [];
  const order = chosen ? [...dots].sort((a, b) => +(b.id === chosen) - +(a.id === chosen)) : dots;
  for (const dot of order) {
    const p = project(...dot.at);
    if (dot.path) {
      g.beginPath();
      let last: [number, number] | null = null;
      for (const at of dot.path) {
        const q = project(...at);
        // Behind the globe, or round the other side of the flat map: the line starts again.
        if (q) g[last && Math.abs(q[0] - last[0]) < 300 ? 'lineTo' : 'moveTo'](q[0], q[1]);
        last = q;
      }
      g.strokeStyle = dot.colour;
      g.globalAlpha = dot.id === chosen ? 1 : 0.6;
      g.lineWidth = dot.id === chosen ? 2.6 : 1.5;
      g.setLineDash([5, 4]);
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
    }
    if (!p) continue;
    // Where they crowd on the flat map, the first ones stay; closer up there is room for more.
    if (!onGlobe && shown.some((s) => Math.hypot(s.x - p[0], s.y - p[1]) < 9)) continue;
    shown.push({ dot, x: p[0], y: p[1] });
    if (!onGlobe) {
      g.beginPath();
      g.arc(p[0], p[1], dot.size / 2, 0, Math.PI * 2);
      g.fillStyle = dot.colour;
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = 'rgba(4,12,40,0.85)';
      g.stroke();
    }
  }
  const on = chosen ? shown.find((s) => s.dot.id === chosen) : undefined;
  if (on) {
    const r = on.dot.size / 2 + 6;
    g.beginPath();
    g.arc(on.x, on.y, r, 0, Math.PI * 2);
    g.lineWidth = 2.5;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.font = '700 13px -apple-system, "Segoe UI", Roboto, sans-serif';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(4,12,40,0.85)';
    g.strokeText(on.dot.name, on.x, on.y - r - 11, 260);
    g.fillStyle = '#ffffff';
    g.fillText(on.dot.name, on.x, on.y - r - 11, 260);
  }
  return shown;
}

/** The point under a finger. */
export function nearDot(shown: readonly Shown[], x: number, y: number): MapDot | null {
  let best: MapDot | null = null;
  let least = Infinity;
  for (const s of shown) {
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < Math.max(14, s.dot.size / 2 + 5) && d < least) [best, least] = [s.dot, d];
  }
  return best;
}
