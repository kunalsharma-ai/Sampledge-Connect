import * as THREE from 'three';

/**
 * One eye, drawn: UV (0.5, 0.5) is the middle of the pupil and distance from it is the angle from
 * the front of the eyeball (scripts/avatar3d/proxies.py -> eyeball), so any iris colour works.
 */
export function eyeTexture(iris: string) {
  const n = 512;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const m = n / 2;
  const white = g.createRadialGradient(m, m, 0, m, m, m);
  white.addColorStop(0, '#f4f0ec');
  white.addColorStop(0.42, '#efe8e3');
  white.addColorStop(0.75, '#e3cfc6');
  white.addColorStop(1, '#c99a8e');
  g.fillStyle = white;
  g.fillRect(0, 0, n, n);
  // Fine veins, away from the iris. A fixed pattern: every eye of a person looks the same each time.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    let a = rnd() * Math.PI * 2;
    let r = m * (0.72 + rnd() * 0.25);
    g.strokeStyle = `rgba(190,70,60,${0.05 + rnd() * 0.09})`;
    g.lineWidth = 0.6 + rnd();
    g.beginPath();
    g.moveTo(m + Math.cos(a) * r, m + Math.sin(a) * r);
    while (r > m * 0.38) {
      r -= 6 + rnd() * 9;
      a += (rnd() - 0.5) * 0.12;
      g.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r);
    }
    g.stroke();
  }
  const R = m * 0.29;
  const col = new THREE.Color(iris);
  const hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl, THREE.SRGBColorSpace);
  const tone = (l: number, s = 1) =>
    `hsl(${hsl.h * 360} ${Math.min(100, hsl.s * 100 * s)}% ${Math.min(92, Math.max(2, hsl.l * 100 * l))}%)`;
  const limb = g.createRadialGradient(m, m, R * 0.86, m, m, R * 1.1);
  limb.addColorStop(0, 'rgba(20,14,12,0.9)');
  limb.addColorStop(0.55, 'rgba(40,30,28,0.55)');
  limb.addColorStop(1, 'rgba(60,45,40,0)');
  g.fillStyle = limb;
  g.beginPath();
  g.arc(m, m, R * 1.1, 0, 7);
  g.fill();
  const body = g.createRadialGradient(m, m, R * 0.3, m, m, R);
  body.addColorStop(0, tone(1.5, 1.05));
  body.addColorStop(0.45, tone(1.15));
  body.addColorStop(0.85, tone(0.75));
  body.addColorStop(1, tone(0.35));
  g.fillStyle = body;
  g.beginPath();
  g.arc(m, m, R * 0.97, 0, 7);
  g.fill();
  for (let i = 0; i < 260; i++) {
    const a = (i / 260) * Math.PI * 2 + rnd() * 0.03;
    const r0 = R * (0.36 + rnd() * 0.16);
    const r1 = R * (0.62 + rnd() * 0.33);
    g.strokeStyle = rnd() > 0.5 ? tone(1.9, 0.9) : tone(0.45);
    g.globalAlpha = 0.16 + rnd() * 0.3;
    g.lineWidth = 0.6 + rnd() * 1.1;
    g.beginPath();
    g.moveTo(m + Math.cos(a) * r0, m + Math.sin(a) * r0);
    g.lineTo(
      m + Math.cos(a + (rnd() - 0.5) * 0.05) * r1,
      m + Math.sin(a + (rnd() - 0.5) * 0.05) * r1,
    );
    g.stroke();
  }
  g.globalAlpha = 1;
  const pupil = g.createRadialGradient(m, m, R * 0.3, m, m, R * 0.42);
  pupil.addColorStop(0, '#050404');
  pupil.addColorStop(1, 'rgba(5,4,4,0)');
  g.fillStyle = pupil;
  g.beginPath();
  g.arc(m, m, R * 0.42, 0, 7);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData.own = true;
  return t;
}
