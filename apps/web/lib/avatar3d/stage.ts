import * as THREE from 'three';
import { ASSET_BASE } from './figure';
import { assetUrl } from './pack';

/**
 * The places an avatar can stand in, out of focus like the background of a portrait photo: real
 * photos (scripts/avatar3d/pictures) or painted here. The same picture is the backdrop in the
 * studio and behind profile pictures.
 */
const W = 1200;
const H = 900;
/** The painting covers this much of the world, in metres; its ground line is at the feet. */
const WIDE = 9.6;
const TALL = 7.2;
const BELOW = 0.6;
const DEEP = -4;
/** Where the floor meets the painting, and the horizon a little above it. */
const GROUND = H * (1 - BELOW / TALL);
const HORIZON = H * 0.81;

type G = CanvasRenderingContext2D;
type Rnd = () => number;
interface Place {
  sky: string[];
  /** The ground by the horizon and at the feet. */
  floor: [string, string];
  paint?: (g: G, r: Rnd) => void;
}

const dice = (seed: number): Rnd => {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
};
function fade(g: G, y0: number, y1: number, colours: string[]) {
  const f = g.createLinearGradient(0, y0, 0, y1);
  colours.forEach((c, i) => f.addColorStop(i / Math.max(1, colours.length - 1), c));
  return f;
}
function glow(g: G, x: number, y: number, r: number, colour: string, a = 1) {
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  f.addColorStop(0, colour);
  f.addColorStop(1, `${colour}00`);
  g.globalAlpha = a;
  g.fillStyle = f;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.globalAlpha = 1;
}
/** Draws small and enlarges: the soft blur of something far behind. */
function soft(g: G, blur: number, draw: (g: G) => void) {
  const c = document.createElement('canvas');
  c.width = Math.round(W / blur);
  c.height = Math.round(H / blur);
  const s = c.getContext('2d')!;
  s.scale(1 / blur, 1 / blur);
  draw(s);
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, 0, 0, W, H);
}
/** Lights out of focus. */
function bokeh(g: G, r: Rnd, n: number, colours: string[], y0: number, y1: number, size = 26) {
  for (let i = 0; i < n; i++) {
    const [x, y, s] = [r() * W, y0 + r() * (y1 - y0), size * (0.4 + r() * 0.9)];
    g.globalAlpha = 0.16 + r() * 0.34;
    g.fillStyle = colours[Math.floor(r() * colours.length)]!;
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}
function ridge(g: G, r: Rnd, base: number, high: number, colour: string, step = 90) {
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(-50, H);
  for (let x = -50; x <= W + 50; x += step) g.lineTo(x + r() * step * 0.5, base - high * (0.25 + r() * 0.75));
  g.lineTo(W + 50, H);
  g.fill();
} // prettier-ignore
function towers(g: G, r: Rnd, high: number, colour: string, lit: string[]) {
  for (let x = -20; x < W;) {
    const w = 50 + r() * 80;
    const h = high * (0.35 + r() * 0.65);
    g.fillStyle = colour;
    g.fillRect(x, HORIZON - h, w - 6, H);
    for (let y = HORIZON - h + 14; y < HORIZON; y += 22)
      for (let i = x + 9; i < x + w - 18; i += 17)
        if (r() < 0.42) {
          g.fillStyle = lit[Math.floor(r() * lit.length)]!;
          g.fillRect(i, y, 9, 12);
        }
    x += w;
  }
}
const warm = ['#ffe2a0', '#ffc868', '#ffb347', '#fff1cf'];

const PLACES: Record<string, Place> = {
  night: {
    sky: ['#070b22', '#101a45', '#25336e', '#4a5596'],
    floor: ['#2b3766', '#0e1430'],
    paint: (g, r) => {
      for (let i = 0; i < 240; i++) {
        g.globalAlpha = 0.3 + r() * 0.7;
        g.fillStyle = r() < 0.2 ? '#ffe9c0' : '#ffffff';
        g.beginPath();
        g.arc(r() * W, r() * HORIZON * 0.92, 0.8 + r() * r() * 3, 0, 7);
        g.fill();
      }
      g.globalAlpha = 1;
      glow(g, 960, 200, 200, '#cfdcff', 0.5);
      g.fillStyle = '#f4f1e2';
      g.beginPath();
      g.arc(960, 200, 50, 0, 7);
      g.fill();
      soft(g, 14, (s) => ridge(s, r, HORIZON + 20, 120, '#131b3e'));
    },
  },
  city: {
    sky: ['#0d1030', '#2b2358', '#6c3b78', '#d57a6e'],
    floor: ['#4a3355', '#17142c'],
    paint: (g, r) => {
      soft(g, 11, (s) => {
        towers(s, r, 430, '#2c2550', ['#ffcf7a', '#f5a35c', '#8fb6ff']);
        towers(s, r, 250, '#191634', ['#ffd98f', '#ffb765', '#a6c4ff']);
      });
      bokeh(g, r, 90, ['#ffcf7a', '#ff8f6b', '#7fb0ff', '#ffe9b8'], HORIZON - 260, GROUND, 22);
    },
  },
  spotlight: {
    sky: ['#0a0714', '#1b1030', '#3a1a52'],
    floor: ['#4d2768', '#140a22'],
    paint: (g, r) => {
      for (const [x, to, c] of [[150, 480, '#ff6fb0'], [430, 560, '#ffd27a'], [770, 640, '#8fc3ff'], [1050, 720, '#b48bff']] as const) {
        const f = g.createLinearGradient(x, 0, to, GROUND);
        f.addColorStop(0, `${c}b0`);
        f.addColorStop(1, `${c}08`);
        g.fillStyle = f;
        g.beginPath();
        g.moveTo(x - 14, 0);
        g.lineTo(x + 14, 0);
        g.lineTo(to + 190, GROUND + 40);
        g.lineTo(to - 190, GROUND + 40);
        g.fill();
        glow(g, x, 6, 90, '#ffffff', 0.9);
      }
      bokeh(g, r, 50, ['#ffd27a', '#ff8fc4', '#9fd0ff'], HORIZON - 90, GROUND, 13);
    }, // prettier-ignore
  },
  confetti: {
    sky: ['#ff7aa8', '#ff9f7a', '#ffd08a'],
    floor: ['#f7b07c', '#d9745f'],
    paint: (g, r) => {
      bokeh(g, r, 34, ['#ffffff', '#fff1c4'], 0, GROUND, 38);
      const cs = ['#5b4fd9', '#1f8a70', '#ffffff', '#f2b829', '#2e6be6', '#e5484d'];
      for (let i = 0; i < 210; i++) {
        g.save();
        g.translate(r() * W, r() * GROUND);
        g.rotate(r() * 7);
        g.fillStyle = cs[Math.floor(r() * cs.length)]!;
        g.fillRect(-9, -4, 18 * (0.4 + r() * 0.7), 9);
        g.restore();
      }
      soft(g, 7, (s) => {
        for (const [x, y, c] of [[100, 330, '#5b4fd9'], [190, 230, '#f2b829'], [1080, 300, '#1f8a70'], [1010, 190, '#e5484d'], [40, 200, '#2e6be6'], [1160, 170, '#ffffff']] as const) {
          s.strokeStyle = '#ffffff';
          s.lineWidth = 3;
          s.beginPath();
          s.moveTo(x, y + 60);
          s.lineTo(x + 20, GROUND);
          s.stroke();
          s.fillStyle = c;
          s.beginPath();
          s.ellipse(x, y, 54, 66, 0, 0, 7);
          s.fill();
          glow(s, x - 18, y - 24, 26, '#ffffff', 0.8);
        }
      });
    }, // prettier-ignore
  },
  festival: {
    sky: ['#2a0f2e', '#5b1a3a', '#a3402f', '#e08a3c'],
    floor: ['#a5552f', '#4a1a26'],
    paint: (g, r) => {
      bokeh(g, r, 60, warm, 60, HORIZON, 24);
      g.lineWidth = 3;
      for (let k = 0; k < 3; k++) {
        const y = 60 + k * 90;
        g.strokeStyle = '#ffd98f55';
        g.beginPath();
        for (let x = 0; x <= W; x += 20) g.lineTo(x, y + 46 * Math.sin((x / W) * Math.PI * (2 + k)));
        g.stroke();
        for (let x = 12; x <= W; x += 44) glow(g, x, y + 46 * Math.sin((x / W) * Math.PI * (2 + k)) + 8, 24, '#ffd98f', 0.95); // prettier-ignore
      }
      soft(g, 5, (s) => {
        for (let x = 40; x < W; x += 92) {
          s.fillStyle = '#7a3418';
          s.beginPath();
          s.ellipse(x, HORIZON - 4, 26, 12, 0, 0, 7);
          s.fill();
          glow(s, x, HORIZON - 30, 60, '#ffb84d', 0.95);
          s.fillStyle = '#fff3c9';
          s.beginPath();
          s.ellipse(x, HORIZON - 28, 7, 16, 0, 0, 7);
          s.fill();
        }
      });
    }, // prettier-ignore
  },
  neon: {
    sky: ['#0a0620', '#1b0b45', '#3c1170', '#8a1f92'],
    floor: ['#42127a', '#0c0724'],
    paint: (g, r) => {
      soft(g, 10, (s) => towers(s, r, 330, '#140a33', ['#ff4fd8', '#35e0ff', '#8d6bff']));
      soft(g, 9, (s) => {
        s.lineWidth = 9;
        for (const [x, y, w, h, c] of [[90, 200, 210, 300, '#ff4fd8'], [900, 160, 220, 340, '#35e0ff']] as const) {
          glow(s, x + w / 2, y + h / 2, 300, c, 0.4);
          s.strokeStyle = c;
          s.strokeRect(x, y, w, h);
          s.strokeStyle = '#ffffff';
          s.lineWidth = 3;
          s.strokeRect(x, y, w, h);
          s.lineWidth = 9;
        }
      });
      glow(g, 600, HORIZON, 420, '#ff4fd8', 0.35);
    }, // prettier-ignore
  },
  space: {
    sky: ['#05030f', '#0d0a2a', '#241348', '#3c1d5e'],
    floor: ['#5b4a78', '#231a38'],
    paint: (g, r) => {
      for (const [x, y, s, c] of [[300, 260, 330, '#6b3fd6'], [820, 420, 380, '#d0478f'], [1050, 130, 260, '#2f7fe0']] as const) glow(g, x, y, s, c, 0.45); // prettier-ignore
      for (let i = 0; i < 320; i++) {
        g.globalAlpha = 0.25 + r() * 0.75;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(r() * W, r() * GROUND, 0.6 + r() * r() * 2.8, 0, 7);
        g.fill();
      }
      g.globalAlpha = 1;
      const p = g.createRadialGradient(890, 190, 10, 930, 240, 130);
      ['#ffe0b0', '#e79a62', '#8a3f4f', '#2a1230'].forEach((c, i) => p.addColorStop(i / 3, c));
      g.fillStyle = p;
      g.beginPath();
      g.arc(930, 240, 105, 0, 7);
      g.fill();
      g.strokeStyle = '#f3d3a8aa';
      g.lineWidth = 9;
      g.beginPath();
      g.ellipse(930, 240, 185, 36, -0.3, 0.32, Math.PI - 0.32);
      g.stroke();
    },
  },
};

/** The plain studio, in the avatar's own two background colours. */
const studio = (a: string, b: string): Place => ({
  sky: [b, a, a],
  floor: [a, b],
  paint: (g) => glow(g, W / 2, HORIZON - 260, 520, '#ffffff', 0.38),
});
const place = (id: string, bg: readonly [string, string]) => PLACES[id] ?? studio(...bg);

/** Photos: whether the floor keeps the photo's own ground colour or stands on something else. */
const PHOTOS: Record<string, [string, string] | null> = {
  sunset: null, sky: null, beach: ['#e3d6bb', '#c4b18c'], mountains: null, garden: null, park: null,
  forest: null, town: null, street: null, home: null, office: null, arcade: null, hall: null, loft: null,
}; // prettier-ignore

interface Painted {
  picture: HTMLCanvasElement;
  floor: [string, string];
}
const painted = new Map<string, Promise<Painted>>();
/** The picture of a place. Kept, because portraits ask for it again and again. */
function paintPlace(id: string, bg: readonly [string, string]): Promise<Painted> {
  const known = id in PHOTOS || id in PLACES;
  const key = known ? id : bg.join();
  let p = painted.get(key);
  if (p) return p;
  p = paint(id, bg);
  p.catch(() => painted.delete(key));
  if (painted.size > 6) painted.delete(painted.keys().next().value!);
  painted.set(key, p);
  return p;
}
async function paint(id: string, bg: readonly [string, string]): Promise<Painted> {
  const picture = document.createElement('canvas');
  picture.width = W;
  picture.height = H;
  const g = picture.getContext('2d', { willReadFrequently: true })!;
  let floor: [string, string];
  if (id in PHOTOS) {
    const img = new Image();
    img.src = assetUrl(`${ASSET_BASE}/places/${id}.webp`);
    await img.decode();
    g.drawImage(img, 0, 0, W, H);
    const tone = (y: number) => {
      const d = g.getImageData(0, y, W, 8).data;
      const sum = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k]! += d[i + k]!;
      return `#${sum.map((v) => Math.round(v / (d.length / 4)).toString(16).padStart(2, '0')).join('')}`; // prettier-ignore
    };
    floor = PHOTOS[id] ?? [tone(GROUND - 8), tone(H - 10)];
  } else {
    const p = place(id, bg);
    floor = p.floor;
    g.fillStyle = fade(g, 0, HORIZON, p.sky);
    g.fillRect(0, 0, W, H);
    p.paint?.(g, dice(id.length * 7919 + id.charCodeAt(0)));
  }
  // The ground takes over softly below the horizon.
  const f = g.createLinearGradient(0, HORIZON + (id in PHOTOS ? 30 : 0), 0, GROUND);
  f.addColorStop(0, `${floor[0]}00`);
  f.addColorStop(0.9, floor[0]);
  g.fillStyle = f;
  g.fillRect(0, HORIZON, W, H);
  return { picture, floor };
}
/** Somebody's own picture as a place: it fills the wall, and the floor takes its lowest colours. */
function ownPlace(img: HTMLImageElement): Painted {
  const picture = document.createElement('canvas');
  [picture.width, picture.height] = [W, H];
  const g = picture.getContext('2d', { willReadFrequently: true })!;
  const k = Math.max(W / img.naturalWidth, GROUND / img.naturalHeight);
  const [w, h] = [img.naturalWidth * k, img.naturalHeight * k];
  g.drawImage(img, (W - w) / 2, (GROUND - h) / 2, w, h);
  const d = g.getImageData(0, Math.floor(GROUND) - 10, W, 8).data;
  const sum = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) sum[c]! += d[i + c]!;
  const floor = `#${sum.map((v) => Math.round(v / (d.length / 4)).toString(16).padStart(2, '0')).join('')}`; // prettier-ignore
  const f = g.createLinearGradient(0, GROUND - 60, 0, GROUND);
  f.addColorStop(0, `${floor}00`);
  f.addColorStop(1, floor);
  g.fillStyle = f;
  g.fillRect(0, GROUND - 60, W, H);
  return { picture, floor: [floor, floor] };
}
function blurred(from: HTMLCanvasElement) {
  const c = document.createElement('canvas');
  [c.width, c.height] = [W, H];
  // Down in halves and up again: soft in every browser, also those without canvas filters.
  const small = document.createElement('canvas');
  [small.width, small.height] = [W / 4, H / 4];
  small.getContext('2d')!.drawImage(from, 0, 0, W / 4, H / 4);
  const tiny = document.createElement('canvas');
  [tiny.width, tiny.height] = [W / 20, H / 20];
  tiny.getContext('2d')!.drawImage(small, 0, 0, W / 20, H / 20);
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(tiny, 0, 0, W, H);
  return c;
}
/** The part of the picture behind a head-and-shoulders portrait. */
export async function drawPlace(g: G, id: string, size: number) {
  const { picture } = await paintPlace(id, ['#ffffff', '#ffffff']);
  g.drawImage(picture, 280, 170, 600, 600, 0, 0, size, size);
}

/** The place around the live avatar: the painting far behind, and a floor that takes shadows. */
export async function buildPlace(
  id: string,
  bg: readonly [string, string],
  o: { own?: HTMLImageElement | null; blur?: boolean } = {},
) {
  const made = o.own ? ownPlace(o.own) : await paintPlace(id, bg);
  const picture = o.blur ? blurred(made.picture) : made.picture;
  const [far, near] = made.floor;
  const group = new THREE.Group();
  const back = new THREE.CanvasTexture(picture);
  back.colorSpace = THREE.SRGBColorSpace;
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(WIDE, TALL),
    new THREE.MeshBasicMaterial({ map: back, toneMapped: false, fog: false }),
  );
  wall.position.set(0, TALL / 2 - BELOW, DEEP);
  // Wide screens see past the painting: it carries on mirrored.
  back.wrapS = THREE.MirroredRepeatWrapping;
  back.repeat.set(3, 1);
  back.offset.set(-1, 0);
  wall.scale.x = 3;

  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = fade(g, 0, 256, [far, far, near, near]);
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const deep = 9;
  const flat = new THREE.PlaneGeometry(WIDE * 3, deep);
  const floor = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  const shade = new THREE.Mesh(flat, new THREE.ShadowMaterial({ opacity: 0.32 }));
  shade.receiveShadow = true;
  // Dark where the feet touch the ground.
  const s = document.createElement('canvas');
  s.width = s.height = 128;
  const sg = s.getContext('2d')!;
  const r = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
  r.addColorStop(0, 'rgba(0,0,0,.5)');
  r.addColorStop(0.45, 'rgba(0,0,0,.2)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  sg.fillStyle = r;
  sg.fillRect(0, 0, 128, 128);
  const touch = new THREE.CanvasTexture(s);
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.85),
    new THREE.MeshBasicMaterial({ map: touch, transparent: true, depthWrite: false }),
  );
  for (const [m, y] of [[floor, 0], [shade, 0.002], [contact, 0.004]] as const) {
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, y, m === contact ? 0.02 : DEEP + deep / 2);
    group.add(m);
  } // prettier-ignore
  group.add(wall);
  return {
    group,
    dispose() {
      group.removeFromParent();
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        const m = o.material as THREE.MeshBasicMaterial;
        m.map?.dispose();
        m.dispose();
      });
    },
  };
}
