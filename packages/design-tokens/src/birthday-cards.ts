import { contrastRatio, mix, pickForeground, withAlpha } from './color.js';

/**
 * Birthday cards from the greeting studio (docs/celebrations.md): original SVG art, drawn the
 * same on web (<img> data URL, or a canvas for a PNG to share) and mobile (SvgXml). The
 * template ids and colour sets live in @sampledge/contracts (CARD_TEMPLATES); this only draws.
 * Moving effects (confetti, rising balloons) are added on top by the apps, so the SVG stays
 * a still picture that can be shared anywhere.
 */
export interface BirthdayCardInput {
  /** Built-in artwork: premium, professional, fun, animated, elegant, colorful, corporate. */
  base: string;
  /** Background, second background and accent colours. */
  colors: readonly [string, string, string];
  title: string;
  to: string | null;
  message: string;
  from: string | null;
  stickers?: readonly string[];
  /** An image URL to show in a round frame (the optional photo). */
  photoHref?: string | null;
  /** Corporate cards: "From all of us at …". */
  organizationName?: string | null;
  /** A seed so confetti sits in the same place every time the card is drawn. */
  seed?: string;
}

export const BIRTHDAY_CARD = { width: 600, height: 800 } as const;

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
const hash = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

/** Splits text into lines of about `max` characters (words kept whole), at most `lines`. */
export function wrapText(text: string, max: number, lines: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= max) cur += ' ' + w;
    else {
      out.push(cur);
      cur = w;
    }
    if (out.length === lines) break;
  }
  if (cur && out.length < lines) out.push(cur);
  const used = out.join(' ').length;
  if (used < text.replace(/\s+/g, ' ').trim().length && out.length) {
    const last = out[out.length - 1]!;
    out[out.length - 1] = `${last.slice(0, Math.max(0, max - 1)).replace(/[\s,.;:]+$/, '')}…`;
  }
  return out;
}

const star4 = (x: number, y: number, r: number, fill: string, o = 1) =>
  `<path d="M${x} ${y - r}Q${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y}Q${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r}Q${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y}Q${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r}Z" fill="${fill}" opacity="${o}"/>`;

function confetti(
  r: () => number,
  colours: string[],
  n: number,
  area: [number, number, number, number],
) {
  const [x0, y0, w, h] = area;
  let out = '';
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * w;
    const y = y0 + r() * h;
    const c = colours[i % colours.length];
    const rot = Math.round(r() * 180);
    out +=
      r() > 0.45
        ? `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(8 + r() * 6).toFixed(1)}" height="${(4 + r() * 3).toFixed(1)}" rx="1.5" fill="${c}" transform="rotate(${rot} ${x.toFixed(1)} ${y.toFixed(1)})"/>`
        : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(2.5 + r() * 3.5).toFixed(1)}" fill="${c}"/>`;
  }
  return out;
}

function balloon(x: number, y: number, s: number, fill: string, shine: string) {
  return `<g><path d="M${x} ${y + 60 * s}q${-8 * s} ${30 * s} ${4 * s} ${60 * s}t${-2 * s} ${50 * s}" stroke="${withAlpha(shine, 0.55)}" stroke-width="1.6" fill="none"/><ellipse cx="${x}" cy="${y}" rx="${34 * s}" ry="${42 * s}" fill="${fill}"/><path d="M${x - 5 * s} ${y + 41 * s}l${5 * s} ${-6 * s} ${5 * s} ${6 * s}z" fill="${fill}"/><ellipse cx="${x - 12 * s}" cy="${y - 16 * s}" rx="${7 * s}" ry="${12 * s}" fill="${shine}" opacity=".45" transform="rotate(-25 ${x - 12 * s} ${y - 16 * s})"/></g>`;
}

/** A layered cake with candles. */
function cake(
  cx: number,
  top: number,
  w: number,
  tiers: string[],
  icing: string,
  flame: string,
  plate: string,
) {
  const h1 = w * 0.32;
  const w2 = w * 0.72;
  const h2 = w * 0.26;
  const y2 = top + w * 0.2;
  const y1 = y2 + h2;
  const drips = (x: number, y: number, ww: number) => {
    let d = `M${x} ${y}h${ww}v${w * 0.05}`;
    const n = 7;
    for (let i = n; i > 0; i--) {
      const step = ww / n;
      d += `q${-step / 4} ${w * 0.06} ${-step / 2} 0q${-step / 4} ${-w * 0.03} ${-step / 2} 0`;
    }
    return `<path d="${d}z" fill="${icing}"/>`;
  };
  let candles = '';
  const count = 3;
  for (let i = 0; i < count; i++) {
    const x = cx - w2 / 2 + (w2 / (count + 1)) * (i + 1);
    candles += `<rect x="${x - 4}" y="${y2 - w * 0.17}" width="8" height="${w * 0.17}" rx="3" fill="${i % 2 ? tiers[1] : tiers[0]}" stroke="${icing}" stroke-width="1.5"/><path d="M${x} ${y2 - w * 0.17 - 22}c7 8 7 14 0 18c-7-4-7-10 0-18z" fill="${flame}"/><circle cx="${x}" cy="${y2 - w * 0.17 - 10}" r="12" fill="${flame}" opacity=".18"/>`;
  }
  return `<g>${candles}<ellipse cx="${cx}" cy="${y1 + h1 + 6}" rx="${w * 0.62}" ry="${w * 0.07}" fill="${plate}"/><rect x="${cx - w / 2}" y="${y1}" width="${w}" height="${h1}" rx="10" fill="${tiers[0]}"/>${drips(cx - w / 2, y1, w)}<rect x="${cx - w2 / 2}" y="${y2}" width="${w2}" height="${h2}" rx="8" fill="${tiers[1]}"/>${drips(cx - w2 / 2, y2, w2)}${[0.2, 0.4, 0.6, 0.8].map((f) => `<circle cx="${cx - w / 2 + w * f}" cy="${y1 + h1 * 0.62}" r="4" fill="${icing}" opacity=".9"/>`).join('')}</g>`;
}

function hat(x: number, y: number, s: number, a: string, b: string, rot: number) {
  return `<g transform="rotate(${rot} ${x} ${y})"><path d="M${x} ${y - 46 * s}L${x + 22 * s} ${y}H${x - 22 * s}Z" fill="${a}"/><path d="M${x - 11 * s} ${y - 23 * s}L${x + 11 * s} ${y - 23 * s}" stroke="${b}" stroke-width="${5 * s}"/><circle cx="${x}" cy="${y - 48 * s}" r="${7 * s}" fill="${b}"/></g>`;
}

/** The card as an SVG document (600 × 800). */
export function birthdayCardSvg(c: BirthdayCardInput): string {
  const [bg, bg2, accent] = c.colors;
  const r = rng(hash(c.seed ?? `${c.base}:${c.title}:${c.to ?? ''}`));
  const W = BIRTHDAY_CARD.width;
  const H = BIRTHDAY_CARD.height;
  const mid = mix(bg, bg2, 0.5);
  const fg = pickForeground(mid, '#ffffff', '#1f2937');
  const muted = withAlpha(fg, 0.78);
  const accentText = contrastRatio(accent, mid) >= 3 ? accent : fg;
  const serif = c.base === 'elegant' || c.base === 'premium';
  const titleFont = serif
    ? "Georgia, 'Playfair Display', 'Times New Roman', serif"
    : "'Poppins', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
  const bodyFont = "'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
  const bright = ['#ff5d8f', '#ffc93c', '#5ee7b0', '#6aa9ff', '#b388ff', '#ff8a5b'];

  let defs = `<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${bg2}"/></linearGradient><radialGradient id="glow" cx=".5" cy=".3" r=".55"><stop offset="0" stop-color="${withAlpha(accent, 0.45)}"/><stop offset="1" stop-color="${withAlpha(accent, 0)}"/></radialGradient><clipPath id="photo"><circle cx="300" cy="235" r="105"/></clipPath>`;
  let back = `<rect width="${W}" height="${H}" rx="28" fill="url(#bg)"/>`;
  let front = '';
  const motifTop = 120;

  switch (c.base) {
    case 'premium': {
      back += `<rect width="${W}" height="${H}" rx="28" fill="url(#glow)"/>`;
      for (let i = 0; i < 26; i++)
        back += star4(30 + r() * 540, 30 + r() * 330, 3 + r() * 7, accent, 0.35 + r() * 0.6);
      back += `<rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="20" fill="none" stroke="${accent}" stroke-width="2"/><rect x="28" y="28" width="${W - 56}" height="${H - 56}" rx="14" fill="none" stroke="${withAlpha(accent, 0.45)}" stroke-width="1"/>`;
      break;
    }
    case 'professional': {
      back += `<path d="M0 0H${W}V170Q300 230 0 170Z" fill="${accent}" opacity=".95"/><path d="M0 0H${W}V120Q300 190 0 120Z" fill="${mix(accent, '#ffffff', 0.2)}" opacity=".5"/>`;
      for (let i = 0; i < 8; i++)
        back += `<circle cx="${40 + i * 75}" cy="${40 + (i % 2) * 30}" r="${3 + (i % 3)}" fill="#ffffff" opacity=".5"/>`;
      back += `<rect x="24" y="${H - 30}" width="${W - 48}" height="4" rx="2" fill="${accent}" opacity=".7"/>`;
      break;
    }
    case 'fun': {
      back += confetti(r, bright, 70, [10, 10, 580, 760]);
      back +=
        hat(90, 120, 1.2, accent, bright[1]!, -18) + hat(510, 110, 1.1, bright[0]!, bright[3]!, 16);
      front +=
        balloon(70, 620, 0.9, bright[3]!, '#ffffff') + balloon(530, 600, 1, bright[0]!, '#ffffff');
      break;
    }
    case 'animated': {
      back += `<rect width="${W}" height="${H}" rx="28" fill="url(#glow)"/>`;
      for (let i = 0; i < 16; i++)
        back += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H).toFixed(0)}" r="${(12 + r() * 46).toFixed(0)}" fill="#ffffff" opacity="${(0.05 + r() * 0.12).toFixed(2)}"/>`;
      back += confetti(r, ['#ffffff', accent, bright[1]!], 40, [10, 10, 580, 360]);
      front +=
        balloon(80, 140, 0.95, accent, '#ffffff') + balloon(520, 130, 0.9, bright[1]!, '#ffffff');
      break;
    }
    case 'elegant': {
      const line = withAlpha(accent, 0.75);
      back += `<rect x="26" y="26" width="${W - 52}" height="${H - 52}" rx="6" fill="none" stroke="${line}" stroke-width="1.5"/>`;
      const corner = (x: number, y: number, sx: number, sy: number) =>
        `<path d="M${x} ${y + 60 * sy}C${x} ${y + 20 * sy} ${x + 20 * sx} ${y} ${x + 60 * sx} ${y}M${x + 14 * sx} ${y + 46 * sy}c${10 * sx}-${4 * sy} ${18 * sx}-${16 * sy} ${18 * sx}-${30 * sy}" fill="none" stroke="${line}" stroke-width="1.5"/><circle cx="${x + 64 * sx}" cy="${y}" r="3" fill="${accent}"/><circle cx="${x}" cy="${y + 64 * sy}" r="3" fill="${accent}"/>`;
      back +=
        corner(44, 44, 1, 1) +
        corner(W - 44, 44, -1, 1) +
        corner(44, H - 44, 1, -1) +
        corner(W - 44, H - 44, -1, -1);
      break;
    }
    case 'colorful': {
      for (let i = 0; i < 6; i++) {
        const y = 40 + i * 22;
        back += `<path d="M-10 ${y}Q150 ${y + 40} 300 ${y}T610 ${y}" stroke="${bright[i % bright.length]}" stroke-width="7" fill="none" opacity=".85" stroke-linecap="round"/>`;
      }
      back += confetti(r, bright, 80, [10, 180, 580, 600]);
      break;
    }
    case 'corporate': {
      back += `<path d="M0 ${H - 170}L${W} ${H - 260}V${H}H0Z" fill="${withAlpha(accent, 0.12)}"/><path d="M${W - 220} 0L${W} 0V220Z" fill="${withAlpha(accent, 0.18)}"/><path d="M0 0H160L0 160Z" fill="${withAlpha(accent, 0.1)}"/>`;
      for (let i = 0; i < 18; i++)
        back += star4(40 + r() * 520, 30 + r() * 300, 2 + r() * 5, accent, 0.25 + r() * 0.5);
      break;
    }
    default:
      back += confetti(r, bright, 50, [10, 10, 580, 760]);
  }

  // The centre: a photo in a round frame, or the cake.
  let motif = '';
  if (c.photoHref) {
    motif = `<circle cx="300" cy="235" r="114" fill="${withAlpha(accent, 0.35)}"/><circle cx="300" cy="235" r="109" fill="${accent}"/><image href="${esc(c.photoHref)}" x="195" y="130" width="210" height="210" preserveAspectRatio="xMidYMid slice" clip-path="url(#photo)"/>`;
    motif += `<g transform="translate(380 285) scale(.42)">${cake(100, 0, 170, [accent, mix(accent, '#ffffff', 0.45)], '#ffffff', '#ffb347', withAlpha('#000000', 0.15))}</g>`;
  } else {
    const tierA =
      c.base === 'elegant' || c.base === 'professional' ? accent : mix(accent, bright[0]!, 0.25);
    motif = cake(
      300,
      motifTop,
      220,
      [tierA, mix(tierA, '#ffffff', 0.5)],
      c.base === 'premium' ? '#f6e7b0' : '#ffffff',
      '#ffb347',
      withAlpha('#000000', 0.12),
    );
  }

  // Text.
  const titleY = 420;
  const titleSize = c.title.length > 18 ? 46 : 56;
  let text = `<text x="300" y="${titleY}" text-anchor="middle" font-family="${titleFont}" font-size="${titleSize}" font-weight="${serif ? 600 : 800}" fill="${serif ? accentText : fg}" letter-spacing="${serif ? 1 : 0}">${esc(c.title)}</text>`;
  let y = titleY + 48;
  if (c.to) {
    text += `<text x="300" y="${y}" text-anchor="middle" font-family="${bodyFont}" font-size="24" font-weight="600" fill="${accentText}">Dear ${esc(c.to)},</text>`;
    y += 40;
  } else y += 8;
  for (const line of wrapText(c.message, 40, 5)) {
    text += `<text x="300" y="${y}" text-anchor="middle" font-family="${bodyFont}" font-size="21" fill="${muted}">${esc(line)}</text>`;
    y += 31;
  }
  const stickers = (c.stickers ?? []).slice(0, 6);
  if (stickers.length) {
    y += 14;
    const gap = 50;
    const start = 300 - ((stickers.length - 1) * gap) / 2;
    stickers.forEach((s, i) => {
      text += `<text x="${start + i * gap}" y="${y + 12}" text-anchor="middle" font-size="36">${esc(s)}</text>`;
    });
    y += 34;
  }
  const sign = c.from
    ? c.base === 'corporate' && c.organizationName
      ? `From ${c.from} and all of us at ${c.organizationName}`
      : `With love, ${c.from}`
    : c.base === 'corporate' && c.organizationName
      ? `From all of us at ${c.organizationName}`
      : '';
  if (sign)
    text += `<text x="300" y="${Math.max(y + 34, 735)}" text-anchor="middle" font-family="${titleFont}" font-style="italic" font-size="20" fill="${accentText}">— ${esc(sign.length > 54 ? `${sign.slice(0, 53)}…` : sign)}</text>`;

  defs += '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs}</defs>${back}${motif}${front}${text}</svg>`;
}

/** The look of a birthday takeover theme: gradient and colours for the banner and cards. */
export function birthdayThemeLook(colors: readonly [string, string, string]) {
  const [a, b, c] = colors;
  return {
    gradient: `linear-gradient(135deg, ${a} 0%, ${b} 55%, ${c} 100%)`,
    stops: [a, b, c] as const,
    fg: pickForeground(mix(a, b, 0.5), '#ffffff', '#1f2937'),
    glow: withAlpha(c, 0.45),
    confetti: [a, b, c, '#ffffff', mix(a, c, 0.5)],
  };
}
