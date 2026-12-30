import type {
  AvatarAnimation,
  AvatarExpression,
  AvatarPose,
  AvatarSpec,
  AvatarStickerEffect,
  AvatarStickerInfo,
} from './avatar.js';

/**
 * Original SampConnect avatar artwork: layered vector drawing on a 512×512 canvas.
 * `renderAvatarSvg()` returns a complete <svg> string used by web (as an <img> data URL),
 * phone (react-native-svg SvgXml) and tests (resvg). Every colour comes from a validated
 * #rrggbb field and every shape from an enum, so the output carries no user markup; the only
 * free text (nameplate, caption) is XML-escaped.
 */

const CX = 256;
const CY = 222;

interface FaceGeom {
  w: number;
  top: number;
  jaw: number;
  chinY: number;
  chinHalf: number;
}
const FACE: Record<AvatarSpec['face'], FaceGeom> = {
  oval: { w: 92, top: 112, jaw: 80, chinY: 330, chinHalf: 30 },
  round: { w: 100, top: 118, jaw: 92, chinY: 318, chinHalf: 46 },
  square: { w: 96, top: 114, jaw: 96, chinY: 322, chinHalf: 58 },
  heart: { w: 98, top: 112, jaw: 64, chinY: 328, chinHalf: 18 },
  long: { w: 86, top: 102, jaw: 76, chinY: 342, chinHalf: 30 },
  diamond: { w: 96, top: 120, jaw: 60, chinY: 330, chinHalf: 22 },
};

// ------------------------------------------------------------------------------ colour

function rgb(h: string) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
}
/** Lighten (amt > 0) or darken (amt < 0) a colour by mixing with white or black. */
export function shade(h: string, amt: number): string {
  const [r, g, b] = rgb(h);
  const t = amt < 0 ? 0 : 255;
  const p = Math.abs(amt);
  const m = (c: number) => Math.round(c + (t - c) * p);
  return `#${((1 << 24) | (m(r) << 16) | (m(g) << 8) | m(b)).toString(16).slice(1)}`;
}
function luminance(h: string) {
  const [r, g, b] = rgb(h);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const n = (v: number) => Math.round(v * 10) / 10;

// ------------------------------------------------------------------------------ face

function facePath(g: FaceGeom) {
  const { w, top, jaw, chinY, chinHalf } = g;
  return (
    `M${CX - w} ${CY}` +
    `C${CX - w} ${top + 24} ${CX - w * 0.58} ${top} ${CX} ${top}` +
    `C${CX + w * 0.58} ${top} ${CX + w} ${top + 24} ${CX + w} ${CY}` +
    `C${CX + w} ${CY + 66} ${CX + jaw} ${chinY - 34} ${CX + chinHalf} ${chinY}` +
    `Q${CX} ${chinY + 16} ${CX - chinHalf} ${chinY}` +
    `C${CX - jaw} ${chinY - 34} ${CX - w} ${CY + 66} ${CX - w} ${CY}Z`
  );
}

function ears(s: AvatarSpec, g: FaceGeom) {
  const c = s.skin;
  const d = shade(c, -0.18);
  return [-1, 1]
    .map((side) => {
      const x = CX + side * (g.w + 2);
      return (
        `<ellipse cx="${x}" cy="${CY + 14}" rx="17" ry="25" fill="${c}"/>` +
        `<path d="M${x - side * 2} ${CY + 2}Q${x + side * 9} ${CY + 12} ${x - side * 1} ${CY + 28}" stroke="${d}" stroke-width="4" fill="none" stroke-linecap="round"/>`
      );
    })
    .join('');
}

function earrings(s: AvatarSpec, g: FaceGeom) {
  if (s.earrings === 'none') return '';
  const gold = '#E2B33C';
  return [-1, 1]
    .map((side) => {
      const x = CX + side * (g.w + 2);
      const y = CY + 38;
      switch (s.earrings) {
        case 'studs':
          return `<circle cx="${x}" cy="${y}" r="5" fill="#F4F1EA" stroke="${gold}" stroke-width="2"/>`;
        case 'hoops':
          return `<circle cx="${x}" cy="${y + 10}" r="11" fill="none" stroke="${gold}" stroke-width="3.5"/>`;
        case 'drops':
          return `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + 12}" stroke="${gold}" stroke-width="2.5"/><path d="M${x} ${y + 10}Q${x + 8} ${y + 22} ${x} ${y + 28}Q${x - 8} ${y + 22} ${x} ${y + 10}Z" fill="#3FB6A8"/>`;
        case 'jhumka':
          return `<circle cx="${x}" cy="${y}" r="4" fill="${gold}"/><path d="M${x - 11} ${y + 22}Q${x} ${y + 2} ${x + 11} ${y + 22}Z" fill="${gold}"/><circle cx="${x - 7}" cy="${y + 26}" r="2.4" fill="${gold}"/><circle cx="${x}" cy="${y + 27}" r="2.4" fill="${gold}"/><circle cx="${x + 7}" cy="${y + 26}" r="2.4" fill="${gold}"/>`;
        default:
          return '';
      }
    })
    .join('');
}

function faceDetails(s: AvatarSpec, expr: AvatarExpression) {
  let out = '';
  const strong = expr === 'embarrassed' || expr === 'heart-eyes' || expr === 'kiss';
  const blush = s.blush || strong || expr === 'laughing' || expr === 'excited';
  if (blush) {
    const o = strong ? 0.5 : s.blush ? 0.32 : 0.2;
    out += `<ellipse cx="${CX - 56}" cy="${CY + 52}" rx="${strong ? 24 : 18}" ry="${strong ? 13 : 10}" fill="#FF6F7D" opacity="${o}"/><ellipse cx="${CX + 56}" cy="${CY + 52}" rx="${strong ? 24 : 18}" ry="${strong ? 13 : 10}" fill="#FF6F7D" opacity="${o}"/>`;
  }
  if (expr === 'crying')
    out += [-1, 1]
      .map(
        (side) =>
          `<path d="M${CX + side * 40} ${CY + 14}C${CX + side * 44} ${CY + 50} ${CX + side * 36} ${CY + 80} ${CX + side * 44} ${CY + 110}" stroke="#5BC0FF" stroke-width="9" fill="none" stroke-linecap="round" opacity="0.9"/>`,
      )
      .join('');
  if (expr === 'shocked')
    out += `<path d="M${CX - 30} ${CY - 66}h60M${CX - 22} ${CY - 54}h44M${CX - 14} ${CY - 42}h28" stroke="#6C7BD9" stroke-width="4" stroke-linecap="round" opacity="0.45"/>`;
  if (expr === 'nervous' || expr === 'embarrassed')
    out += `<path d="M${CX + 82} ${CY - 34}q10 16 0 24q-10 -8 0 -24z" fill="#7DD3FC" stroke="#38A3D6" stroke-width="2"/>`;
  if (s.freckles) {
    const f = shade(s.skin, -0.32);
    const pts = [
      [-50, 40],
      [-40, 48],
      [-56, 52],
      [-34, 42],
      [-46, 58],
      [50, 40],
      [40, 48],
      [56, 52],
      [34, 42],
      [46, 58],
    ];
    out += pts
      .map(
        ([dx, dy]) =>
          `<circle cx="${CX + dx!}" cy="${CY + dy!}" r="2.1" fill="${f}" opacity="0.7"/>`,
      )
      .join('');
  }
  if (s.mark === 'mole')
    out += `<circle cx="${CX + 40}" cy="${CY + 76}" r="3" fill="${shade(s.skin, -0.55)}"/>`;
  if (s.mark === 'bindi') out += `<circle cx="${CX}" cy="${CY - 30}" r="5.5" fill="#C81E3A"/>`;
  if (s.mark === 'dimples') {
    const d = shade(s.skin, -0.25);
    out += `<path d="M${CX - 40} ${CY + 76}q-3 6 1 10" stroke="${d}" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M${CX + 40} ${CY + 76}q3 6 -1 10" stroke="${d}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  }
  return out;
}

// ------------------------------------------------------------------------------ eyes

function eyeBox(shape: AvatarSpec['eyes']) {
  switch (shape) {
    case 'round':
      return { rx: 15, ry: 14 };
    case 'almond':
      return { rx: 17, ry: 11 };
    case 'smiley':
      return { rx: 16, ry: 11 };
    case 'wide':
      return { rx: 18, ry: 15 };
    case 'hooded':
      return { rx: 16, ry: 12 };
    case 'monolid':
      return { rx: 17, ry: 8.5 };
    case 'sleepy':
      return { rx: 16, ry: 11 };
  }
}

function eyes(s: AvatarSpec, expr: AvatarExpression, p: string) {
  const ink = '#2A1C16';
  const lidSkin = shade(s.skin, -0.06);
  let out = '';
  for (const side of [-1, 1]) {
    const ex = CX + side * 38;
    const ey = CY + 6;
    const closed =
      expr === 'laughing' ||
      expr === 'embarrassed' ||
      ((expr === 'wink' || expr === 'kiss' || expr === 'silly') && side === 1);
    if (closed) {
      out += `<path d="M${ex - 15} ${ey + 3}Q${ex} ${ey - 13} ${ex + 15} ${ey + 3}" stroke="${ink}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      continue;
    }
    if (expr === 'crying') {
      // Squeezed shut, curving down.
      out += `<path d="M${ex - 15} ${ey - 3}Q${ex} ${ey + 11} ${ex + 15} ${ey - 3}" stroke="${ink}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      continue;
    }
    if (expr === 'frustrated') {
      // > <
      out += `<path d="M${ex - side * 13} ${ey - 9}L${ex + side * 9} ${ey}L${ex - side * 13} ${ey + 9}" stroke="${ink}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      continue;
    }
    if (expr === 'heart-eyes') {
      out += heartShape(ex, ey - 2, 14, '#E5294B');
      continue;
    }
    if (expr === 'sleepy') {
      out += `<path d="M${ex - 15} ${ey + 2}Q${ex} ${ey + 7} ${ex + 15} ${ey + 2}" stroke="${ink}" stroke-width="4.5" fill="none" stroke-linecap="round"/><path d="M${ex - 16} ${ey - 1}Q${ex} ${ey - 5} ${ex + 16} ${ey - 1}" stroke="${shade(s.skin, -0.18)}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
      continue;
    }
    let { rx, ry } = eyeBox(s.eyes);
    if (expr === 'surprised' || expr === 'shocked' || expr === 'nervous') {
      rx += 2;
      ry = Math.max(ry * (expr === 'nervous' ? 1.15 : 1.35), 14);
    }
    if (expr === 'excited') ry += 1.5;
    const id = `${p}e${side < 0 ? 'l' : 'r'}`;
    let lookX = 0;
    let lookY = 0;
    if (expr === 'thinking') ((lookX = 5), (lookY = -4));
    if (expr === 'curious') lookX = 5;
    if (expr === 'sad') lookY = 2;
    if (expr === 'confused') ((lookX = -4), (lookY = -3));
    if (expr === 'nervous') lookX = -5;
    if (expr === 'eye-roll') ((lookX = 3), (lookY = -8));
    if (expr === 'bored') lookX = -4;
    const irisR =
      Math.min(ry, 11) * (expr === 'shocked' ? 0.45 : expr === 'surprised' ? 0.7 : 0.92);
    out +=
      `<clipPath id="${id}"><ellipse cx="${ex}" cy="${ey}" rx="${rx}" ry="${n(ry)}"/></clipPath>` +
      `<ellipse cx="${ex}" cy="${ey}" rx="${rx}" ry="${n(ry)}" fill="#FFFFFF"/>` +
      `<g clip-path="url(#${id})">` +
      `<circle cx="${ex + lookX}" cy="${ey + lookY + 1}" r="${n(irisR)}" fill="${s.eyeColor}"/>` +
      `<circle cx="${ex + lookX}" cy="${ey + lookY + 1}" r="${n(irisR * 0.5)}" fill="#120C0A"/>` +
      `<circle cx="${ex + lookX + 3.5}" cy="${ey + lookY - 2.5}" r="${expr === 'excited' ? 4 : 2.6}" fill="#FFFFFF"/>`;
    // Lids: hooded/relaxed/confident fold, sad outer droop, grumpy inner slant.
    const lid = (d: string) => `<path d="${d}" fill="${lidSkin}"/>`;
    if (
      s.eyes === 'hooded' ||
      s.eyes === 'sleepy' ||
      expr === 'relaxed' ||
      expr === 'confident' ||
      expr === 'bored' ||
      expr === 'eye-roll'
    )
      out += lid(
        `M${ex - rx - 2} ${ey - ry - 2}H${ex + rx + 2}V${expr === 'bored' ? ey + ry * 0.15 : ey - ry * (s.eyes === 'sleepy' || expr === 'relaxed' ? 0.05 : expr === 'eye-roll' ? 0.55 : 0.35)}H${ex - rx - 2}Z`,
      );
    if (expr === 'sad' || expr === 'confused')
      out += lid(
        `M${ex - side * (rx + 2)} ${ey - ry - 2}L${ex + side * (rx + 2)} ${ey - ry - 2}L${ex + side * (rx + 2)} ${ey - ry * 0.1}Z`,
      );
    if (expr === 'angry')
      out += lid(
        `M${ex - side * (rx + 2)} ${ey - ry - 2}L${ex + side * (rx + 2)} ${ey - ry - 2}L${ex - side * (rx + 2)} ${ey - ry * 0.05}Z`,
      );
    // Happy eyes: the cheek lifts and covers the bottom of the eye.
    if (expr === 'happy' || expr === 'excited' || s.eyes === 'smiley')
      out += `<ellipse cx="${ex}" cy="${ey + ry + 5}" rx="${rx + 4}" ry="${n(ry * 0.7)}" fill="${s.skin}"/>`;
    out += '</g>';
    out += `<path d="M${ex - rx - 1} ${ey}Q${ex} ${n(ey - ry * 1.55)} ${ex + rx + 1} ${ey}" stroke="${ink}" stroke-width="3.4" fill="none" stroke-linecap="round"/>`;
    if (s.lashes) {
      const ox = ex + side * rx;
      out += `<path d="M${ox} ${ey - 2}l${side * 7} -5M${ox - side * 4} ${ey - ry * 0.7}l${side * 6} -6" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>`;
    }
  }
  if (expr === 'excited') {
    out += sparkle(CX - 78, CY - 26, 8, '#FFD23F') + sparkle(CX + 80, CY - 30, 6, '#FFD23F');
  }
  return out;
}

function brows(s: AvatarSpec, expr: AvatarExpression) {
  const col =
    s.hair === 'bald' || luminance(s.hairColor) > 0.72
      ? shade(s.hairColor, -0.45)
      : shade(s.hairColor, -0.1);
  let out = '';
  for (const side of [-1, 1]) {
    const bx = CX + side * 38;
    const by = CY - 26;
    let dy = 0;
    let rot = 0;
    if (expr === 'surprised') dy = -11;
    if (expr === 'excited') dy = -7;
    if (expr === 'happy' || expr === 'laughing') dy = -3;
    if (expr === 'curious' && side === 1) dy = -10;
    if (expr === 'thinking' && side === -1) dy = -7;
    if (expr === 'confident' && side === 1) dy = -5;
    if (expr === 'angry') ((rot = side * -16), (dy = 3));
    if (expr === 'sad' || expr === 'crying') ((rot = side * 14), (dy = -2));
    if (expr === 'shocked') dy = -15;
    if (expr === 'confused') side === 1 ? (dy = -11) : ((rot = side * -10), (dy = 3));
    if (expr === 'embarrassed') ((rot = side * 8), (dy = -4));
    if (expr === 'nervous') ((rot = side * 12), (dy = -7));
    if (expr === 'sleepy' || expr === 'bored') dy = 3;
    if (expr === 'frustrated') ((rot = side * -20), (dy = 4));
    if (expr === 'heart-eyes') dy = -8;
    if (expr === 'kiss') dy = -3;
    if (expr === 'eye-roll') dy = -6;
    if (expr === 'silly' && side === -1) dy = -9;
    const L = (d: string, w: number) =>
      `<path d="${d}" stroke="${col}" stroke-width="${w}" fill="none" stroke-linecap="round" transform="translate(0 ${dy}) rotate(${rot} ${bx} ${by})"/>`;
    // Drawn for the left brow; the right one is mirrored.
    const m = (x: number) => n(bx + side * -1 * (x - 0) * -1);
    const a = m(-20);
    const b = m(20);
    const mid = m(-2);
    switch (s.brows) {
      case 'natural':
        out += L(`M${a} ${by + 4}Q${mid} ${by - 8} ${b} ${by + 1}`, 7);
        break;
      case 'straight':
        out += L(`M${a} ${by + 1}L${b} ${by + 1}`, 7);
        break;
      case 'arched':
        out += L(`M${a} ${by + 6}Q${m(-6)} ${by - 12} ${b} ${by + 2}`, 6);
        break;
      case 'thick':
        out += L(`M${a} ${by + 4}Q${mid} ${by - 8} ${b} ${by + 1}`, 11);
        break;
      case 'thin':
        out += L(`M${a} ${by + 4}Q${mid} ${by - 8} ${b} ${by + 1}`, 3.6);
        break;
      case 'bushy':
        out +=
          L(`M${a} ${by + 4}Q${mid} ${by - 10} ${b} ${by + 1}`, 12) +
          L(`M${m(-14)} ${by - 2}l${side * -1 * -6} -4M${m(4)} ${by - 4}l${side * -1 * -6} -3`, 4);
        break;
    }
  }
  return out;
}

function nose(s: AvatarSpec) {
  const c = shade(s.skin, -0.24);
  const y = CY + 48;
  const st = `stroke="${c}" stroke-width="3.6" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  switch (s.nose) {
    case 'button':
      return `<path d="M${CX - 8} ${y}Q${CX} ${y + 8} ${CX + 8} ${y}" ${st}/>`;
    case 'straight':
      return `<path d="M${CX + 2} ${y - 30}L${CX - 5} ${y - 2}Q${CX + 1} ${y + 6} ${CX + 9} ${y}" ${st}/>`;
    case 'wide':
      return `<path d="M${CX - 14} ${y - 2}Q${CX - 12} ${y + 8} ${CX} ${y + 6}Q${CX + 12} ${y + 8} ${CX + 14} ${y - 2}" ${st}/>`;
    case 'pointed':
      return `<path d="M${CX + 1} ${y - 30}L${CX - 7} ${y + 2}L${CX + 8} ${y + 2}" ${st}/>`;
    case 'round':
      return `<ellipse cx="${CX}" cy="${y - 2}" rx="11" ry="9" fill="${shade(s.skin, -0.07)}"/><path d="M${CX - 9} ${y + 3}Q${CX} ${y + 9} ${CX + 9} ${y + 3}" ${st}/>`;
    case 'small':
      return `<path d="M${CX - 5} ${y + 1}Q${CX} ${y + 5} ${CX + 5} ${y + 1}" ${st}/>`;
  }
}

function mouth(s: AvatarSpec, expr: AvatarExpression) {
  const W = { natural: 25, full: 25, thin: 23, wide: 33, small: 18 }[s.mouth];
  const y = CY + 82;
  const lip = s.lipColor;
  const line = shade(lip, -0.25);
  const lw = s.mouth === 'full' ? 7 : s.mouth === 'thin' ? 3.6 : 5;
  const stroke = (d: string, w = lw) =>
    `<path d="${d}" stroke="${line}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const dark = '#5A1F22';
  const openSmile = (h: number, tongue: boolean) =>
    `<path d="M${CX - W} ${y - 4}Q${CX} ${y + h} ${CX + W} ${y - 4}Q${CX} ${y + 4} ${CX - W} ${y - 4}Z" fill="${dark}" stroke="${line}" stroke-width="3" stroke-linejoin="round"/>` +
    `<path d="M${CX - W + 5} ${y - 2}Q${CX} ${y + 5} ${CX + W - 5} ${y - 2}L${CX + W - 8} ${y + 3}Q${CX} ${y + 9} ${CX - W + 8} ${y + 3}Z" fill="#FFFFFF"/>` +
    (tongue
      ? `<ellipse cx="${CX}" cy="${n(y + h * 0.62)}" rx="${n(W * 0.48)}" ry="${n(h * 0.2)}" fill="#E86A78"/>`
      : '');
  switch (expr) {
    case 'neutral':
      return stroke(`M${CX - W * 0.8} ${y}Q${CX} ${y + 6} ${CX + W * 0.8} ${y}`);
    case 'happy':
      return openSmile(26, false);
    case 'laughing':
      return openSmile(40, true);
    case 'excited':
      return openSmile(34, true);
    case 'relaxed':
      return stroke(`M${CX - W * 0.85} ${y - 2}Q${CX} ${y + 12} ${CX + W * 0.85} ${y - 2}`);
    case 'wink':
      return (
        stroke(`M${CX - W} ${y - 3}Q${CX} ${y + 16} ${CX + W} ${y - 3}`) +
        `<path d="M${CX + 4} ${y + 6}q6 9 13 1" fill="#E86A78"/>`
      );
    case 'confident':
      return stroke(`M${CX - W * 0.85} ${y + 2}Q${CX + 2} ${y + 10} ${CX + W * 0.95} ${y - 8}`);
    case 'surprised':
      return `<ellipse cx="${CX}" cy="${y + 4}" rx="11" ry="15" fill="${dark}" stroke="${line}" stroke-width="3"/>`;
    case 'curious':
      return `<ellipse cx="${CX + 8}" cy="${y + 2}" rx="7" ry="8" fill="${dark}" stroke="${line}" stroke-width="3"/>`;
    case 'thinking':
      return stroke(`M${CX - W * 0.6} ${y + 3}L${CX + W * 0.75} ${y - 3}`);
    case 'sad':
      return stroke(`M${CX - W * 0.85} ${y + 8}Q${CX} ${y - 6} ${CX + W * 0.85} ${y + 8}`);
    case 'angry':
      return stroke(`M${CX - W * 0.8} ${y + 7}Q${CX} ${y - 3} ${CX + W * 0.8} ${y + 7}`, lw + 1);
    case 'crying':
      return `<path d="M${CX - W} ${y + 12}Q${CX} ${y - 18} ${CX + W} ${y + 12}Q${CX} ${y + 2} ${CX - W} ${y + 12}Z" fill="${dark}" stroke="${line}" stroke-width="3" stroke-linejoin="round"/>`;
    case 'shocked':
      return `<ellipse cx="${CX}" cy="${y + 8}" rx="17" ry="24" fill="${dark}" stroke="${line}" stroke-width="3"/><ellipse cx="${CX}" cy="${y + 20}" rx="9" ry="6" fill="#E86A78"/>`;
    case 'confused':
      return stroke(
        `M${CX - W * 0.8} ${y + 4}L${CX - W * 0.4} ${y - 2}L${CX} ${y + 4}L${CX + W * 0.4} ${y - 2}L${CX + W * 0.8} ${y + 4}`,
      );
    case 'embarrassed':
      return stroke(
        `M${CX - W * 0.6} ${y + 2}Q${CX - W * 0.3} ${y + 8} ${CX} ${y + 2}Q${CX + W * 0.3} ${y + 8} ${CX + W * 0.6} ${y + 2}`,
      );
    case 'nervous':
    case 'frustrated': {
      const top = expr === 'nervous' ? y - 6 : y - 2;
      const bot = expr === 'nervous' ? y + 10 : y + 12;
      return `<rect x="${CX - W}" y="${top}" width="${W * 2}" height="${bot - top}" rx="7" fill="#FFFFFF" stroke="${line}" stroke-width="3.5"/><path d="M${CX - W} ${(top + bot) / 2}H${CX + W}M${CX - W / 2} ${top}V${bot}M${CX} ${top}V${bot}M${CX + W / 2} ${top}V${bot}" stroke="${line}" stroke-width="2" opacity="0.7"/>`;
    }
    case 'sleepy':
      return `<ellipse cx="${CX}" cy="${y + 4}" rx="9" ry="12" fill="${dark}" stroke="${line}" stroke-width="3"/>`;
    case 'bored':
      return stroke(`M${CX - W * 0.7} ${y + 3}L${CX + W * 0.5} ${y + 3}`);
    case 'heart-eyes':
      return openSmile(30, false);
    case 'kiss':
      return `<path d="M${CX - 4} ${y - 8}q14 4 2 10q12 6 -2 10" stroke="${line}" stroke-width="${lw}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>${heartShape(CX + 30, y - 6, 8, '#FF4D6D')}`;
    case 'eye-roll':
      return stroke(`M${CX - W * 0.7} ${y + 4}Q${CX} ${y + 2} ${CX + W * 0.6} ${y - 4}`);
    case 'silly':
      return (
        stroke(`M${CX - W} ${y - 4}Q${CX} ${y + 14} ${CX + W} ${y - 4}`) +
        `<path d="M${CX - 11} ${y + 4}Q${CX - 12} ${y + 30} ${CX} ${y + 30}Q${CX + 12} ${y + 30} ${CX + 11} ${y + 4}Z" fill="#E86A78" stroke="${shade('#E86A78', -0.25)}" stroke-width="2.5"/><path d="M${CX} ${y + 8}V${y + 22}" stroke="${shade('#E86A78', -0.3)}" stroke-width="2"/>`
      );
  }
}

function facialHair(s: AvatarSpec, g: FaceGeom, p: string, layer: 'beard' | 'moustache') {
  const c = shade(s.hairColor, -0.05);
  const y = CY + 82;
  if (layer === 'moustache') {
    if (
      s.facialHair === 'moustache' ||
      s.facialHair === 'goatee' ||
      s.facialHair === 'short-beard' ||
      s.facialHair === 'full-beard'
    )
      return `<path d="M${CX - 30} ${y - 6}Q${CX - 16} ${y - 22} ${CX} ${y - 13}Q${CX + 16} ${y - 22} ${CX + 30} ${y - 6}Q${CX + 14} ${y - 12} ${CX} ${y - 7}Q${CX - 14} ${y - 12} ${CX - 30} ${y - 6}Z" fill="${c}"/>`;
    if (s.facialHair === 'handlebar')
      return `<path d="M${CX - 40} ${y - 16}Q${CX - 34} ${y - 2} ${CX - 22} ${y - 10}Q${CX - 10} ${y - 22} ${CX} ${y - 13}Q${CX + 10} ${y - 22} ${CX + 22} ${y - 10}Q${CX + 34} ${y - 2} ${CX + 40} ${y - 16}Q${CX + 38} ${y - 4} ${CX + 22} ${y - 4}Q${CX} ${y - 10} ${CX - 22} ${y - 4}Q${CX - 38} ${y - 4} ${CX - 40} ${y - 16}Z" fill="${c}"/>`;
    return '';
  }
  const mouthHole = `M${CX - 26} ${y + 2}a26 13 0 1 0 52 0a26 13 0 1 0 -52 0Z`;
  switch (s.facialHair) {
    case 'stubble':
      return `<g clip-path="url(#${p}face)"><path d="M${CX - g.w} ${CY + 58}Q${CX} ${CY + 76} ${CX + g.w} ${CY + 58}V${g.chinY + 30}H${CX - g.w}Z" fill="${c}" opacity="0.12"/></g>`;
    case 'goatee':
      return `<path d="M${CX - 18} ${y + 14}Q${CX} ${y + 8} ${CX + 18} ${y + 14}Q${CX + 16} ${g.chinY + 10} ${CX} ${g.chinY + 14}Q${CX - 16} ${g.chinY + 10} ${CX - 18} ${y + 14}Z" fill="${c}"/>`;
    case 'short-beard':
      return `<g clip-path="url(#${p}face)"><path d="M${CX - g.w - 4} ${CY + 30}Q${CX - g.w + 20} ${CY + 70} ${CX - 30} ${y - 6}Q${CX} ${y - 14} ${CX + 30} ${y - 6}Q${CX + g.w - 20} ${CY + 70} ${CX + g.w + 4} ${CY + 30}V${g.chinY + 30}H${CX - g.w - 4}Z${mouthHole}" fill="${c}" fill-rule="evenodd"/></g>`;
    case 'full-beard':
      return `<path d="M${CX - g.w - 2} ${CY + 16}Q${CX - g.w + 6} ${CY + 60} ${CX - 30} ${y - 6}Q${CX} ${y - 14} ${CX + 30} ${y - 6}Q${CX + g.w - 6} ${CY + 60} ${CX + g.w + 2} ${CY + 16}C${CX + g.w + 4} ${g.chinY + 10} ${CX + 40} ${g.chinY + 44} ${CX} ${g.chinY + 46}C${CX - 40} ${g.chinY + 44} ${CX - g.w - 4} ${g.chinY + 10} ${CX - g.w - 2} ${CY + 16}Z${mouthHole}" fill="${c}" fill-rule="evenodd"/>`;
    default:
      return '';
  }
}

// ------------------------------------------------------------------------------ hair

/** Hair drawn for the reference face (w 96, top 112), then fitted to the chosen face. */
function fit(g: FaceGeom, body: string) {
  const sx = n(g.w / 96);
  const dy = g.top - 112;
  return `<g transform="translate(${CX} ${dy}) scale(${sx} 1) translate(${-CX} 0)">${body}</g>`;
}

function hairBack(s: AvatarSpec, p: string) {
  const c = s.hairColor;
  const d = shade(c, -0.18);
  switch (s.hair) {
    case 'afro':
      return `<circle cx="${CX}" cy="182" r="142" fill="${c}"/><circle cx="${CX}" cy="182" r="142" fill="url(#${p}hairTex)" opacity="0.5"/>`;
    case 'bob':
      return `<path d="M150 210C140 110 200 82 256 82C312 82 372 110 362 210C364 260 372 300 372 318Q330 330 300 318L212 318Q182 330 140 318C140 300 148 260 150 210Z" fill="${d}"/>`;
    case 'shoulder':
      return `<path d="M150 200C140 100 200 80 256 80C312 80 372 100 362 200C368 280 380 360 376 392Q330 404 296 384L216 384Q182 404 136 392C132 360 144 280 150 200Z" fill="${d}"/>`;
    case 'long-straight':
      return `<path d="M148 200C138 100 200 78 256 78C312 78 374 100 364 200C372 300 384 420 386 512H126C128 420 140 300 148 200Z" fill="${d}"/>`;
    case 'long-wavy':
      return `<path d="M148 200C134 100 200 78 256 78C312 78 378 100 364 200C384 250 360 290 384 330C404 380 372 420 394 470L398 512H114L118 470C140 420 108 380 128 330C152 290 128 250 148 200Z" fill="${d}"/>`;
    case 'ponytail':
      return `<path d="M340 150C400 170 410 250 392 320C380 370 396 400 402 420Q372 410 360 380C346 340 356 280 336 220Z" fill="${d}"/>`;
    case 'locs':
      return Array.from({ length: 9 }, (_, i) => {
        const x = 150 + i * 26.5;
        const len = 300 + (i % 3) * 30;
        return `<rect x="${n(x - 9)}" y="150" width="18" height="${len - 150}" rx="9" fill="${i % 2 ? c : d}"/>`;
      }).join('');
    case 'braids':
      return [-1, 1]
        .map((side) => {
          const x = CX + side * 98;
          return Array.from(
            { length: 8 },
            (_, i) =>
              `<ellipse cx="${x + side * (i % 2 ? 3 : -3)}" cy="${250 + i * 28}" rx="15" ry="17" fill="${i % 2 ? d : c}"/>`,
          ).join('');
        })
        .join('');
    case 'pigtails':
      return `<circle cx="160" cy="112" r="42" fill="${c}"/><circle cx="352" cy="112" r="42" fill="${c}"/>`;
    case 'bun':
      return `<circle cx="${CX}" cy="70" r="42" fill="${c}"/><path d="M226 92Q256 104 286 92" stroke="${d}" stroke-width="5" fill="none"/>`;
    default:
      return '';
  }
}

function hairFront(s: AvatarSpec) {
  const c = s.hairColor;
  const hi = s.highlight;
  const d = shade(c, -0.15);
  const strands = (paths: string[]) =>
    hi
      ? paths
          .map(
            (p) =>
              `<path d="${p}" stroke="${hi}" stroke-width="6" fill="none" stroke-linecap="round" opacity="0.85"/>`,
          )
          .join('')
      : '';
  const shine = `<path d="M214 104Q246 90 280 98" stroke="#FFFFFF" stroke-width="6" fill="none" stroke-linecap="round" opacity="0.18"/>`;
  switch (s.hair) {
    case 'bald':
      return `<path d="M216 128Q240 118 266 122" stroke="#FFFFFF" stroke-width="7" fill="none" stroke-linecap="round" opacity="0.22"/>`;
    case 'buzz':
      return `<path d="M160 206C156 122 206 98 256 98C306 98 356 122 352 206C344 170 314 150 256 148C198 150 168 170 160 206Z" fill="${c}" opacity="0.92"/>`;
    case 'short':
      return `<path d="M152 214C138 118 196 84 256 84C320 84 374 118 360 214C354 186 346 168 336 156C300 168 252 160 224 146C204 166 176 174 160 214Z" fill="${c}"/>${shine}${strands(['M230 104Q260 118 300 116', 'M196 132Q214 120 236 118'])}`;
    case 'side-part':
      return `<path d="M150 222C132 112 202 80 262 82C332 84 380 122 362 222C356 182 348 160 336 148C292 160 236 150 204 126C186 150 168 178 150 222Z" fill="${c}"/><path d="M204 126Q214 100 236 90" stroke="${d}" stroke-width="4" fill="none" stroke-linecap="round"/>${shine}${strands(['M240 100Q290 110 330 136', 'M220 112Q270 132 320 140'])}`;
    case 'quiff':
      return `<path d="M154 212C140 120 186 74 246 62C306 52 356 78 364 140C368 170 362 196 358 212C348 176 330 160 300 154C268 150 226 150 200 160C178 170 164 186 154 212Z" fill="${c}"/><path d="M220 74Q270 56 330 92" stroke="${d}" stroke-width="5" fill="none" stroke-linecap="round"/>${strands(['M230 70Q280 62 334 100', 'M206 90Q250 76 300 96'])}`;
    case 'spiky':
      return `<path d="M152 214C144 160 150 120 166 100L176 66L204 92L222 52L248 86L270 48L290 88L316 58L326 98L352 84L346 118C362 140 366 180 360 214C350 180 330 162 300 156C262 150 218 152 196 162C176 172 162 190 152 214Z" fill="${c}"/>${strands(['M222 60L232 96', 'M290 62L284 96'])}`;
    case 'curly-short':
    case 'afro': {
      const r = s.hair === 'afro' ? 24 : 20;
      const bumps = Array.from({ length: 11 }, (_, i) => {
        const a = Math.PI + (i / 10) * Math.PI;
        const x = CX + Math.cos(a) * 104;
        const y = 196 + Math.sin(a) * 100;
        return `<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${i % 2 ? c : d}"/>`;
      }).join('');
      const fringe = Array.from(
        { length: 6 },
        (_, i) =>
          `<circle cx="${190 + i * 26}" cy="${128 + (i % 2) * 8}" r="${r - 2}" fill="${i % 2 ? d : c}"/>`,
      ).join('');
      return `<path d="M156 206C148 124 200 92 256 92C312 92 364 124 356 206C340 170 300 150 256 150C212 150 172 170 156 206Z" fill="${c}"/>${bumps}${fringe}${hi ? `<circle cx="226" cy="112" r="10" fill="${hi}" opacity="0.8"/><circle cx="292" cy="108" r="10" fill="${hi}" opacity="0.8"/>` : ''}`;
    }
    case 'mohawk':
      return `<path d="M164 200C158 150 196 120 256 118C316 120 354 150 348 200C334 170 300 156 256 156C212 156 178 170 164 200Z" fill="${c}" opacity="0.35"/><path d="M234 150L226 50Q256 30 286 50L278 150Z" fill="${c}"/>${strands(['M256 44V140'])}`;
    case 'pixie':
      return `<path d="M150 220C130 116 198 80 258 80C330 80 382 118 362 214C350 178 328 156 300 150C268 176 212 182 176 166C164 182 156 198 150 220Z" fill="${c}"/>${shine}${strands(['M300 154Q250 180 186 168', 'M260 96Q300 104 340 140'])}`;
    case 'bob':
    case 'shoulder':
    case 'long-straight':
    case 'long-wavy':
    case 'ponytail':
    case 'braids':
    case 'locs':
      return `<path d="M146 250C128 116 196 80 258 80C326 80 386 116 366 250C356 200 346 170 334 150C300 168 250 170 214 140C196 168 168 196 146 250Z" fill="${c}"/>${shine}${strands(['M214 140Q190 180 170 230', 'M270 96Q320 110 346 160'])}`;
    case 'bun':
    case 'pigtails':
      return `<path d="M152 220C138 118 198 86 256 86C316 86 374 118 360 220C352 184 340 164 326 152C290 132 222 132 186 152C172 164 160 184 152 220Z" fill="${c}"/>${shine}${strands(['M210 120Q250 100 300 116'])}`;
  }
}

// ------------------------------------------------------------------------------ headwear

function headwearBack(s: AvatarSpec) {
  if (s.headwear !== 'hijab') return '';
  const c = s.headwearColor;
  return `<path d="M256 76C180 76 132 130 132 214C132 290 150 336 120 400Q170 420 256 424Q342 420 392 400C362 336 380 290 380 214C380 130 332 76 256 76Z" fill="${shade(c, -0.12)}"/>`;
}

function headwearFront(s: AvatarSpec) {
  const c = s.headwearColor;
  const d = shade(c, -0.2);
  const l = shade(c, 0.25);
  switch (s.headwear) {
    case 'none':
      return '';
    case 'cap':
      return `<path d="M150 186C150 104 206 74 258 74C312 74 364 104 364 186Q256 158 150 186Z" fill="${c}"/><path d="M150 186Q256 158 364 186C390 192 392 206 360 210Q256 186 150 204Q128 200 150 186Z" fill="${d}"/><circle cx="257" cy="76" r="7" fill="${d}"/><path d="M257 78V176" stroke="${d}" stroke-width="2.5" opacity="0.6"/>`;
    case 'beanie':
      return `<path d="M144 196C144 98 202 66 256 66C310 66 368 98 368 196Z" fill="${c}"/><path d="M138 168Q256 146 374 168L374 206Q256 184 138 206Z" fill="${d}"/>${Array.from({ length: 12 }, (_, i) => `<line x1="${150 + i * 19}" y1="${168 - Math.sin((i / 11) * Math.PI) * 18}" x2="${150 + i * 19}" y2="${204 - Math.sin((i / 11) * Math.PI) * 18}" stroke="${shade(c, -0.32)}" stroke-width="2.5"/>`).join('')}<circle cx="256" cy="58" r="22" fill="${l}"/>`;
    case 'fedora':
      return `<g transform="translate(0 20)"><ellipse cx="256" cy="150" rx="160" ry="30" fill="${d}"/><path d="M178 150C176 86 206 62 256 62C306 62 336 86 334 150Q256 166 178 150Z" fill="${c}"/><path d="M178 134Q256 150 334 134L334 150Q256 166 178 150Z" fill="#1E1E24"/><path d="M226 66Q256 84 286 66" stroke="${d}" stroke-width="5" fill="none"/></g>`;
    case 'sun-hat':
      return `<g transform="translate(0 20)"><ellipse cx="256" cy="140" rx="182" ry="42" fill="${c}"/><path d="M184 140C184 86 214 66 256 66C298 66 328 86 328 140Q256 156 184 140Z" fill="${l}"/><path d="M186 126Q256 142 326 126L326 140Q256 156 186 140Z" fill="${s.topAccent}"/></g>`;
    case 'beret':
      return `<path d="M140 150C130 104 200 70 270 74C346 78 384 112 372 140C366 160 300 150 256 156C200 164 148 176 140 150Z" fill="${c}"/><circle cx="268" cy="72" r="6" fill="${d}"/>`;
    case 'headband':
      return `<path d="M152 168Q256 112 360 168" stroke="${c}" stroke-width="16" fill="none" stroke-linecap="round"/>`;
    case 'flower-crown': {
      const cols = ['#FF7AA2', '#FFD23F', '#FFFFFF', '#B57BFF', '#FF9D4D'];
      return (
        Array.from({ length: 9 }, (_, i) => {
          const a = Math.PI + 0.2 + (i / 8) * (Math.PI - 0.4);
          const x = n(CX + Math.cos(a) * 100);
          const y = n(170 + Math.sin(a) * 50);
          const col = cols[i % cols.length]!;
          return `<g><circle cx="${x - 6}" cy="${y}" r="7" fill="${col}"/><circle cx="${x + 6}" cy="${y}" r="7" fill="${col}"/><circle cx="${x}" cy="${y - 6}" r="7" fill="${col}"/><circle cx="${x}" cy="${y + 6}" r="7" fill="${col}"/><circle cx="${x}" cy="${y}" r="4.5" fill="#F2B829"/></g>`;
        }).join('') +
        `<ellipse cx="190" cy="148" rx="10" ry="5" fill="#3FA34D" transform="rotate(-30 190 148)"/><ellipse cx="322" cy="148" rx="10" ry="5" fill="#3FA34D" transform="rotate(30 322 148)"/>`
      );
    }
    case 'turban':
      return `<path d="M144 190C132 100 196 56 256 56C316 56 380 100 368 190Q256 160 144 190Z" fill="${c}"/><path d="M150 176Q230 120 352 112M156 150Q250 94 340 86M176 112Q256 140 360 160" stroke="${d}" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M144 190Q256 160 368 190" stroke="${d}" stroke-width="6" fill="none"/>`;
    case 'hijab':
      return `<path d="M256 86C196 86 160 128 160 200C160 250 172 290 200 320Q160 330 150 300C136 260 136 220 140 196C146 120 196 82 256 82C316 82 366 120 372 196C376 220 376 260 362 300Q352 330 312 320C340 290 352 250 352 200C352 128 316 86 256 86Z" fill="${c}"/><path d="M168 140Q256 96 344 140" stroke="${l}" stroke-width="5" fill="none" opacity="0.6"/>`;
    case 'crown':
      return `<path d="M178 146L190 76L224 116L256 62L288 116L322 76L334 146Z" fill="#E9B730" stroke="#B5851A" stroke-width="3" stroke-linejoin="round"/><rect x="176" y="138" width="160" height="16" rx="5" fill="#D6A11E"/><circle cx="256" cy="108" r="7" fill="#E5484D"/><circle cx="218" cy="128" r="5" fill="#2E6BE6"/><circle cx="294" cy="128" r="5" fill="#3FA34D"/>`;
    case 'party-hat':
      return `<path d="M222 132L282 28L330 120Z" fill="${c}"/><path d="M238 104L298 56M258 120L310 82" stroke="${l}" stroke-width="7" stroke-linecap="round"/><circle cx="282" cy="28" r="12" fill="#FFD23F"/>`;
    case 'santa-hat':
      return `<path d="M160 150C160 80 230 54 300 70C350 82 380 120 396 168Q380 172 372 160C356 120 330 104 300 104L352 150Z" fill="${c}"/><rect x="148" y="138" width="216" height="30" rx="15" fill="#FFFFFF"/><circle cx="392" cy="172" r="16" fill="#FFFFFF"/>`;
    case 'graduation':
      return `<path d="M176 136C176 104 210 92 256 92C302 92 336 104 336 136Z" fill="#1E1E24"/><path d="M146 96L256 58L366 96L256 134Z" fill="#26262E"/><circle cx="256" cy="96" r="5" fill="${c}"/><path d="M256 96L340 110V160" stroke="${c}" stroke-width="4" fill="none"/><rect x="334" y="158" width="12" height="22" rx="3" fill="${c}"/>`;
  }
}

function glasses(s: AvatarSpec) {
  if (s.glasses === 'none') return '';
  const c = s.glassesColor;
  const y = CY + 6;
  const L = CX - 38;
  const R = CX + 38;
  const arms = `<path d="M${CX - 62} ${y - 4}L${CX - 92} ${y - 8}M${CX + 62} ${y - 4}L${CX + 92} ${y - 8}" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`;
  const bridge = `<path d="M${CX - 16} ${y - 2}Q${CX} ${y - 10} ${CX + 16} ${y - 2}" stroke="${c}" stroke-width="4" fill="none"/>`;
  const tint = 'fill="#BFD8FF" fill-opacity="0.18"';
  switch (s.glasses) {
    case 'round':
      return `${arms}${bridge}<circle cx="${L}" cy="${y}" r="23" ${tint} stroke="${c}" stroke-width="4.5"/><circle cx="${R}" cy="${y}" r="23" ${tint} stroke="${c}" stroke-width="4.5"/>`;
    case 'square':
      return `${arms}${bridge}<rect x="${L - 24}" y="${y - 20}" width="48" height="40" rx="8" ${tint} stroke="${c}" stroke-width="5"/><rect x="${R - 24}" y="${y - 20}" width="48" height="40" rx="8" ${tint} stroke="${c}" stroke-width="5"/>`;
    case 'rectangle':
      return `${arms}${bridge}<rect x="${L - 26}" y="${y - 15}" width="52" height="31" rx="5" ${tint} stroke="${c}" stroke-width="4"/><rect x="${R - 26}" y="${y - 15}" width="52" height="31" rx="5" ${tint} stroke="${c}" stroke-width="4"/>`;
    case 'cat-eye': {
      const lens = (x: number, side: number) =>
        `<path d="M${x - side * 24} ${y + 4}Q${x - side * 26} ${y + 20} ${x} ${y + 18}Q${x + side * 24} ${y + 16} ${x + side * 28} ${y - 18}Q${x} ${y - 20} ${x - side * 24} ${y + 4}Z" ${tint} stroke="${c}" stroke-width="4.5" stroke-linejoin="round"/>`;
      return `${arms}${bridge}${lens(L, -1)}${lens(R, 1)}`;
    }
    case 'aviator': {
      const lens = (x: number, side: number) =>
        `<path d="M${x - side * 24} ${y - 14}H${x + side * 22}Q${x + side * 26} ${y + 8} ${x + side * 6} ${y + 22}Q${x - side * 22} ${y + 26} ${x - side * 24} ${y - 14}Z" fill="#6B5B3A" fill-opacity="0.55" stroke="${c}" stroke-width="3"/>`;
      return `${arms}<path d="M${CX - 14} ${y - 12}H${CX + 14}" stroke="${c}" stroke-width="3"/>${bridge}${lens(L, -1)}${lens(R, 1)}`;
    }
    case 'sunglasses': {
      const lens = (x: number) =>
        `<path d="M${x - 27} ${y - 16}H${x + 27}Q${x + 26} ${y + 20} ${x} ${y + 18}Q${x - 26} ${y + 20} ${x - 27} ${y - 16}Z" fill="#15151B" stroke="${c}" stroke-width="5" stroke-linejoin="round"/><path d="M${x - 16} ${y - 8}L${x - 4} ${y - 8}" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity="0.5"/>`;
      return `${arms}${bridge}${lens(L)}${lens(R)}`;
    }
    case 'sport':
      return `${arms}<path d="M${CX - 70} ${y - 14}Q${CX} ${y - 26} ${CX + 70} ${y - 14}Q${CX + 70} ${y + 14} ${CX + 36} ${y + 18}Q${CX + 10} ${y + 14} ${CX} ${y + 4}Q${CX - 10} ${y + 14} ${CX - 36} ${y + 18}Q${CX - 70} ${y + 14} ${CX - 70} ${y - 14}Z" fill="${c}" stroke="#15151B" stroke-width="3"/><path d="M${CX - 52} ${y - 10}Q${CX - 20} ${y - 14} ${CX - 8} ${y - 10}" stroke="#FFFFFF" stroke-width="4" fill="none" opacity="0.45" stroke-linecap="round"/>`;
  }
}

function headphones(s: AvatarSpec, g: FaceGeom, part: 'band' | 'cups') {
  if (s.headphones === 'none') return '';
  const c = s.headwearColor === s.topColor ? '#1F2430' : '#1F2430';
  const accent = s.topAccent;
  if (s.headphones === 'earbuds') {
    if (part === 'band') return '';
    return [-1, 1]
      .map(
        (side) =>
          `<circle cx="${CX + side * (g.w + 2)}" cy="${CY + 18}" r="8" fill="#FFFFFF" stroke="#D0D4DC" stroke-width="2"/><rect x="${CX + side * (g.w + 2) - 3}" y="${CY + 22}" width="6" height="20" rx="3" fill="#FFFFFF"/>`,
      )
      .join('');
  }
  if (part === 'band')
    return `<path d="M${CX - g.w - 10} ${CY + 4}C${CX - g.w - 22} ${g.top - 70} ${CX + g.w + 22} ${g.top - 70} ${CX + g.w + 10} ${CY + 4}" stroke="${c}" stroke-width="13" fill="none" stroke-linecap="round"/>`;
  return [-1, 1]
    .map((side) => {
      const x = CX + side * (g.w + 10);
      return `<rect x="${x - 17}" y="${CY - 16}" width="34" height="62" rx="15" fill="${c}"/><rect x="${x - 10}" y="${CY - 6}" width="20" height="42" rx="9" fill="${accent}"/>`;
    })
    .join('');
}

// ------------------------------------------------------------------------------ body

const BODY = 'M52 512C54 438 108 400 190 388L322 388C404 400 458 438 460 512Z';
const NECK_SKIN = (skin: string) => `<path d="M218 384Q256 426 294 384Z" fill="${skin}"/>`;
const bareArms = new Set(['tank', 'dress', 'saree']);

function body(s: AvatarSpec) {
  const c = s.topColor;
  const a = s.topAccent;
  const d = shade(c, -0.16);
  const skin = s.skin;
  const base = `<path d="${BODY}" fill="${c}"/><path d="M322 388C404 400 458 438 460 512H360C372 470 360 420 322 388Z" fill="${d}" opacity="0.55"/>`;
  const buttons = (x: number, from: number, col: string) =>
    [0, 1, 2].map((i) => `<circle cx="${x}" cy="${from + i * 32}" r="4" fill="${col}"/>`).join('');
  switch (s.top) {
    case 'tshirt':
      return `${base}${NECK_SKIN(skin)}<path d="M216 386Q256 430 296 386" stroke="${a}" stroke-width="8" fill="none" stroke-linecap="round"/>`;
    case 'vneck':
      return `${base}<path d="M212 387L256 452L300 387Z" fill="${skin}"/><path d="M212 387L256 452L300 387" stroke="${a}" stroke-width="7" fill="none" stroke-linejoin="round"/>`;
    case 'tank':
      return `<path d="${BODY}" fill="${skin}"/><path d="M146 512L160 420Q182 400 196 404Q220 470 256 470Q292 470 316 404Q330 400 352 420L366 512Z" fill="${c}"/><path d="M160 420Q182 400 196 404M316 404Q330 400 352 420" stroke="${a}" stroke-width="5" fill="none"/>`;
    case 'shirt':
      return `${base}<path d="M222 388L256 440L290 388Z" fill="${skin}"/><path d="M214 384L240 432L256 408Z" fill="${a}"/><path d="M298 384L272 432L256 408Z" fill="${a}"/><path d="M256 440V512" stroke="${d}" stroke-width="3"/>${buttons(256, 456, shade(c, 0.4))}`;
    case 'polo':
      return `${base}${NECK_SKIN(skin)}<path d="M216 386L234 420L256 404Z" fill="${a}"/><path d="M296 386L278 420L256 404Z" fill="${a}"/><path d="M256 404V450" stroke="${d}" stroke-width="3"/><circle cx="256" cy="422" r="3.5" fill="${a}"/><circle cx="256" cy="440" r="3.5" fill="${a}"/>`;
    case 'hoodie':
      return `${base}${NECK_SKIN(skin)}<path d="M206 390Q256 444 306 390" stroke="${d}" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M238 420L232 476M274 420L280 476" stroke="${a}" stroke-width="4.5" stroke-linecap="round"/><circle cx="232" cy="480" r="5" fill="${a}"/><circle cx="280" cy="480" r="5" fill="${a}"/><path d="M190 512Q256 478 322 512" stroke="${d}" stroke-width="3" fill="none"/>`;
    case 'sweater':
      return `${base}${NECK_SKIN(skin)}<path d="M214 386Q256 436 298 386" stroke="${d}" stroke-width="12" fill="none" stroke-linecap="round"/>${Array.from({ length: 6 }, (_, i) => `<path d="M${110 + i * 58} 512l18 -40l18 40" stroke="${shade(c, 0.18)}" stroke-width="3" fill="none"/>`).join('')}`;
    case 'turtleneck':
      return `${base}<path d="M220 340H292V400Q256 412 220 400Z" fill="${c}"/>${[352, 366, 380, 394].map((y) => `<line x1="222" y1="${y}" x2="290" y2="${y}" stroke="${d}" stroke-width="2.5"/>`).join('')}`;
    case 'jacket':
      return `${base}<path d="M224 388H288L300 512H212Z" fill="${a}"/>${NECK_SKIN(skin)}<path d="M216 386Q256 428 296 386" stroke="${shade(a, -0.15)}" stroke-width="6" fill="none"/><path d="M222 388L206 512M290 388L306 512" stroke="${d}" stroke-width="7"/><path d="M196 400L226 452L214 388ZM316 400L286 452L298 388Z" fill="${d}"/>`;
    case 'blazer':
    case 'suit': {
      const shirt = s.top === 'suit' ? '#FFFFFF' : a;
      const tie =
        s.top === 'suit'
          ? `<path d="M248 404H264L270 418L262 490L256 500L250 490L242 418Z" fill="${a}"/><path d="M248 404H264L260 418H252Z" fill="${shade(a, -0.2)}"/>`
          : '';
      return `${base}<path d="M220 388L256 500L292 388Z" fill="${shirt}"/><path d="M222 386L244 420L256 404ZM290 386L268 420L256 404Z" fill="${shade(shirt, -0.08)}"/>${tie}<path d="M206 390L246 496L216 440L226 420ZM306 390L266 496L296 440L286 420Z" fill="${d}"/><circle cx="252" cy="506" r="4" fill="${shade(c, -0.4)}"/>`;
    }
    case 'labcoat':
      return `<path d="${BODY}" fill="#F7F8FA"/><path d="M322 388C404 400 458 438 460 512H360C372 470 360 420 322 388Z" fill="#E3E6EC"/><path d="M224 388L256 470L288 388Z" fill="${c}"/>${NECK_SKIN(skin)}<path d="M206 390L250 512M306 390L262 512" stroke="#D5D9E0" stroke-width="5"/><rect x="316" y="456" width="40" height="8" rx="3" fill="${a}"/>`;
    case 'dress':
      return `<path d="${BODY}" fill="${skin}"/><path d="M118 512C126 456 160 436 194 432Q226 460 256 446Q286 460 318 432C352 436 386 456 394 512Z" fill="${c}"/><path d="M180 404L194 434M332 404L318 434" stroke="${c}" stroke-width="7" stroke-linecap="round"/><path d="M194 432Q226 460 256 446Q286 460 318 432" stroke="${a}" stroke-width="4" fill="none"/>`;
    case 'kurta':
      return `${base}<path d="M220 384Q256 400 292 384L292 396Q256 412 220 396Z" fill="${a}"/><path d="M256 404V486" stroke="${a}" stroke-width="10"/>${[418, 442, 466].map((y) => `<circle cx="256" cy="${y}" r="3.5" fill="${shade(a, -0.35)}"/>`).join('')}${Array.from({ length: 8 }, (_, i) => `<circle cx="${236 - (i % 2) * 4}" cy="${410 + i * 10}" r="2" fill="${a}"/><circle cx="${276 + (i % 2) * 4}" cy="${410 + i * 10}" r="2" fill="${a}"/>`).join('')}`;
    case 'saree':
      return `<path d="${BODY}" fill="${a}"/><path d="M214 386Q256 432 298 386Z" fill="${skin}"/><path d="M290 386C340 392 396 420 420 470L440 512H296C312 470 314 430 290 386Z" fill="${c}"/><path d="M290 386C340 392 396 420 420 470L440 512" stroke="#E9B730" stroke-width="8" fill="none"/><path d="M296 512C312 470 314 430 290 386" stroke="#E9B730" stroke-width="5" fill="none"/>${Array.from({ length: 5 }, (_, i) => `<circle cx="${330 + i * 18}" cy="${440 + i * 12}" r="3" fill="#E9B730"/>`).join('')}`;
    case 'sherwani':
      return `${base}<path d="M218 372H294V398Q256 410 218 398Z" fill="${c}" stroke="#E9B730" stroke-width="3"/><path d="M256 404V512" stroke="#E9B730" stroke-width="5"/>${[420, 446, 472, 498].map((y) => `<circle cx="256" cy="${y}" r="5" fill="#E9B730"/>`).join('')}<path d="M190 400Q210 460 200 512M322 400Q302 460 312 512" stroke="${a}" stroke-width="4" fill="none" stroke-dasharray="2 7" stroke-linecap="round"/>`;
    case 'jersey':
      return `${base}<path d="M212 387L256 432L300 387Z" fill="${skin}"/><path d="M212 387L256 432L300 387" stroke="${a}" stroke-width="8" fill="none"/><path d="M100 452L150 404M412 452L362 404" stroke="${a}" stroke-width="12"/><text x="256" y="500" text-anchor="middle" font-family="Roboto, Arial, Helvetica, sans-serif" font-weight="700" font-size="52" fill="${a}">10</text>`;
    case 'winter-coat':
      return `${base}${[430, 470].map((y) => `<path d="M70 ${y + 10}Q256 ${y - 14} 442 ${y + 10}" stroke="${d}" stroke-width="4" fill="none"/>`).join('')}<path d="M256 400V512" stroke="${d}" stroke-width="5"/>${Array.from({ length: 9 }, (_, i) => `<circle cx="${200 + i * 14}" cy="${392 + Math.abs(4 - i) * -3}" r="13" fill="#F4F1EA"/>`).join('')}`;
    case 'festive':
      return `${base}${NECK_SKIN(skin)}<path d="M214 386Q256 432 298 386" stroke="${a}" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M60 472${Array.from({ length: 14 }, (_, i) => `L${74 + i * 28} ${i % 2 ? 472 : 456}`).join('')}" stroke="${a}" stroke-width="6" fill="none"/>${[150, 220, 292, 362].map((x) => `<path d="M${x} 488v18M${x - 9} 497h18M${x - 6} 491l12 12M${x + 6} 491l-12 12" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>`).join('')}`;
  }
}

function neckwear(s: AvatarSpec) {
  const c = s.neckColor;
  switch (s.neckwear) {
    case 'none':
      return '';
    case 'chain':
      return `<path d="M224 392Q256 440 288 392" stroke="${c}" stroke-width="3.5" fill="none"/>`;
    case 'pearls':
      return Array.from({ length: 11 }, (_, i) => {
        const t = i / 10;
        const x = 222 + t * 68;
        const y = 392 + Math.sin(t * Math.PI) * 38;
        return `<circle cx="${n(x)}" cy="${n(y)}" r="5" fill="#FBF6EC" stroke="#D8CFBD" stroke-width="1.2"/>`;
      }).join('');
    case 'pendant':
      return `<path d="M226 392Q256 438 286 392" stroke="${c}" stroke-width="3" fill="none"/><path d="M256 426L266 440L256 456L246 440Z" fill="#3FB6A8" stroke="${c}" stroke-width="2.5"/>`;
    case 'mala':
      return Array.from({ length: 15 }, (_, i) => {
        const t = i / 14;
        const x = 214 + t * 84;
        const y = 392 + Math.sin(t * Math.PI) * 56;
        return `<circle cx="${n(x)}" cy="${n(y)}" r="5" fill="${i % 2 ? c : shade(c, -0.3)}"/>`;
      }).join('');
    case 'tie':
      return `<path d="M248 400H264L270 414L262 492L256 502L250 492L242 414Z" fill="${c}"/><path d="M248 400H264L260 414H252Z" fill="${shade(c, -0.25)}"/>`;
    case 'bowtie':
      return `<path d="M256 404L226 390V420ZM256 404L286 390V420Z" fill="${c}"/><rect x="249" y="397" width="14" height="14" rx="4" fill="${shade(c, -0.25)}"/>`;
    case 'scarf':
      return `<path d="M206 384Q256 420 306 384L312 410Q256 446 200 410Z" fill="${c}"/><path d="M282 418L296 498L274 500L266 424Z" fill="${shade(c, -0.12)}"/>${[278, 286, 294].map((x) => `<line x1="${x}" y1="498" x2="${x}" y2="510" stroke="${c}" stroke-width="3"/>`).join('')}`;
    case 'lanyard':
      return `<path d="M222 388L248 462M290 388L264 462" stroke="${c}" stroke-width="6"/><rect x="232" y="458" width="48" height="40" rx="6" fill="#FFFFFF" stroke="#D0D4DC" stroke-width="2"/><rect x="240" y="466" width="14" height="14" rx="3" fill="#1F8A70"/><rect x="258" y="468" width="16" height="4" rx="2" fill="#8A8F98"/><rect x="258" y="476" width="12" height="4" rx="2" fill="#C5C9D0"/>`;
  }
}

function bagStrap(s: AvatarSpec) {
  if (!s.bag) return '';
  return `<path d="M176 396L372 512" stroke="#6B4430" stroke-width="13" stroke-linecap="round"/><circle cx="214" cy="418" r="5" fill="#C9A227"/>`;
}

// ------------------------------------------------------------------------------ poses

function sleeve(s: AvatarSpec) {
  return bareArms.has(s.top) ? s.skin : s.top === 'labcoat' ? '#F7F8FA' : s.topColor;
}

/** Hand shapes are drawn upright at (0,0) with the palm about 52 wide. */
function hand(
  s: AvatarSpec,
  kind: 'open' | 'fist' | 'thumb' | 'peace' | 'point',
  x: number,
  y: number,
  rot = 0,
  flip = false,
) {
  const c = s.skin;
  const o = shade(c, -0.22);
  const st = `stroke="${o}" stroke-width="2.5"`;
  let g = '';
  const finger = (fx: number, fy: number, h: number, a = 0) =>
    `<rect x="${fx - 6.5}" y="${fy - h}" width="13" height="${h + 8}" rx="6.5" fill="${c}" ${st} transform="rotate(${a} ${fx} ${fy})"/>`;
  switch (kind) {
    case 'open':
      g =
        finger(-18, -14, 32, -14) +
        finger(-6, -18, 38, -4) +
        finger(7, -18, 38, 4) +
        finger(19, -14, 32, 14) +
        finger(-26, 8, 26, -62) +
        `<rect x="-26" y="-22" width="52" height="48" rx="20" fill="${c}" ${st}/>`;
      break;
    case 'fist':
      g = `<rect x="-26" y="-22" width="52" height="46" rx="18" fill="${c}" ${st}/><path d="M-12 -8v14M0 -8v14M12 -8v14" stroke="${o}" stroke-width="2.5" stroke-linecap="round"/>`;
      break;
    case 'thumb':
      g = `${finger(-14, -16, 30, -6)}<rect x="-26" y="-22" width="52" height="46" rx="18" fill="${c}" ${st}/><path d="M-4 -6h22M-4 6h22" stroke="${o}" stroke-width="2.5" stroke-linecap="round"/>`;
      break;
    case 'peace':
      g = `${finger(-8, -18, 42, -14)}${finger(8, -18, 42, 14)}<rect x="-26" y="-22" width="52" height="46" rx="18" fill="${c}" ${st}/><path d="M-14 4h28" stroke="${o}" stroke-width="2.5" stroke-linecap="round"/>`;
      break;
    case 'point':
      g = `${finger(-10, -18, 40, -4)}<rect x="-26" y="-22" width="52" height="46" rx="18" fill="${c}" ${st}/><path d="M2 -4h16M2 8h16" stroke="${o}" stroke-width="2.5" stroke-linecap="round"/>`;
      break;
  }
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${flip ? -1.25 : 1.25} 1.25)">${g}</g>`;
}

function arm(s: AvatarSpec, x1: number, y1: number, x2: number, y2: number) {
  const col = sleeve(s);
  const cuff = bareArms.has(s.top)
    ? ''
    : `<circle cx="${x2}" cy="${y2}" r="25" fill="${shade(col, -0.12)}"/>`;
  return `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${shade(col, -0.22)}" stroke-width="60" stroke-linecap="round"/><path d="M${x1} ${y1}L${x2} ${y2}" stroke="${col}" stroke-width="54" stroke-linecap="round"/>${cuff}`;
}

function watch(s: AvatarSpec, x: number, y: number) {
  if (!s.watch) return '';
  return `<rect x="${x - 26}" y="${y - 8}" width="52" height="16" rx="6" fill="#2B2F38"/><circle cx="${x}" cy="${y}" r="11" fill="#E6E9EF" stroke="#2B2F38" stroke-width="3"/><path d="M${x} ${y - 6}V${y}L${x + 5} ${y + 3}" stroke="#2B2F38" stroke-width="2" stroke-linecap="round"/>`;
}

function pose(s: AvatarSpec, p: AvatarPose) {
  switch (p) {
    case 'portrait':
      return '';
    case 'wave':
      return `${arm(s, 430, 540, 404, 352)}${watch(s, 404, 360)}${hand(s, 'open', 408, 300, 12)}<path d="M450 268q14 14 0 30M466 256q22 26 0 54" stroke="${shade(s.bg1, -0.35)}" stroke-width="5" fill="none" stroke-linecap="round" opacity="0.6"/>`;
    case 'thumbs':
      return `${arm(s, 440, 560, 384, 432)}${watch(s, 384, 440)}${hand(s, 'thumb', 382, 392, 0)}`;
    case 'peace':
      return `${arm(s, 434, 550, 400, 380)}${watch(s, 400, 388)}${hand(s, 'peace', 402, 330, 8)}`;
    case 'think':
      return `${arm(s, 380, 560, 318, 400)}${hand(s, 'point', 300, 356, -28)}`;
    case 'heart':
      return `${arm(s, 120, 560, 214, 448)}${arm(s, 392, 560, 298, 448)}<path d="M256 470C226 440 204 424 214 400C222 382 246 384 256 404C266 384 290 382 298 400C308 424 286 440 256 470Z" fill="#FF4D6D"/>${hand(s, 'fist', 214, 420, -30)}${hand(s, 'fist', 298, 420, 30, true)}`;
    case 'celebrate':
      return `${arm(s, 120, 470, 96, 270)}${arm(s, 392, 470, 416, 270)}${watch(s, 416, 280)}${hand(s, 'fist', 96, 238, -10)}${hand(s, 'fist', 416, 238, 10, true)}`;
    case 'shrug':
      return `${arm(s, 70, 560, 112, 440)}${arm(s, 442, 560, 400, 440)}${hand(s, 'open', 106, 402, -70)}${hand(s, 'open', 406, 402, 70, true)}`;
    case 'clap':
      return `${arm(s, 110, 560, 214, 436)}${arm(s, 402, 560, 298, 436)}${hand(s, 'open', 238, 396, 26)}${hand(s, 'open', 274, 396, -26, true)}<path d="M214 336l-12 -16M256 326v-20M298 336l12 -16" stroke="${shade(s.bg1, -0.35)}" stroke-width="6" stroke-linecap="round" opacity="0.7"/>`;
    case 'namaste':
      return `${arm(s, 120, 560, 224, 456)}${arm(s, 392, 560, 288, 456)}${hand(s, 'open', 248, 402, 4)}${hand(s, 'open', 264, 402, -4, true)}`;
    case 'facepalm':
      return `${arm(s, 440, 560, 338, 336)}${watch(s, 338, 344)}${hand(s, 'open', 300, 214, -16)}`;
    case 'high-five':
      return `${arm(s, 440, 540, 412, 330)}${watch(s, 412, 338)}${hand(s, 'open', 414, 268, 0)}<path d="M372 176l-14 -16M414 162v-22M456 176l14 -16M478 214h20M350 214h-20" stroke="#FFC21A" stroke-width="7" stroke-linecap="round"/>`;
    case 'handshake':
      return `${arm(s, 380, 560, 372, 456)}<path d="M560 472L452 452" stroke="#6B7385" stroke-width="60" stroke-linecap="round"/><path d="M560 472L452 452" stroke="#8A94A6" stroke-width="54" stroke-linecap="round"/>${hand(s, 'fist', 404, 446, -90)}<g transform="translate(436 446) rotate(90) scale(1.2)"><rect x="-26" y="-22" width="52" height="44" rx="18" fill="${shade(s.skin, -0.18)}" stroke="${shade(s.skin, -0.38)}" stroke-width="2.5"/></g>`;
    case 'point':
      return `${arm(s, 440, 560, 406, 396)}${watch(s, 406, 404)}${hand(s, 'point', 420, 338, 36)}`;
    case 'stop':
      return `${arm(s, 420, 560, 322, 456)}${watch(s, 322, 464)}${hand(s, 'open', 300, 398, -6)}`;
    case 'thumbs-down':
      return `${arm(s, 440, 560, 384, 404)}${watch(s, 384, 412)}${hand(s, 'thumb', 382, 432, 180)}`;
    case 'finger-heart':
      return `${arm(s, 440, 560, 386, 432)}${watch(s, 386, 440)}${hand(s, 'fist', 384, 392, 0)}${heartShape(388, 330, 17, '#FF4D6D')}`;
    case 'blow-kiss':
      return `${arm(s, 430, 560, 360, 392)}${hand(s, 'open', 334, 322, -48)}${heartShape(410, 268, 13, '#FF4D6D')}${heartShape(446, 222, 9, '#FF7AA2')}`;
    case 'hug':
      return `${arm(s, 104, 560, 318, 444)}${arm(s, 408, 560, 194, 444)}${hand(s, 'fist', 330, 432, 70)}${hand(s, 'fist', 182, 432, -70, true)}${heartShape(256, 470, 15, '#FF4D6D')}`;
    case 'laptop':
      return `${arm(s, 96, 560, 156, 436)}${arm(s, 416, 560, 356, 436)}${hand(s, 'fist', 160, 414, -12)}${hand(s, 'fist', 352, 414, 12, true)}<rect x="140" y="404" width="232" height="140" rx="12" fill="#3A4150"/><rect x="140" y="404" width="232" height="10" rx="5" fill="#545D70"/><circle cx="256" cy="470" r="13" fill="#E6E9EF" opacity="0.75"/>`;
    case 'phone':
      return `${arm(s, 430, 560, 374, 336)}<g transform="rotate(14 334 236)"><rect x="314" y="186" width="40" height="82" rx="9" fill="#22262E"/><rect x="319" y="195" width="30" height="62" rx="4" fill="#5B8DEF"/></g>${hand(s, 'fist', 360, 290, -24)}`;
    case 'documents':
      return `${arm(s, 104, 560, 172, 456)}${arm(s, 408, 560, 340, 456)}<g transform="rotate(5 256 456)"><rect x="180" y="384" width="156" height="128" rx="6" fill="#F1F3F7" stroke="#C9CED8" stroke-width="3"/></g><g transform="rotate(-5 256 456)"><rect x="176" y="388" width="160" height="128" rx="6" fill="#FFFFFF" stroke="#C9CED8" stroke-width="3"/><path d="M198 414h112M198 434h112M198 454h86M198 474h104" stroke="#9AA3B2" stroke-width="6" stroke-linecap="round"/></g>${hand(s, 'fist', 176, 444, -14)}${hand(s, 'fist', 336, 444, 14, true)}`;
    case 'coffee': {
      const band = s.topAccent;
      return `${arm(s, 430, 560, 344, 462)}<rect x="296" y="398" width="66" height="74" rx="10" fill="#FAF7F0" stroke="#B9A88F" stroke-width="3"/><rect x="296" y="418" width="66" height="14" fill="${band}"/><path d="M362 414q28 0 28 24t-28 24" stroke="#B9A88F" stroke-width="8" fill="none"/><ellipse cx="329" cy="400" rx="30" ry="6" fill="#6B3F1D"/><path d="M316 384q-10 -14 0 -26q10 -12 0 -24M340 384q-10 -14 0 -26q10 -12 0 -24" stroke="#B0B6C2" stroke-width="5" fill="none" stroke-linecap="round" opacity="0.8"/>${hand(s, 'fist', 330, 468, 0)}`;
    }
    case 'popcorn':
      return `${arm(s, 104, 560, 186, 470)}${arm(s, 408, 560, 334, 392)}<path d="M190 418H322L306 520H206Z" fill="#FFFFFF"/><path d="M212 418L222 520M248 418L250 520M284 418L278 520M316 418L300 520" stroke="#E5383B" stroke-width="14"/>${Array.from({ length: 11 }, (_, i) => `<circle cx="${198 + i * 12}" cy="${410 - (i % 3) * 7}" r="12" fill="#FFF3C4" stroke="#E8C66A" stroke-width="2"/>`).join('')}${hand(s, 'fist', 190, 462, -16)}${hand(s, 'fist', 330, 352, 10, true)}<circle cx="318" cy="324" r="8" fill="#FFF3C4" stroke="#E8C66A" stroke-width="2"/>`;
    case 'dance':
      return `${arm(s, 392, 470, 438, 286)}${hand(s, 'peace', 442, 240, 14)}${arm(s, 120, 520, 72, 446)}${hand(s, 'open', 58, 414, -64)}`;
    case 'sleep':
      return `${arm(s, 410, 560, 366, 392)}${hand(s, 'open', 352, 318, -104)}${hand(s, 'open', 344, 336, -104, true)}`;
    case 'gamepad':
      return `${arm(s, 96, 560, 196, 470)}${arm(s, 416, 560, 316, 470)}<path d="M168 436Q168 408 200 408H312Q344 408 344 436L360 492Q364 516 340 516Q322 516 310 494H202Q190 516 172 516Q148 516 152 492Z" fill="#2B2F38"/><path d="M196 448h28M210 434v28" stroke="#E6E9EF" stroke-width="8" stroke-linecap="round"/><circle cx="300" cy="440" r="7" fill="#FF4D6D"/><circle cx="318" cy="456" r="7" fill="#3FB6A8"/><circle cx="282" cy="456" r="7" fill="#FFD23F"/><circle cx="300" cy="472" r="7" fill="#5B8DEF"/>${hand(s, 'thumb', 198, 482, -10)}${hand(s, 'thumb', 314, 482, 10, true)}`;
    case 'trophy':
      return `${arm(s, 440, 540, 412, 336)}${watch(s, 412, 344)}<path d="M376 146h72v38q0 32 -36 36q-36 -4 -36 -36z" fill="#F5C542" stroke="#B8860B" stroke-width="3"/><path d="M376 156q-24 0 -20 20q4 16 24 18M448 156q24 0 20 20q-4 16 -24 18" stroke="#D4A017" stroke-width="6" fill="none"/><rect x="405" y="220" width="14" height="26" fill="#D4A017"/><rect x="390" y="244" width="44" height="14" rx="3" fill="#B8860B"/>${sparkle(412, 180, 9, '#FFFFFF', 0.9)}${hand(s, 'fist', 412, 284, 0)}`;
    case 'cake':
      return `${arm(s, 100, 560, 176, 476)}${arm(s, 412, 560, 336, 476)}<rect x="176" y="500" width="160" height="12" rx="6" fill="#E6E9EF"/><rect x="190" y="430" width="132" height="74" rx="10" fill="#F9C6D3"/><path d="M190 444Q204 462 218 444Q232 462 246 444Q260 462 274 444Q288 462 302 444Q312 458 322 444V440Q322 430 312 430H200Q190 430 190 440Z" fill="#FFFFFF"/><rect x="250" y="394" width="12" height="38" rx="3" fill="#6FA8FF"/><path d="M256 366q13 15 0 28q-13 -13 0 -28z" fill="#FFB020"/>${hand(s, 'fist', 178, 478, -10)}${hand(s, 'fist', 334, 478, 10, true)}`;
  }
}

// ------------------------------------------------------------------------------ scene

function sparkle(x: number, y: number, r: number, fill: string, o = 1) {
  return `<path d="M${x} ${y - r}Q${n(x + r * 0.18)} ${n(y - r * 0.18)} ${x + r} ${y}Q${n(x + r * 0.18)} ${n(y + r * 0.18)} ${x} ${y + r}Q${n(x - r * 0.18)} ${n(y + r * 0.18)} ${x - r} ${y}Q${n(x - r * 0.18)} ${n(y - r * 0.18)} ${x} ${y - r}Z" fill="${fill}" opacity="${o}"/>`;
}
function heartShape(x: number, y: number, r: number, fill: string) {
  return `<path d="M${x} ${y + r}C${x - r * 1.6} ${y} ${x - r} ${y - r * 1.2} ${x} ${y - r * 0.4}C${x + r} ${y - r * 1.2} ${x + r * 1.6} ${y} ${x} ${y + r}Z" fill="${fill}"/>`;
}

function background(s: AvatarSpec, p: string) {
  const a = s.bg1;
  const b = s.bg2;
  const grad = `<linearGradient id="${p}bg" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  const fill = `<rect width="512" height="512" fill="url(#${p}bg)"/>`;
  const pat = (inner: string) => `<defs>${grad}</defs>${fill}${inner}`;
  const ink = luminance(a) > 0.55 ? shade(b, -0.25) : shade(a, 0.3);
  switch (s.background) {
    case 'none':
      return '';
    case 'solid':
      return `<rect width="512" height="512" fill="${a}"/>`;
    case 'gradient':
      return pat('');
    case 'glow':
      return `<defs><radialGradient id="${p}bg" cx="0.5" cy="0.42" r="0.65"><stop offset="0" stop-color="${shade(a, 0.35)}"/><stop offset="0.55" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient></defs>${fill}`;
    case 'dots':
      return pat(
        Array.from(
          { length: 64 },
          (_, i) =>
            `<circle cx="${(i % 8) * 64 + 32 + (Math.floor(i / 8) % 2) * 16}" cy="${Math.floor(i / 8) * 64 + 32}" r="7" fill="${ink}" opacity="0.22"/>`,
        ).join(''),
      );
    case 'stripes':
      return pat(
        Array.from(
          { length: 12 },
          (_, i) =>
            `<path d="M${i * 64 - 256} 512L${i * 64} 0" stroke="${ink}" stroke-width="18" opacity="0.15"/>`,
        ).join(''),
      );
    case 'sunburst':
      return pat(
        Array.from({ length: 18 }, (_, i) => {
          const a1 = (i / 18) * Math.PI * 2;
          const a2 = a1 + Math.PI / 18;
          return `<path d="M256 220L${n(256 + Math.cos(a1) * 520)} ${n(220 + Math.sin(a1) * 520)}L${n(256 + Math.cos(a2) * 520)} ${n(220 + Math.sin(a2) * 520)}Z" fill="#FFFFFF" opacity="0.16"/>`;
        }).join(''),
      );
    case 'confetti': {
      const cols = ['#FF4D6D', '#FFD23F', '#3FB6A8', '#5B4FD9', '#F07A2B'];
      return pat(
        Array.from({ length: 34 }, (_, i) => {
          const x = ((i * 97) % 500) + 6;
          const y = ((i * 61) % 300) + 10;
          return `<rect x="${x}" y="${y}" width="12" height="6" rx="2" fill="${cols[i % 5]}" transform="rotate(${(i * 47) % 180} ${x} ${y})" opacity="0.85"/>`;
        }).join(''),
      );
    }
    case 'city':
      return pat(
        [
          [0, 300, 60],
          [56, 250, 50],
          [102, 320, 40],
          [136, 220, 56],
          [190, 290, 44],
          [320, 270, 50],
          [366, 200, 60],
          [420, 300, 40],
          [456, 240, 56],
        ]
          .map(
            ([x, y, w]) =>
              `<rect x="${x}" y="${y}" width="${w}" height="${512 - y!}" fill="${ink}" opacity="0.28"/>` +
              Array.from(
                { length: 4 },
                (_, j) =>
                  `<rect x="${x! + 10}" y="${y! + 16 + j * 30}" width="10" height="12" fill="#FFF6C8" opacity="0.5"/>`,
              ).join(''),
          )
          .join(''),
      );
    case 'office':
      return pat(
        `<rect x="40" y="56" width="170" height="210" rx="8" fill="#FFFFFF" opacity="0.45"/><path d="M125 56V266M40 160H210" stroke="${ink}" stroke-width="6" opacity="0.3"/><rect x="380" y="250" width="56" height="70" rx="8" fill="${shade(b, -0.3)}" opacity="0.6"/><path d="M408 252C380 200 396 160 408 150C420 160 436 200 408 252ZM408 252C430 210 470 206 478 212C470 236 440 252 408 252ZM408 252C386 214 346 210 338 216C346 240 376 252 408 252Z" fill="#3FA34D" opacity="0.85"/>`,
      );
    case 'nature':
      return pat(
        `<circle cx="400" cy="110" r="44" fill="#FFE07A" opacity="0.9"/><path d="M0 360Q120 260 240 340T512 300V512H0Z" fill="#3FA34D" opacity="0.45"/><path d="M0 420Q160 340 300 410T512 390V512H0Z" fill="#2E8A41" opacity="0.5"/>`,
      );
    case 'space':
      return `<defs><radialGradient id="${p}bg" cx="0.3" cy="0.3" r="0.9"><stop offset="0" stop-color="#3B2E7A"/><stop offset="1" stop-color="#0B0B1F"/></radialGradient></defs>${fill}${Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 131) % 512}" cy="${(i * 71) % 512}" r="${1 + (i % 3)}" fill="#FFFFFF" opacity="${0.4 + (i % 4) * 0.15}"/>`).join('')}<circle cx="420" cy="96" r="34" fill="${a}"/><ellipse cx="420" cy="96" rx="58" ry="12" fill="none" stroke="${b}" stroke-width="5" transform="rotate(-20 420 96)"/>`;
    case 'stage':
      return `<rect width="512" height="512" fill="${shade(b, -0.55)}"/><path d="M80 0L-40 512H200Z" fill="${a}" opacity="0.3"/><path d="M432 0L312 512H552Z" fill="${a}" opacity="0.3"/><path d="M256 0L160 512H352Z" fill="#FFFFFF" opacity="0.12"/>`;
    case 'festive': {
      const bulbs = Array.from({ length: 13 }, (_, i) => {
        const x = 10 + i * 41;
        const y = 40 + Math.sin((i / 12) * Math.PI) * 50;
        return `<circle cx="${x}" cy="${n(y + 12)}" r="9" fill="${['#FFD23F', '#FF4D6D', '#3FB6A8', '#FF9D4D'][i % 4]}"/><circle cx="${x}" cy="${n(y + 12)}" r="16" fill="#FFD23F" opacity="0.18"/>`;
      }).join('');
      return pat(
        `<path d="M0 40Q256 140 512 40" stroke="${ink}" stroke-width="3" fill="none" opacity="0.6"/>${bulbs}${sparkle(60, 200, 10, '#FFFFFF', 0.7)}${sparkle(452, 180, 12, '#FFFFFF', 0.7)}`,
      );
    }
  }
}

function lighting(s: AvatarSpec, p: string) {
  switch (s.lighting) {
    case 'soft':
      return '';
    case 'studio':
      return `<defs><radialGradient id="${p}lt" cx="0.3" cy="0.2" r="0.7"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.32"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient></defs><rect width="512" height="512" fill="url(#${p}lt)"/>`;
    case 'warm':
      return `<rect width="512" height="512" fill="#FF9D3C" opacity="0.13"/>`;
    case 'cool':
      return `<rect width="512" height="512" fill="#3C8DFF" opacity="0.12"/>`;
    case 'dramatic':
      return `<defs><radialGradient id="${p}lt" cx="0.5" cy="0.45" r="0.62"><stop offset="0.55" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity="0.5"/></radialGradient></defs><rect width="512" height="512" fill="url(#${p}lt)"/>`;
  }
}

function frame(s: AvatarSpec, p: string) {
  const c = s.frameColor;
  const R = 244;
  switch (s.frame) {
    case 'none':
      return '';
    case 'ring':
      return `<circle cx="256" cy="256" r="${R}" fill="none" stroke="${c}" stroke-width="14"/>`;
    case 'gold':
      return `<defs><linearGradient id="${p}fr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFE9A3"/><stop offset="0.5" stop-color="#D6A11E"/><stop offset="1" stop-color="#8F6510"/></linearGradient></defs><circle cx="256" cy="256" r="${R}" fill="none" stroke="url(#${p}fr)" stroke-width="16"/>${[0, 90, 180, 270].map((a) => `<circle cx="${n(256 + Math.cos((a * Math.PI) / 180) * R)}" cy="${n(256 + Math.sin((a * Math.PI) / 180) * R)}" r="10" fill="#E5484D" stroke="#FFE9A3" stroke-width="3"/>`).join('')}`;
    case 'neon':
      return `<circle cx="256" cy="256" r="${R}" fill="none" stroke="${c}" stroke-width="22" opacity="0.3"/><circle cx="256" cy="256" r="${R}" fill="none" stroke="${shade(c, 0.5)}" stroke-width="6"/>`;
    case 'gradient':
      return `<defs><linearGradient id="${p}fr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF4D6D"/><stop offset="0.33" stop-color="#FFD23F"/><stop offset="0.66" stop-color="#3FB6A8"/><stop offset="1" stop-color="#5B4FD9"/></linearGradient></defs><circle cx="256" cy="256" r="${R}" fill="none" stroke="url(#${p}fr)" stroke-width="14"/>`;
    case 'floral':
      return `<circle cx="256" cy="256" r="${R}" fill="none" stroke="#3FA34D" stroke-width="5"/>${Array.from(
        { length: 16 },
        (_, i) => {
          const a = (i / 16) * Math.PI * 2;
          const x = n(256 + Math.cos(a) * R);
          const y = n(256 + Math.sin(a) * R);
          const col = i % 2 ? c : '#FF9DB8';
          return `<circle cx="${x - 5}" cy="${y}" r="6" fill="${col}"/><circle cx="${x + 5}" cy="${y}" r="6" fill="${col}"/><circle cx="${x}" cy="${y - 5}" r="6" fill="${col}"/><circle cx="${x}" cy="${y + 5}" r="6" fill="${col}"/><circle cx="${x}" cy="${y}" r="3.5" fill="#FFD23F"/>`;
        },
      ).join('')}`;
    case 'marigold':
      return Array.from({ length: 30 }, (_, i) => {
        const a = (i / 30) * Math.PI * 2;
        return `<circle cx="${n(256 + Math.cos(a) * R)}" cy="${n(256 + Math.sin(a) * R)}" r="14" fill="${i % 2 ? '#F7931E' : '#FFC20E'}"/>`;
      }).join('');
    case 'pixel':
      return Array.from({ length: 40 }, (_, i) => {
        const a = (i / 40) * Math.PI * 2;
        return `<rect x="${n(256 + Math.cos(a) * R - 9)}" y="${n(256 + Math.sin(a) * R - 9)}" width="18" height="18" fill="${i % 2 ? c : shade(c, 0.4)}"/>`;
      }).join('');
    case 'flame':
      return `<defs><linearGradient id="${p}fr" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FF3D00"/><stop offset="0.6" stop-color="#FF9D00"/><stop offset="1" stop-color="#FFE14D"/></linearGradient></defs><circle cx="256" cy="256" r="${R}" fill="none" stroke="url(#${p}fr)" stroke-width="16"/>${Array.from(
        { length: 10 },
        (_, i) => {
          const x = 120 + i * 30;
          return `<path d="M${x} ${500 - Math.abs(4.5 - i) * 8}q10 -26 0 -44q22 18 14 44z" fill="#FF9D00" opacity="0.9"/>`;
        },
      ).join('')}`;
  }
}

function effect(kind: AvatarStickerEffect) {
  switch (kind) {
    case 'none':
      return '';
    case 'sparkles':
      return (
        sparkle(90, 110, 22, '#FFD23F') +
        sparkle(430, 150, 16, '#FFD23F') +
        sparkle(440, 70, 10, '#FFFFFF')
      );
    case 'hearts':
      return (
        heartShape(90, 120, 22, '#FF4D6D') +
        heartShape(430, 96, 16, '#FF7AA2') +
        heartShape(448, 190, 12, '#FF4D6D')
      );
    case 'confetti': {
      const cols = ['#FF4D6D', '#FFD23F', '#3FB6A8', '#5B4FD9', '#F07A2B'];
      return Array.from({ length: 22 }, (_, i) => {
        const x = ((i * 89) % 480) + 16;
        const y = ((i * 37) % 170) + 10;
        return `<rect x="${x}" y="${y}" width="14" height="7" rx="2" fill="${cols[i % 5]}" transform="rotate(${(i * 53) % 180} ${x} ${y})"/>`;
      }).join('');
    }
    case 'zzz':
      return `<text x="380" y="120" font-family="Roboto, Arial, Helvetica, sans-serif" font-weight="700" font-size="44" fill="#5B4FD9">Z</text><text x="420" y="80" font-family="Roboto, Arial, Helvetica, sans-serif" font-weight="700" font-size="32" fill="#7B6FF0">z</text><text x="448" y="52" font-family="Roboto, Arial, Helvetica, sans-serif" font-weight="700" font-size="24" fill="#9C93F5">z</text>`;
    case 'question':
      return `<text x="388" y="120" font-family="Roboto, Arial, Helvetica, sans-serif" font-weight="700" font-size="72" fill="#2E6BE6">?</text><text x="96" y="100" font-family="Roboto, Arial, Helvetica, sans-serif" font-weight="700" font-size="44" fill="#5B8DEF">?</text>`;
    case 'tears':
      return [-1, 1]
        .map(
          (side) =>
            `<path d="M${CX + side * 70} ${CY + 18}q${side * 8} 18 0 28q${side * -8} -10 0 -28z" fill="#5BC0FF"/>`,
        )
        .join('');
    case 'steam':
      return [-1, 1]
        .map(
          (side) =>
            `<path d="M${CX + side * 120} 110q${side * 14} -16 0 -32q${side * -14} -16 0 -32" stroke="#B0B6C2" stroke-width="9" fill="none" stroke-linecap="round"/>`,
        )
        .join('');
    case 'music':
      return `<path d="M410 70v54" stroke="#5B4FD9" stroke-width="6"/><ellipse cx="400" cy="126" rx="12" ry="9" fill="#5B4FD9"/><path d="M410 70l26 -8v18l-26 8" fill="#5B4FD9"/><path d="M96 120v40" stroke="#D6457A" stroke-width="5"/><ellipse cx="88" cy="162" rx="10" ry="8" fill="#D6457A"/>`;
    case 'fire':
      return flame(84, 150, 1) + flame(432, 140, 0.8);
    case 'exclaim':
      return `${bold(420, 140, 84, '#E5383B', '!')}${bold(96, 118, 52, '#F07A2B', '!')}`;
    case 'sweat':
      return `<path d="M372 118q16 24 0 36q-16 -12 0 -36z" fill="#7DD3FC" stroke="#38A3D6" stroke-width="2.5"/><path d="M404 150q11 16 0 24q-11 -8 0 -24z" fill="#7DD3FC" stroke="#38A3D6" stroke-width="2"/>`;
    case 'idea':
      return `<circle cx="412" cy="92" r="30" fill="#FFE066" stroke="#E0A800" stroke-width="4"/><rect x="398" y="118" width="28" height="22" rx="5" fill="#9AA3B2"/><path d="M402 96l10 12l10 -12" stroke="#E0A800" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M412 46v-14M372 60l-10 -10M452 60l10 -10M362 96h-14M462 96h14" stroke="#FFC21A" stroke-width="5" stroke-linecap="round"/>`;
    case 'check':
      return `<circle cx="420" cy="108" r="40" fill="#22A06B"/><path d="M400 108l14 14l26 -28" stroke="#FFFFFF" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'cross':
      return `<circle cx="420" cy="108" r="40" fill="#E5383B"/><path d="M402 90l36 36M438 90l-36 36" stroke="#FFFFFF" stroke-width="10" stroke-linecap="round"/>`;
    case 'clock':
      return `<circle cx="420" cy="108" r="40" fill="#FFFFFF" stroke="#2B2F38" stroke-width="6"/><path d="M420 82v28l18 12" stroke="#E5383B" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M392 62l-14 -12M448 62l14 -12" stroke="#2B2F38" stroke-width="7" stroke-linecap="round"/>`;
    case 'dizzy':
      return (
        Array.from({ length: 5 }, (_, i) =>
          star(
            176 + i * 40,
            62 + (i % 2) * 14,
            12,
            ['#FFD23F', '#FF9D4D', '#FFD23F', '#7B6FF0', '#FFD23F'][i]!,
          ),
        ).join('') +
        `<ellipse cx="256" cy="72" rx="100" ry="22" fill="none" stroke="#B0B6C2" stroke-width="3" stroke-dasharray="6 8"/>`
      );
    case 'snow':
      return Array.from({ length: 12 }, (_, i) => {
        const x = ((i * 113) % 470) + 20;
        const y = ((i * 53) % 190) + 20;
        if (x > 150 && x < 362 && y > 70) return '';
        const r = 8 + (i % 3) * 3;
        return `<path d="M${x - r} ${y}h${2 * r}M${x} ${y - r}v${2 * r}M${x - r * 0.7} ${y - r * 0.7}l${r * 1.4} ${r * 1.4}M${x + r * 0.7} ${y - r * 0.7}l${-r * 1.4} ${r * 1.4}" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="${r + 2}" fill="#7DD3FC" opacity="0.18"/>`;
      }).join('');
    case 'fireworks':
      return (
        burst(92, 96, 44, '#FF4D6D') +
        burst(426, 78, 36, '#FFD23F') +
        burst(452, 200, 24, '#3FB6A8')
      );
    case 'balloons':
      return (
        balloon(70, 150, '#FF4D6D') + balloon(118, 110, '#FFD23F') + balloon(440, 130, '#5B8DEF')
      );
    case 'sun':
      return `${Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        return `<path d="M${n(420 + Math.cos(a) * 44)} ${n(98 + Math.sin(a) * 44)}L${n(420 + Math.cos(a) * 60)} ${n(98 + Math.sin(a) * 60)}" stroke="#FFB020" stroke-width="7" stroke-linecap="round"/>`;
      }).join('')}<circle cx="420" cy="98" r="34" fill="#FFD23F"/>`;
    case 'moon':
      return `<path d="M440 60a46 46 0 1 0 22 80a38 38 0 1 1 -22 -80z" fill="#FFE066"/>${star(366, 76, 10, '#FFE066')}${star(100, 110, 12, '#FFE066')}${star(140, 60, 8, '#FFE066')}`;
    case 'flowers':
      return (
        flower(76, 120, 34, '#FF9DB8', '#FFD23F') +
        flower(440, 100, 28, '#FFD23F', '#F07A2B') +
        flower(456, 190, 18, '#C4B5FD', '#FFFFFF')
      );
    case 'anger':
      return `<g transform="translate(410 104)">${[0, 90, 180, 270].map((a) => `<path d="M8 -26q0 18 18 18" stroke="#E5383B" stroke-width="9" fill="none" stroke-linecap="round" transform="rotate(${a})"/>`).join('')}</g>`;
    case 'rain':
      return `<path d="M364 110q-30 0 -30 -24q0 -22 26 -24q8 -26 38 -24q28 2 32 26q26 2 26 24q0 22 -28 22z" fill="#9AA3B2"/><path d="M362 128l-8 18M392 128l-8 18M422 128l-8 18M376 156l-6 14M408 156l-6 14" stroke="#5BC0FF" stroke-width="5" stroke-linecap="round"/>`;
    case 'boom':
      return `<path d="${starPath(256, 60, 74, 40, 12)}" fill="#FFB020"/><path d="${starPath(256, 60, 48, 26, 12)}" fill="#FFE066"/>${bold(256, 76, 34, '#E5383B', 'BOOM')}`;
    case 'stars':
      return (
        star(86, 110, 22, '#FFD23F') +
        star(430, 90, 18, '#FFD23F') +
        star(448, 180, 11, '#FFB020') +
        star(120, 190, 10, '#FFB020')
      );
  }
}

function starPath(x: number, y: number, R: number, r: number, points = 5) {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 ? r : R;
    d += `${i ? 'L' : 'M'}${n(x + Math.cos(a) * rad)} ${n(y + Math.sin(a) * rad)}`;
  }
  return `${d}Z`;
}
function star(x: number, y: number, R: number, fill: string) {
  return `<path d="${starPath(x, y, R, R * 0.45)}" fill="${fill}"/>`;
}
function bold(x: number, y: number, size: number, fill: string, text: string) {
  return `<text x="${x}" y="${y}" text-anchor="middle" font-family="Roboto, Arial, Helvetica, sans-serif" font-weight="900" font-size="${size}" fill="${fill}" stroke="#FFFFFF" stroke-width="3" paint-order="stroke">${text}</text>`;
}
function flame(x: number, y: number, k: number) {
  return `<g transform="translate(${x} ${y}) scale(${k})"><path d="M0 40q-34 -20 -14 -58q6 18 16 18q-6 -30 18 -48q-4 26 14 40q18 18 -2 44q-14 14 -32 4z" fill="#FF6A00"/><path d="M2 36q-16 -12 -4 -30q4 10 12 10q-2 -14 8 -22q2 14 8 22q8 12 -4 20q-10 6 -20 0z" fill="#FFD23F"/></g>`;
}
function balloon(x: number, y: number, fill: string) {
  return `<path d="M${x} ${y + 40}q-6 30 6 56" stroke="#9AA3B2" stroke-width="2.5" fill="none"/><ellipse cx="${x}" cy="${y}" rx="28" ry="34" fill="${fill}"/><path d="M${x - 5} ${y + 33}l5 8l5 -8z" fill="${fill}"/><ellipse cx="${x - 10}" cy="${y - 12}" rx="6" ry="10" fill="#FFFFFF" opacity="0.45"/>`;
}

// --------------------------------------------------------------------------- festivals

function diya(x: number, y: number) {
  return `<ellipse cx="${x}" cy="${y - 30}" rx="30" ry="34" fill="#FFB020" opacity="0.18"/><path d="M${x} ${y - 52}C${x + 10} ${y - 38} ${x + 9} ${y - 26} ${x} ${y - 22}C${x - 9} ${y - 26} ${x - 10} ${y - 38} ${x} ${y - 52}Z" fill="#FFC93C"/><path d="M${x} ${y - 42}C${x + 5} ${y - 34} ${x + 4} ${y - 27} ${x} ${y - 25}C${x - 4} ${y - 27} ${x - 5} ${y - 34} ${x} ${y - 42}Z" fill="#FF6B1A"/><path d="M${x - 34} ${y - 20}H${x + 34}Q${x + 28} ${y + 8} ${x} ${y + 8}Q${x - 28} ${y + 8} ${x - 34} ${y - 20}Z" fill="#B4532A"/><path d="M${x - 30} ${y - 14}H${x + 30}" stroke="#F2C14E" stroke-width="4"/><circle cx="${x - 14}" cy="${y - 4}" r="3" fill="#F2C14E"/><circle cx="${x}" cy="${y - 2}" r="3" fill="#F2C14E"/><circle cx="${x + 14}" cy="${y - 4}" r="3" fill="#F2C14E"/>`;
}
function marigolds(y: number) {
  return Array.from({ length: 12 }, (_, i) => {
    const x = 22 + i * 43;
    const yy = n(y + Math.sin((i / 11) * Math.PI) * 26);
    return `<circle cx="${x}" cy="${yy}" r="12" fill="${i % 2 ? '#F59E0B' : '#F97316'}"/><circle cx="${x}" cy="${yy}" r="5" fill="#B45309"/>`;
  }).join('');
}
function cloud(x: number, y: number, r: number, c: string) {
  return `<g fill="${c}" opacity="0.55"><circle cx="${x}" cy="${y}" r="${r}"/><circle cx="${x + r * 0.8}" cy="${y + r * 0.3}" r="${r * 0.7}"/><circle cx="${x - r * 0.7}" cy="${y + r * 0.4}" r="${r * 0.6}"/></g>`;
}
function snowflake(x: number, y: number, r: number) {
  return `<g stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.85">${[0, 60, 120]
    .map((a) => {
      const dx = n(Math.cos((a * Math.PI) / 180) * r);
      const dy = n(Math.sin((a * Math.PI) / 180) * r);
      return `<path d="M${n(x - dx)} ${n(y - dy)}L${n(x + dx)} ${n(y + dy)}"/>`;
    })
    .join('')}</g>`;
}
function burst(x: number, y: number, r: number, c: string) {
  return Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return `<path d="M${n(x + Math.cos(a) * r * 0.35)} ${n(y + Math.sin(a) * r * 0.35)}L${n(x + Math.cos(a) * r)} ${n(y + Math.sin(a) * r)}" stroke="${c}" stroke-width="4" stroke-linecap="round"/><circle cx="${n(x + Math.cos(a) * r * 1.12)}" cy="${n(y + Math.sin(a) * r * 1.12)}" r="3.5" fill="${c}"/>`;
  }).join('');
}
function lantern(x: number, y: number, c: string, gold: string) {
  return `<path d="M${x} 0V${y - 30}" stroke="${gold}" stroke-width="3"/><rect x="${x - 14}" y="${y - 34}" width="28" height="8" rx="2" fill="${gold}"/><ellipse cx="${x}" cy="${y}" rx="30" ry="28" fill="${c}"/><path d="M${x - 14} ${y - 26}Q${x - 22} ${y} ${x - 14} ${y + 26}M${x + 14} ${y - 26}Q${x + 22} ${y} ${x + 14} ${y + 26}" stroke="${shade(c, -0.3)}" stroke-width="3" fill="none"/><rect x="${x - 14}" y="${y + 26}" width="28" height="8" rx="2" fill="${gold}"/><path d="M${x} ${y + 34}V${y + 62}M${x - 5} ${y + 36}V${y + 56}M${x + 5} ${y + 36}V${y + 56}" stroke="${gold}" stroke-width="3" stroke-linecap="round"/>`;
}
function fanoos(x: number, y: number) {
  return `<path d="M${x} 0V${y - 34}" stroke="#E8C66A" stroke-width="3"/><path d="M${x - 10} ${y - 34}H${x + 10}L${x + 22} ${y - 14}H${x - 22}Z" fill="#E8C66A"/><path d="M${x - 22} ${y - 14}H${x + 22}L${x + 16} ${y + 28}H${x - 16}Z" fill="#FFE29A" opacity="0.85"/><path d="M${x - 22} ${y - 14}H${x + 22}L${x + 16} ${y + 28}H${x - 16}Z M${x} ${y - 14}V${y + 28}" stroke="#B88A2E" stroke-width="3" fill="none"/><path d="M${x - 16} ${y + 28}H${x + 16}L${x + 8} ${y + 40}H${x - 8}Z" fill="#E8C66A"/>`;
}
function kite(x: number, y: number, c1: string, c2: string, rot: number) {
  return `<g transform="rotate(${rot} ${x} ${y})"><path d="M${x} ${y - 34}L${x + 26} ${y}L${x} ${y + 40}L${x - 26} ${y}Z" fill="${c1}"/><path d="M${x} ${y - 34}L${x + 26} ${y}L${x} ${y}Z M${x} ${y + 40}L${x - 26} ${y}L${x} ${y}Z" fill="${c2}"/><path d="M${x} ${y - 34}V${y + 40}M${x - 26} ${y}H${x + 26}" stroke="#3B2A1A" stroke-width="2"/><path d="M${x} ${y + 40}q12 16 0 30q-12 14 0 28" stroke="${c2}" stroke-width="3" fill="none"/></g>`;
}
function flag(x: number, y: number, w: number) {
  const h = w * 0.66;
  const st = h / 3;
  return `<path d="M${x} ${y - 6}V${n(y + h + 70)}" stroke="#6B4F2A" stroke-width="5" stroke-linecap="round"/><rect x="${x}" y="${y}" width="${w}" height="${n(st)}" fill="#FF9933"/><rect x="${x}" y="${n(y + st)}" width="${w}" height="${n(st)}" fill="#FFFFFF"/><rect x="${x}" y="${n(y + st * 2)}" width="${w}" height="${n(st)}" fill="#138808"/><circle cx="${n(x + w / 2)}" cy="${n(y + h / 2)}" r="${n(st * 0.4)}" fill="none" stroke="#000080" stroke-width="2"/><circle cx="${n(x + w / 2)}" cy="${n(y + h / 2)}" r="2" fill="#000080"/>`;
}
function pumpkin(x: number, y: number) {
  return `<path d="M${x} ${y - 34}q4 -14 14 -16" stroke="#3F6212" stroke-width="6" fill="none" stroke-linecap="round"/><ellipse cx="${x - 16}" cy="${y}" rx="24" ry="32" fill="#EA580C"/><ellipse cx="${x + 16}" cy="${y}" rx="24" ry="32" fill="#EA580C"/><ellipse cx="${x}" cy="${y}" rx="22" ry="34" fill="#F97316"/><path d="M${x - 22} ${y - 8}l8 -10l8 10z M${x + 6} ${y - 8}l8 -10l8 10z" fill="#3B1D0A"/><path d="M${x - 20} ${y + 10}q20 16 40 0l-6 6l-6 -4l-8 6l-8 -6l-6 4z" fill="#3B1D0A"/>`;
}
function bat(x: number, y: number, r: number) {
  return `<path d="M${x} ${y}q${-r * 0.5} ${-r * 0.6} ${-r * 1.4} ${-r * 0.2}q${r * 0.3} ${r * 0.2} ${r * 0.2} ${r * 0.6}q${r * 0.4} ${-r * 0.3} ${r * 0.6} ${r * 0.1}q${r * 0.2} ${r * 0.2} ${r * 0.6} ${-r * 0.1}q${r * 0.2} ${r * 0.2} ${r * 0.6} ${-r * 0.1}q${r * 0.2} ${-r * 0.4} ${r * 0.2} ${-r * 0.6}q${r * 0.3} ${-r * 0.2} ${r * 0.2} ${r * 0.2}" fill="#1F1235"/>`;
}
function flower(x: number, y: number, r: number, petal: string, mid: string) {
  return `${Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2;
    return `<circle cx="${n(x + Math.cos(a) * r * 0.6)}" cy="${n(y + Math.sin(a) * r * 0.6)}" r="${n(r * 0.5)}" fill="${petal}"/>`;
  }).join('')}<circle cx="${x}" cy="${y}" r="${n(r * 0.42)}" fill="${mid}"/>`;
}
const RAINBOW = ['#E40303', '#FF8C00', '#FFED00', '#008026', '#004DFF', '#750787'];

/** Decorations behind the person. */
function festivalBack(s: AvatarSpec, p: string) {
  switch (s.festival) {
    case 'diwali':
      return marigolds(18);
    case 'holi':
      return (
        cloud(70, 90, 46, '#FF4FA3') +
        cloud(450, 80, 40, '#22C55E') +
        cloud(470, 230, 34, '#FACC15') +
        cloud(40, 250, 32, '#3B82F6')
      );
    case 'eid':
      return `<defs><mask id="${p}moon"><rect width="512" height="512" fill="#FFFFFF"/><circle cx="442" cy="78" r="40" fill="#000000"/></mask></defs><circle cx="420" cy="92" r="46" fill="#FDE68A" mask="url(#${p}moon)"/>${sparkle(372, 140, 14, '#FDE68A')}${fanoos(76, 120)}${sparkle(140, 60, 8, '#FFFFFF', 0.8)}`;
    case 'christmas':
      return [
        [60, 70, 16],
        [140, 40, 10],
        [450, 60, 18],
        [380, 140, 10],
        [470, 200, 12],
        [40, 190, 12],
      ]
        .map(([x, y, r]) => snowflake(x!, y!, r!))
        .join('');
    case 'new-year':
      return (
        burst(86, 96, 54, '#FFD23F') +
        burst(430, 80, 44, '#FF4D6D') +
        burst(452, 220, 30, '#3FB6A8') +
        burst(56, 236, 26, '#A78BFA')
      );
    case 'navratri':
      return `<path d="M0 30H512" stroke="#B45309" stroke-width="3"/>${Array.from({ length: 11 }, (_, i) => `<path d="M${10 + i * 48} 30l18 34l18 -34z" fill="${['#DC2626', '#16A34A', '#F59E0B'][i % 3]}"/>`).join('')}`;
    case 'onam':
      return [0, 512]
        .map(
          (cx) =>
            [0, 1, 2, 3]
              .map(
                (i) =>
                  `<circle cx="${cx}" cy="0" r="${120 - i * 26}" fill="${['#F59E0B', '#FDE047', '#EA580C', '#FFFFFF'][i]}" opacity="0.9"/>`,
              )
              .join('') + flower(cx, 0, 30, '#DC2626', '#FDE047'),
        )
        .join('');
    case 'kites':
      return `<path d="M76 92L10 512M432 70L512 300M150 40L0 200" stroke="#FFFFFF" stroke-width="1.5" opacity="0.6"/>${kite(76, 92, '#F43F5E', '#FDE047', -12)}${kite(432, 70, '#2563EB', '#F97316', 14)}${kite(150, 40, '#16A34A', '#FFFFFF', 6)}`;
    case 'tricolour':
      return flag(32, 40, 96) + sparkle(440, 90, 14, '#FF9933') + sparkle(470, 150, 10, '#138808');
    case 'lunar-new-year':
      return (
        lantern(70, 110, '#DC2626', '#FBBF24') +
        lantern(442, 90, '#DC2626', '#FBBF24') +
        lantern(140, 60, '#B91C1C', '#FBBF24')
      );
    case 'halloween':
      return `<circle cx="420" cy="92" r="48" fill="#FEF3C7" opacity="0.9"/>${bat(90, 90, 40)}${bat(420, 170, 26)}${bat(150, 160, 20)}`;
    case 'pride':
      return RAINBOW.map(
        (c, i) =>
          `<path d="M${16 + i * 14} 330A${240 - i * 14} ${240 - i * 14} 0 0 1 ${496 - i * 14} 330" stroke="${c}" stroke-width="14" fill="none" opacity="0.8"/>`,
      ).join('');
    default:
      return '';
  }
}

/** Decorations in front of the person. */
function festivalFront(s: AvatarSpec) {
  switch (s.festival) {
    case 'diwali':
      return (
        diya(54, 486) +
        diya(458, 486) +
        sparkle(110, 420, 9, '#FFD23F') +
        sparkle(404, 410, 9, '#FFD23F')
      );
    case 'holi':
      return (
        [-1, 1]
          .map(
            (side) =>
              `<ellipse cx="${CX + side * 62}" cy="${CY + 44}" rx="20" ry="13" fill="${side < 0 ? '#FF4FA3' : '#22C55E'}" opacity="0.45"/>`,
          )
          .join('') +
        `<circle cx="170" cy="460" r="22" fill="#FACC15" opacity="0.5"/><circle cx="340" cy="440" r="26" fill="#3B82F6" opacity="0.45"/><circle cx="300" cy="490" r="18" fill="#FF4FA3" opacity="0.5"/>`
      );
    case 'christmas':
      return `<path d="M58 500L58 470M18 476L58 380L98 476Z" fill="#166534" stroke="#6B3F1D" stroke-width="0"/><path d="M58 380l-30 60h60z" fill="#15803D"/><rect x="50" y="476" width="16" height="24" fill="#6B3F1D"/>${sparkle(58, 372, 12, '#FACC15')}<circle cx="44" cy="440" r="5" fill="#EF4444"/><circle cx="72" cy="456" r="5" fill="#FACC15"/><circle cx="60" cy="420" r="5" fill="#3B82F6"/><rect x="420" y="444" width="64" height="56" rx="4" fill="#DC2626"/><path d="M452 444V500M420 470H484" stroke="#FACC15" stroke-width="8"/><path d="M452 444q-16 -22 -26 -6q10 10 26 6q16 -22 26 -6q-10 10 -26 6" fill="#FACC15"/>`;
    case 'new-year':
      return Array.from({ length: 14 }, (_, i) => {
        const x = ((i * 71) % 460) + 26;
        const y = 380 + ((i * 29) % 110);
        if (x > 120 && x < 392) return '';
        return `<rect x="${x}" y="${y}" width="12" height="6" rx="2" fill="${['#FF4D6D', '#FFD23F', '#3FB6A8', '#A78BFA'][i % 4]}" transform="rotate(${(i * 47) % 180} ${x} ${y})"/>`;
      }).join('');
    case 'navratri':
      return `<g transform="rotate(-30 450 440)"><rect x="444" y="360" width="12" height="150" rx="6" fill="#DC2626"/><path d="M444 390h12M444 420h12M444 450h12" stroke="#FACC15" stroke-width="6"/></g><g transform="rotate(30 470 440)"><rect x="464" y="360" width="12" height="150" rx="6" fill="#16A34A"/><path d="M464 390h12M464 420h12M464 450h12" stroke="#FACC15" stroke-width="6"/></g>`;
    case 'onam':
      return (
        flower(52, 470, 30, '#F59E0B', '#DC2626') +
        flower(460, 470, 30, '#FDE047', '#EA580C') +
        flower(100, 500, 18, '#FFFFFF', '#F59E0B') +
        flower(412, 500, 18, '#DC2626', '#FDE047')
      );
    case 'tricolour':
      return `<circle cx="330" cy="452" r="20" fill="#FFFFFF" stroke="#D1D5DB" stroke-width="2"/><path d="M312 444h36" stroke="#FF9933" stroke-width="9"/><path d="M312 460h36" stroke="#138808" stroke-width="9"/><circle cx="330" cy="452" r="4" fill="#000080"/>`;
    case 'lunar-new-year':
      return `<rect x="426" y="448" width="52" height="40" rx="4" fill="#DC2626" stroke="#FBBF24" stroke-width="3"/><circle cx="452" cy="468" r="10" fill="none" stroke="#FBBF24" stroke-width="3"/>`;
    case 'halloween':
      return pumpkin(64, 476) + pumpkin(452, 486);
    case 'pride':
      return `<path d="M318 436V488" stroke="#6B7280" stroke-width="3"/>${RAINBOW.map((c, i) => `<rect x="320" y="${436 + i * 5}" width="36" height="5" fill="${c}"/>`).join('')}`;
    default:
      return '';
  }
}

// ------------------------------------------------------------------------------ motion

/**
 * CSS animation for an SVG shown as an image (web). Phones animate the view instead.
 * Always stops under prefers-reduced-motion.
 */
function motion(kind: AvatarAnimation, p: string) {
  if (kind === 'none') return '';
  const fig = `.${p}fig`;
  const k = (name: string, frames: string) => `@keyframes ${p}${name}{${frames}}`;
  const blink = `${k('blink', '0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(0.1)}')}.${p}eyes{transform-origin:256px 228px;animation:${p}blink 4.2s infinite}`;
  const rules: Record<Exclude<AvatarAnimation, 'none'>, string> = {
    idle: `${k('breathe', '0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}')}${fig}{animation:${p}breathe 3.2s ease-in-out infinite}`,
    wave: `${k('wave', '0%,100%{transform:rotate(-4deg)}50%{transform:rotate(7deg)}')}.${p}pose{transform-origin:430px 540px;animation:${p}wave 0.9s ease-in-out infinite}`,
    bounce: `${k('bounce', '0%,100%{transform:translateY(0)}40%{transform:translateY(-18px)}60%{transform:translateY(-14px)}')}${fig}{animation:${p}bounce 1s ease-in-out infinite}`,
    nod: `${k('nod', '0%,40%,100%{transform:translateY(0)}10%,30%{transform:translateY(7px)}20%{transform:translateY(-2px)}')}${fig}{animation:${p}nod 1.6s ease-in-out infinite}`,
    shake: `${k('shake', '0%,50%,100%{transform:translateX(0)}10%,30%{transform:translateX(-9px)}20%,40%{transform:translateX(9px)}')}${fig}{animation:${p}shake 1.6s ease-in-out infinite}`,
    jump: `${k('jump', '0%,100%{transform:translateY(0) scaleY(1)}10%{transform:translateY(0) scaleY(0.96)}45%{transform:translateY(-34px) scaleY(1.02)}80%{transform:translateY(0) scaleY(1)}')}${fig}{transform-origin:256px 512px;animation:${p}jump 1.1s ease-in-out infinite}`,
    sway: `${k('sway', '0%,100%{transform:rotate(-4deg)}50%{transform:rotate(4deg)}')}${fig}{transform-origin:256px 560px;animation:${p}sway 1.4s ease-in-out infinite}`,
    pulse: `${k('pulse', '0%,100%{transform:scale(1)}30%{transform:scale(1.07)}60%{transform:scale(0.98)}')}.${p}pose{transform-origin:256px 420px;animation:${p}pulse 0.8s ease-in-out infinite}`,
  };
  return `<style>${rules[kind]}${blink}@media (prefers-reduced-motion: reduce){*{animation:none!important}}</style>`;
}

// ------------------------------------------------------------------------------ public

export interface AvatarFigure {
  href: string;
  /** Where the face is in the 512 px square, and its size next to the drawn one (1 = the same). */
  face: { x: number; y: number; k: number };
  /** An animated person: this many frames side by side, played in this many seconds. */
  frames?: number;
  seconds?: number;
}

/** The 3D person as SVG. Frames sit next to each other and step past a window of 512 px. */
function figureArt(f: AvatarFigure, p: string, animate: boolean) {
  const frames = Math.max(1, f.frames ?? 1);
  const href = esc(f.href);
  const image = `<image href="${href}" width="${512 * frames}" height="512" preserveAspectRatio="none"/>`;
  if (frames === 1) return image;
  const style = animate
    ? `<style>@keyframes ${p}play{to{transform:translateX(-${512 * frames}px)}}.${p}reel{animation:${p}play ${f.seconds ?? 2}s steps(${frames}) infinite}@media (prefers-reduced-motion: reduce){.${p}reel{animation:none!important}}</style>`
    : '';
  return `${style}<svg width="512" height="512" viewBox="0 0 512 512" overflow="hidden"><g class="${p}reel">${image}</g></svg>`;
}
/** Effects drawn on the face itself, so they follow it. */
const FACE_EFFECTS = new Set<AvatarStickerEffect>(['tears', 'steam', 'sweat', 'dizzy']);

export interface RenderAvatarOptions {
  /** Override the saved expression (mood avatar, stickers, previews). */
  expression?: AvatarExpression;
  /** Override the saved pose. */
  pose?: AvatarPose;
  /** Sticker mode: no background or frame, adds the effect and caption. */
  sticker?: AvatarStickerInfo | null;
  /**
   * false: a sticker without its caption, framed tighter (reaction chips and lists, where the
   * person is drawn small). Default true.
   */
  caption?: boolean;
  /** Only the person, with nothing behind or around them (a figure in a 3D scene). */
  cutout?: boolean;
  /**
   * The 3D person, already drawn (a see-through picture as a data: URL). It takes the place of
   * the drawn one; the background, effects, decorations, caption and frame stay the same.
   */
  figure?: AvatarFigure | null;
  /** Show the nameplate (avatar cards); profile pictures leave it out. */
  nameplate?: boolean;
  /** Prefix for <defs> ids so several avatars can share one document. */
  idPrefix?: string;
  /** Text for <title> (screen readers). */
  title?: string;
  /** Animate (web images). Callers pass 'none' when the person or device turns motion off. */
  animate?: AvatarAnimation;
}

/** The person as drawn art, back to front. Opens a group that the caller closes. */
function drawnPerson(spec: AvatarSpec, expr: AvatarExpression, ps: AvatarPose, p: string) {
  const g = FACE[spec.face];
  const hijab = spec.headwear === 'hijab';
  const fp = facePath(g);
  return [
    `<g class="${p}fig">`,
    `<defs><clipPath id="${p}face"><path d="${fp}"/></clipPath><pattern id="${p}hairTex" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="9" cy="9" r="6" fill="#000000" opacity="0.12"/></pattern></defs>`,
    hijab ? '' : fit(g, hairBack(spec, p)),
    fit(g, headwearBack(spec)),
    // Neck, then body, then the head on top.
    `<path d="M${CX - 34} ${g.chinY - 40}H${CX + 34}V400H${CX - 34}Z" fill="${spec.skin}"/><path d="M${CX - 34} ${g.chinY - 6}Q${CX} ${g.chinY + 28} ${CX + 34} ${g.chinY - 6}V${g.chinY + 18}Q${CX} ${g.chinY + 40} ${CX - 34} ${g.chinY + 18}Z" fill="${shade(spec.skin, -0.14)}" opacity="0.7"/>`,
    body(spec),
    neckwear(spec),
    bagStrap(spec),
    hijab ? '' : ears(spec, g),
    hijab ? '' : earrings(spec, g),
    `<path d="${fp}" fill="${spec.skin}"/>`,
    `<path d="M${CX + g.w - 18} ${CY - 50}Q${CX + g.w + 2} ${CY + 30} ${CX + g.chinHalf + 6} ${g.chinY - 6}" stroke="${shade(spec.skin, -0.1)}" stroke-width="14" fill="none" opacity="0.35" clip-path="url(#${p}face)"/>`,
    faceDetails(spec, expr),
    facialHair(spec, g, p, 'beard'),
    `<g class="${p}eyes">${eyes(spec, expr, p)}</g>`,
    brows(spec, expr),
    nose(spec),
    mouth(spec, expr),
    facialHair(spec, g, p, 'moustache'),
    hijab ? '' : fit(g, hairFront(spec)),
    headphones(spec, g, 'cups'),
    fit(g, headwearFront(spec)),
    headphones(spec, g, 'band'),
    glasses(spec),
    `<g class="${p}pose">${pose(spec, ps)}</g>`,
  ];
}
function placedEffect(kind: AvatarStickerEffect, f: AvatarFigure | null) {
  if (!f || !FACE_EFFECTS.has(kind)) return effect(kind);
  const { x, y, k } = f.face;
  return `<g transform="translate(${n(x)} ${n(y)}) scale(${n(k * 100) / 100}) translate(${-CX} ${-CY})">${effect(kind)}</g>`;
}

/** The avatar as a complete 512×512 SVG document. */
export function renderAvatarSvg(saved: AvatarSpec, o: RenderAvatarOptions = {}): string {
  const p = (o.idPrefix ?? 'av').replace(/[^a-zA-Z0-9_-]/g, '') + '-';
  // A sticker may dress you up for the moment (party hat, festival); the saved avatar is unchanged.
  const spec: AvatarSpec =
    o.sticker && (o.sticker.hat || o.sticker.festival)
      ? {
          ...saved,
          ...(o.sticker.hat
            ? {
                headwear: o.sticker.hat,
                ...(o.sticker.hat === 'santa-hat' ? { headwearColor: '#D62828' } : null),
              }
            : null),
          ...(o.sticker.festival ? { festival: o.sticker.festival } : null),
        }
      : saved;
  const expr = o.sticker?.expression ?? o.expression ?? spec.expression;
  const ps = o.sticker?.pose ?? o.pose ?? spec.pose;
  const parts = [
    o.sticker || o.cutout ? '' : background(spec, p),
    o.sticker || o.cutout ? '' : festivalBack(spec, p),
    // Stickers draw the person a little smaller, fading out at the waist, so props held in
    // front (laptop, cake, popcorn) and the caption underneath both have room.
    o.sticker
      ? `<defs><linearGradient id="${p}fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0.78" stop-color="#FFFFFF"/><stop offset="0.97" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient><mask id="${p}fm" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="url(#${p}fade)"/></mask></defs><g mask="url(#${p}fm)"><g transform="translate(36 6) scale(0.86)${o.sticker.tilt ? ` rotate(${o.sticker.tilt} 256 300)` : ''}">`
      : '',
    ...(o.figure
      ? [`<g>`, figureArt(o.figure, p, !!o.animate && o.animate !== 'none')]
      : drawnPerson(spec, expr, ps, p)),
    '</g>',
    o.sticker ? '</g></g>' : '',
    o.sticker
      ? o.sticker.festival
        ? `<g transform="translate(36 6) scale(0.86)">${festivalFront(spec)}</g>`
        : ''
      : festivalFront(spec),
    o.sticker || o.cutout ? '' : lighting(spec, p),
    o.sticker ? placedEffect(o.sticker.effect, o.figure ?? null) : '',
    o.sticker || o.cutout ? '' : frame(spec, p),
  ];
  if (o.nameplate && spec.nameplate && !o.sticker) {
    const t = esc(spec.nameplate);
    const w = Math.min(380, 60 + spec.nameplate.length * 15);
    parts.push(
      `<rect x="${256 - w / 2}" y="440" width="${w}" height="44" rx="22" fill="#0B0B0F" opacity="0.72"/><text x="256" y="470" text-anchor="middle" font-family="Roboto, Arial, Helvetica, sans-serif" font-weight="700" font-size="24" fill="#FFFFFF">${t}</text>`,
    );
  }
  const captioned = !!o.sticker && o.caption !== false;
  if (captioned) {
    const t = esc(o.sticker!.caption);
    const text = (extra: string) =>
      `<text x="256" y="492" text-anchor="middle" font-family="Roboto, Arial, Helvetica, sans-serif" font-weight="800" letter-spacing="1" font-size="${captionSize(o.sticker!.caption)}" ${extra}>${t}</text>`;
    parts.push(
      text('fill="none" stroke="#0B0B0F" stroke-width="8" stroke-linejoin="round"'),
      text('fill="#FFFFFF"'),
    );
  }
  const title = o.title ? `<title>${esc(o.title)}</title>` : '';
  // A 3D person moves by itself, frame by frame.
  const style = o.animate && !o.figure ? motion(o.animate, p) : '';
  // Without a caption the bottom of a sticker is empty: frame the person and the effect.
  const box = o.sticker && !captioned ? '56 20 400 400' : '0 0 512 512';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="512" height="512">${title}${style}<defs><clipPath id="${p}all"><rect width="512" height="512"/></clipPath></defs><g clip-path="url(#${p}all)">${parts.join('')}</g></svg>`;
}

/** Long captions shrink so they stay inside the 512 px sticker. */
export function captionSize(caption: string) {
  return Math.max(28, Math.min(50, Math.floor(860 / Math.max(1, [...caption].length))));
}

/** As a data: URL for <img src>. */
export function avatarDataUrl(spec: AvatarSpec, o: RenderAvatarOptions = {}) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderAvatarSvg(spec, o))}`;
}
