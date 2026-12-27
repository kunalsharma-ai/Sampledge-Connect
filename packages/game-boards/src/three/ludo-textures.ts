/**
 * Ludo Royal's pictures (docs/games-3d.md): board, wood, cloth and die faces drawn on canvases
 * when the board opens, so there are no image files. From the Ludo Royal 3D design supplied for
 * SampConnect, laid out from our own Ludo squares so the picture always matches the rules.
 */
import { LUDO_BASE, LUDO_HOME_COL, LUDO_SAFE, LUDO_TRACK } from '@sampledge/contracts';
import { THREE } from './kit.js';

/** By quadrant, as in the rules: red, green, yellow, blue clockwise from the top left. */
export const LUDO_PALETTE = [
  { hex: '#C6362F', darkHex: '#7A1C18', lightHex: '#F3D2CF' },
  { hex: '#238252', darkHex: '#134D30', lightHex: '#CEE9DB' },
  { hex: '#D49A1A', darkHex: '#845E09', lightHex: '#F7E9C4' },
  { hex: '#2261A8', darkHex: '#123A69', lightHex: '#CFE0F5' },
] as const;
const paletteOf = (quad: number) => LUDO_PALETTE[quad]!;
function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerR: number,
  innerR: number,
  fill: string,
  stroke?: string,
) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angleRad: number,
  size: number,
  color: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad);
  ctx.beginPath();
  ctx.moveTo(size * 0.55, 0);
  ctx.lineTo(-size * 0.35, -size * 0.42);
  ctx.lineTo(-size * 0.14, 0);
  ctx.lineTo(-size * 0.35, size * 0.42);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function configureTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  isColor = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a high-resolution heirloom inlaid Ludo board surface texture (2048x2048).
 */
export function createBoardSurfaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 2048;
  const cell = size / 15;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // 1. Warm inlaid ivory parchment base
  ctx.fillStyle = '#EFE5D1';
  ctx.fillRect(0, 0, size, size);

  // Subtle parchment grain noise
  for (let i = 0; i < 4200; i++) {
    const gx = Math.random() * size;
    const gy = Math.random() * size;
    const gw = 1 + Math.random() * 2.5;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(130,104,70,0.032)' : 'rgba(255,252,244,0.045)';
    ctx.fillRect(gx, gy, gw, 1.5);
  }

  // 2. Subtle wood bevel separator under outer cells
  ctx.strokeStyle = 'rgba(72, 48, 28, 0.25)';
  ctx.lineWidth = 3;

  // 3. Draw 4 colored 6x6 yards with inlaid cream inner medallion panel
  const yards: { quad: number; r: number; c: number }[] = [
    { quad: 0, r: 0, c: 0 },
    { quad: 1, r: 0, c: 9 },
    { quad: 2, r: 9, c: 9 },
    { quad: 3, r: 9, c: 0 },
  ];

  for (const y of yards) {
    const pal = paletteOf(y.quad);
    const x0 = y.c * cell;
    const y0 = y.r * cell;
    const w = 6 * cell;

    // Outer rich enamel fill
    const grad = ctx.createLinearGradient(x0, y0, x0 + w, y0 + w);
    grad.addColorStop(0, pal.hex);
    grad.addColorStop(1, pal.darkHex);
    ctx.fillStyle = grad;
    ctx.fillRect(x0, y0, w, w);

    // Hairline gold marquetry border inside yard
    ctx.strokeStyle = '#C9A45C';
    ctx.lineWidth = 7;
    ctx.strokeRect(x0 + 14, y0 + 14, w - 28, w - 28);

    // Inner recessed parchment card
    const pad = cell * 0.62;
    ctx.fillStyle = '#F3EAD8';
    ctx.beginPath();
    ctx.roundRect(x0 + pad, y0 + pad, w - pad * 2, w - pad * 2, 34);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#C4A055';
    ctx.stroke();

    // Subtle central baize felt medallion where the 3D die tumbles!
    const cx = x0 + w / 2;
    const cy = y0 + w / 2;
    const feltGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, cell * 1.15);
    feltGrad.addColorStop(0, '#224538');
    feltGrad.addColorStop(1, '#162F26');
    ctx.fillStyle = feltGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.96, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 5;
    ctx.strokeStyle = '#C9A45C';
    ctx.stroke();

    // Subtle inner decorative ring
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(201,164,92,0.45)';
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.82, 0, Math.PI * 2);
    ctx.stroke();

    // Tiny compass tick marks on die ring
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * cell * 0.83, cy + Math.sin(a) * cell * 0.83);
      ctx.lineTo(cx + Math.cos(a) * cell * 0.91, cy + Math.sin(a) * cell * 0.91);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(229,197,125,0.65)';
      ctx.stroke();
    }

    // 4 recessed token resting pads in each yard
    for (const [tr, tc] of LUDO_BASE[y.quad]!) {
      const px = (tc + 0.5) * cell;
      const py = (tr + 0.5) * cell;

      ctx.beginPath();
      ctx.arc(px, py, cell * 0.52, 0, Math.PI * 2);
      ctx.fillStyle = pal.lightHex;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = pal.hex;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px, py, cell * 0.34, 0, Math.PI * 2);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(201,164,92,0.8)';
      ctx.stroke();
    }
  }

  // 4. Draw outer track squares (52 squares)
  for (let i = 0; i < LUDO_TRACK.length; i++) {
    const [r, c] = LUDO_TRACK[i]!;
    const x = c * cell;
    const y = r * cell;

    // Start squares in their owner's colour.
    const start = i % 13 === 0 ? i / 13 : null;

    if (start !== null) {
      ctx.fillStyle = paletteOf(start).hex;
    } else {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#F3EAD8' : '#E9DEC8';
    }
    ctx.fillRect(x, y, cell, cell);

    // Crisp engraved border
    ctx.strokeStyle = 'rgba(84, 59, 34, 0.38)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, y + 1.5, cell - 3, cell - 3);

    // Start square directional icon & inner frame
    if (start !== null) {
      ctx.strokeStyle = 'rgba(255, 244, 214, 0.72)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 9, y + 9, cell - 18, cell - 18);

      drawArrow(ctx, x + cell / 2, y + cell / 2, (start * Math.PI) / 2, cell * 0.56, '#FAF3E3');
    }

    // Safe star squares
    if (LUDO_SAFE.has(i) && start === null) {
      drawStar(ctx, x + cell / 2, y + cell / 2, 8, cell * 0.34, cell * 0.17, '#C99E48', '#7A5917');
    }
  }

  // Entry arrows on outer track turn-in squares
  drawArrow(ctx, 0.5 * cell, 7.5 * cell, 0, cell * 0.38, paletteOf(0).hex);
  drawArrow(ctx, 7.5 * cell, 0.5 * cell, Math.PI / 2, cell * 0.38, paletteOf(1).hex);
  drawArrow(ctx, 14.5 * cell, 7.5 * cell, Math.PI, cell * 0.38, paletteOf(2).hex);
  drawArrow(ctx, 7.5 * cell, 14.5 * cell, -Math.PI / 2, cell * 0.38, paletteOf(3).hex);

  // 5. Draw 4 home columns (5 squares each)
  LUDO_HOME_COL.forEach((squares, quad) => {
    const pal = paletteOf(quad);
    squares.forEach(([r, c]) => {
      const x = c * cell;
      const y = r * cell;
      ctx.fillStyle = pal.hex;
      ctx.fillRect(x, y, cell, cell);

      ctx.strokeStyle = 'rgba(255, 244, 214, 0.42)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 7, y + 7, cell - 14, cell - 14);

      ctx.strokeStyle = 'rgba(40, 26, 14, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x + 1.5, y + 1.5, cell - 3, cell - 3);
    });
  });

  // 6. Draw center 3x3 finish triangles (matching raised pyramid)
  const cx0 = 6 * cell;
  const cy0 = 6 * cell;
  const cMid = 7.5 * cell;
  const cEnd = 9 * cell;

  const tris: { pts: [number, number][]; quad: number }[] = [
    {
      pts: [
        [cx0, cy0],
        [cx0, cEnd],
        [cMid, cMid],
      ],
      quad: 0,
    },
    {
      pts: [
        [cx0, cy0],
        [cEnd, cy0],
        [cMid, cMid],
      ],
      quad: 1,
    },
    {
      pts: [
        [cEnd, cy0],
        [cEnd, cEnd],
        [cMid, cMid],
      ],
      quad: 2,
    },
    {
      pts: [
        [cx0, cEnd],
        [cEnd, cEnd],
        [cMid, cMid],
      ],
      quad: 3,
    },
  ];

  for (const t of tris) {
    ctx.beginPath();
    ctx.moveTo(t.pts[0]![0], t.pts[0]![1]);
    ctx.lineTo(t.pts[1]![0], t.pts[1]![1]);
    ctx.lineTo(t.pts[2]![0], t.pts[2]![1]);
    ctx.closePath();
    ctx.fillStyle = paletteOf(t.quad).hex;
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#C9A45C';
    ctx.stroke();
  }

  // Central gold medallion crest
  ctx.beginPath();
  ctx.arc(cMid, cMid, cell * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#D4AF5A';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#6E4E13';
  ctx.stroke();
  drawStar(ctx, cMid, cMid, 8, cell * 0.28, cell * 0.13, '#FFF6DF');

  return configureTexture(canvas, maxAnisotropy, true);
}

/**
 * Generates warm walnut wood grain albedo texture for the beveled board frame and pedestal.
 */
export function createWalnutWoodTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4A2E1B';
  ctx.fillRect(0, 0, w, h);

  // Layered wood grain bands
  for (let y = 0; y < h; y++) {
    const wave = Math.sin(y * 0.045) * 0.5 + Math.sin(y * 0.14) * 0.3 + Math.sin(y * 0.31) * 0.2;
    const tone = Math.floor(wave * 18);
    const r = Math.min(255, Math.max(0, 74 + tone));
    const g = Math.min(255, Math.max(0, 46 + Math.floor(tone * 0.65)));
    const b = Math.min(255, Math.max(0, 27 + Math.floor(tone * 0.4)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, w, 1);
  }

  // Fine dark pore fibers
  for (let i = 0; i < 650; i++) {
    const px = Math.random() * w;
    const py = Math.random() * h;
    const len = 30 + Math.random() * 140;
    ctx.fillStyle = 'rgba(25, 13, 6, 0.26)';
    ctx.fillRect(px, py, len, 1);
  }

  const tex = configureTexture(canvas, maxAnisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

/**
 * Generates subtle parlor slate-linen tabletop surface texture.
 */
export function createTableclothTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#202B31';
  ctx.fillRect(0, 0, size, size);

  // Subtle woven linen grid
  for (let y = 0; y < size; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.035)';
    ctx.fillRect(0, y, size, 1.5);
  }
  for (let x = 0; x < size; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.015)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(x, 0, 1.5, size);
  }

  const tex = configureTexture(canvas, maxAnisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  return tex;
}

/**
 * Generates a single ivory dice face texture (1..6) with recessed painted pips.
 */
export function createDiceFaceTexture(value: number, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Warm ivory surface with subtle beveled edge darkening
  const bg = ctx.createRadialGradient(size / 2, size / 2, 24, size / 2, size / 2, size * 0.72);
  bg.addColorStop(0, '#FBF6EA');
  bg.addColorStop(1, '#E6DBC5');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle inner rounded bezel frame
  ctx.strokeStyle = 'rgba(130, 108, 76, 0.28)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(14, 14, size - 28, size - 28, 30);
  ctx.stroke();

  const pipPositions: Record<number, [number, number][]> = {
    1: [[0.5, 0.5]],
    2: [
      [0.28, 0.28],
      [0.72, 0.72],
    ],
    3: [
      [0.28, 0.28],
      [0.5, 0.5],
      [0.72, 0.72],
    ],
    4: [
      [0.28, 0.28],
      [0.72, 0.28],
      [0.28, 0.72],
      [0.72, 0.72],
    ],
    5: [
      [0.28, 0.28],
      [0.72, 0.28],
      [0.5, 0.5],
      [0.28, 0.72],
      [0.72, 0.72],
    ],
    6: [
      [0.28, 0.24],
      [0.72, 0.24],
      [0.28, 0.5],
      [0.72, 0.5],
      [0.28, 0.76],
      [0.72, 0.76],
    ],
  };

  const pipRadius = value === 1 ? 30 : 21;
  const pipFill = value === 1 ? '#B82925' : '#1E2124';
  const pipRim = value === 1 ? '#7D1916' : '#0A0B0D';

  for (const [px, py] of pipPositions[value] ?? []) {
    const cx = px * size;
    const cy = py * size;

    // Slight top highlight for recessed look
    ctx.beginPath();
    ctx.arc(cx, cy + 2, pipRadius + 2.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fill();

    // Recessed pip gradient
    const g = ctx.createRadialGradient(
      cx - pipRadius * 0.2,
      cy - pipRadius * 0.2,
      2,
      cx,
      cy,
      pipRadius,
    );
    g.addColorStop(0, pipFill);
    g.addColorStop(1, pipRim);
    ctx.beginPath();
    ctx.arc(cx, cy, pipRadius, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }

  return configureTexture(canvas, maxAnisotropy, true);
}

/**
 * Generates a soft radial contact shadow texture for grounded tabletop framing.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(6, 10, 14, 0.58)');
  g.addColorStop(0.55, 'rgba(6, 10, 14, 0.24)');
  g.addColorStop(1, 'rgba(6, 10, 14, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
