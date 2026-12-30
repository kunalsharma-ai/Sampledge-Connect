import { LOOK_PALETTES, type LookPaletteId } from '@sampledge/contracts';

// Original banner artwork, drawn in code. p = [deep, mid, light]. Every scene is 1200 x 400.
const rnd = (s: any) => () => {
  s = (s * 16807) % 2147483647;
  return s / 2147483647;
};
let N = 0;
const hill = (r: any, y: any, h: any, n: any, o = 0) => {
  let d = `M0 400V${y}`,
    w = 1200 / n;
  for (let i = 0; i < n; i++) {
    const a = y - h * (0.4 + r() * 0.6);
    d += `Q${(i + 0.25) * w} ${a} ${(i + 0.5) * w} ${y - h * r() * 0.5}T${(i + 1) * w} ${y - h * r() * 0.4}`;
  }
  return d + 'V400Z';
};
const peak = (r: any, y: any, h: any, n: any) => {
  let d = `M0 400V${y}`,
    w = 1200 / n;
  for (let i = 0; i < n; i++)
    d += `L${(i + 0.3 + r() * 0.4) * w} ${y - h * (0.45 + r() * 0.55)}L${(i + 1) * w} ${y - h * r() * 0.35}`;
  return d + 'V400Z';
};
const stars = (r: any, n: any, y = 260, c = '#fff') =>
  Array.from(
    { length: n },
    () =>
      `<circle cx="${(r() * 1200) | 0}" cy="${(r() * y) | 0}" r="${(0.7 + r() * 1.9).toFixed(1)}" fill="${c}" opacity="${(0.35 + r() * 0.65).toFixed(2)}"/>`,
  ).join('');
const S: any = {
  peaks: [
    'Quiet peaks',
    'Nature',
    (p: any, r: any) =>
      `<circle cx="860" cy="130" r="58" fill="#fff" opacity=".85"/><path d="${peak(r, 300, 190, 7)}" fill="${p[1]}" opacity=".45"/><path d="${peak(r, 335, 190, 5)}" fill="${p[1]}" opacity=".8"/><path d="${peak(r, 372, 150, 6)}" fill="${p[0]}"/><path d="${hill(r, 392, 34, 7)}" fill="#0b1030" opacity=".45"/>`,
  ],
  beach: [
    'Palm beach',
    'Nature',
    (p: any, r: any) =>
      `<circle cx="620" cy="210" r="86" fill="#fff3c4"/><rect y="215" width="1200" height="110" fill="${p[1]}"/><g fill="#fff" opacity=".55">${Array.from({ length: 16 }, (_, i) => `<rect x="${620 - 120 + r() * 170}" y="${224 + i * 6}" width="${30 + r() * 80}" height="2.6" rx="1.3"/>`).join('')}</g><path d="M0 320Q300 285 640 330T1200 305V400H0Z" fill="#ffe3a8"/><path d="M0 330Q300 295 640 340T1200 315" stroke="#fff" stroke-width="7" fill="none" opacity=".8"/>${[
        [130, 1],
        [1080, -1],
        [1010, -0.7],
      ]
        .map(
          ([x, m]: any) =>
            `<g transform="translate(${x} 390) scale(${m} ${Math.abs(m)})"><path d="M-8 0Q0-110 44-196L56-192Q18-100 12 0Z" fill="${p[0]}"/>${[-150, -115, -70, -30, 8, 40].map((a) => `<path d="M0 0Q46-34 112-6Q54-12 0 0Z" transform="translate(50 -194) rotate(${a})" fill="${p[0]}"/>`).join('')}</g>`,
        )
        .join('')}`,
  ],
  forest: [
    'Misty forest',
    'Nature',
    (p: any, r: any) =>
      [0, 1, 2]
        .map(
          (k) =>
            `<g fill="${[p[1], p[0], '#0a1a2a'][k]}" opacity="${[0.45, 0.75, 0.95][k]}">${Array.from(
              { length: 22 - k * 5 },
              (_, i) => {
                const x = i * (1200 / (21 - k * 5)) + r() * 26,
                  h = 110 + k * 52 + r() * 60,
                  y = 330 + k * 36;
                return `<path d="M${x} ${y - h}L${x + h * 0.2} ${y - h * 0.55}H${x + h * 0.1}L${x + h * 0.27} ${y - h * 0.18}H${x + h * 0.12}L${x + h * 0.32} ${y + 80}H${x - h * 0.32}L${x - h * 0.12} ${y - h * 0.18}H${x - h * 0.27}L${x - h * 0.1} ${y - h * 0.55}H${x - h * 0.2}Z"/>`;
              },
            ).join(
              '',
            )}</g><rect y="${270 + k * 40}" width="1200" height="60" fill="#fff" opacity="${0.14 - k * 0.04}"/>`,
        )
        .join(''),
  ],
  aurora: [
    'Northern lights',
    'Nature',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#07102e"/>${stars(r, 90)}${[0, 1, 2].map((k) => `<path d="M${-60 + k * 160} ${70 + k * 24}Q${300 + k * 60} ${-10 + k * 60} ${620 + k * 40} ${120 + k * 10}T1260 ${40 + k * 34}V${230 + k * 14}Q900 ${270 + k * 10} 620 ${290 - k * 20}T${-60} ${250}Z" fill="url(#G${k})"/>`).join('')}<path d="${peak(r, 372, 120, 8)}" fill="#050a20"/>`,
    (p: any) =>
      [0, 1, 2]
        .map(
          (k) =>
            `<linearGradient id="G${k}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${p[k == 1 ? 1 : 2]}" stop-opacity=".75"/><stop offset="1" stop-color="${p[1]}" stop-opacity="0"/></linearGradient>`,
        )
        .join(''),
  ],
  sakura: [
    'Blossom road',
    'Anime & cartoon',
    (p: any, r: any) =>
      `<circle cx="840" cy="150" r="92" fill="#fff" opacity=".8"/><path d="M420 330L600 70L780 330Z" fill="${p[1]}" opacity=".6"/><path d="M546 148L600 70L654 148L630 138L612 156L590 136L570 154Z" fill="#fff"/><path d="${hill(r, 340, 40, 4)}" fill="${p[1]}"/><path d="M0 372Q600 336 1200 372V400H0Z" fill="${p[0]}"/>${[
        [60, 1],
        [1140, -1],
      ]
        .map(
          ([x, m]: any) =>
            `<g transform="translate(${x} 400) scale(${m} 1)"><path d="M-22 0Q0-120-10-240L14-250Q26-190 90-226L96-216Q40-176 30-100Q26-50 34 0Z" fill="#4a2744"/>${Array.from({ length: 18 }, () => `<circle cx="${-60 + r() * 250}" cy="${-320 + r() * 150}" r="${28 + r() * 26}" fill="${r() > 0.5 ? '#ffb7d3' : '#ff93bd'}"/>`).join('')}</g>`,
        )
        .join(
          '',
        )}<g fill="#ffd3e4">${Array.from({ length: 40 }, () => `<ellipse cx="${r() * 1200}" cy="${r() * 380}" rx="6" ry="3.4" transform="rotate(${r() * 90} 600 200)"/>`).join('')}</g>`,
  ],
  sky: [
    'Summer sky',
    'Anime & cartoon',
    (p: any, r: any) =>
      `${[0, 1, 2].map((k) => `<g fill="#fff" opacity="${[0.55, 0.8, 1][k]}">${Array.from({ length: 16 }, (_, i) => `<circle cx="${(k == 1 ? 640 : k == 2 ? 60 : 0) + i * (k == 0 ? 80 : 36)}" cy="${270 + k * 34 - Math.sin((i / 16) * 3.14) * (50 + k * 46)}" r="${36 + r() * 40}"/>`).join('')}</g>`).join('')}<path d="M0 372H1200V400H0Z" fill="#3fae6a"/><path d="${hill(r, 378, 20, 9)}" fill="#54c97e"/><path d="M900 60q14-12 26 0q14-12 26 0M980 100q10-9 20 0q10-9 20 0" stroke="${p[0]}" stroke-width="4" fill="none"/>`,
  ],
  isles: [
    'Floating isles',
    'Anime & cartoon',
    (p: any, r: any) =>
      `${stars(r, 30, 160)}<g fill="#fff" opacity=".45">${Array.from({ length: 14 }, () => `<ellipse cx="${r() * 1200}" cy="${310 + r() * 90}" rx="${90 + r() * 90}" ry="${20 + r() * 18}"/>`).join('')}</g>${[
        [260, 230, 1],
        [640, 170, 1.5],
        [1000, 250, 0.9],
      ]
        .map(
          ([x, y, s]: any) =>
            `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-100 0Q-70 60-20 110Q0 130 14 100Q70 60 100 0Z" fill="${p[0]}"/><path d="M-106 0Q-60-22 0-20Q70-22 106 0Q60 18 0 14Q-60 18-106 0Z" fill="#6fdc8c"/>${s > 1 ? `<path d="M-34-18V-70H-20V-92L-10-108L0-92V-70H10V-100L22-120L34-100V-18Z" fill="#fff"/><path d="M-22-92L-10-112L2-92ZM8-100L22-124L36-100Z" fill="#ff7a9c"/><rect x="-10" y="-40" width="12" height="22" rx="6" fill="${p[0]}"/>` : `<path d="M-10-18v-24h8v24z" fill="#6b3f2a"/><circle cx="-6" cy="-54" r="24" fill="#43bd71"/><circle cx="12" cy="-44" r="16" fill="#59d186"/>`}<path d="M60 8Q66 60 60 110" stroke="#dff6ff" stroke-width="8" fill="none" opacity=".8"/></g>`,
        )
        .join('')}`,
  ],
  speed: [
    'Power burst',
    'Anime & cartoon',
    (p: any, r: any) =>
      `<g fill="#fff">${Array.from({ length: 70 }, (_, i) => {
        const a = (i / 70) * 6.283 + r() * 0.06,
          w = 0.012 + r() * 0.02,
          R = 1000,
          q = 120 + r() * 70;
        return `<path d="M${600 + Math.cos(a) * q * 1.5} ${200 + Math.sin(a) * q * 0.7}L${600 + Math.cos(a - w) * R} ${200 + Math.sin(a - w) * R}L${600 + Math.cos(a + w) * R} ${200 + Math.sin(a + w) * R}Z" opacity="${0.25 + r() * 0.5}"/>`;
      }).join(
        '',
      )}</g><path d="M640 20L520 214H600L548 384L716 172H626L700 20Z" fill="#ffe04a" stroke="#fff" stroke-width="7" stroke-linejoin="round"/>`,
  ],
  lux: [
    'Silk gold',
    'Premium',
    (p: any, r: any) =>
      `${[0, 1, 2, 3, 4].map((k) => `<path d="M-20 ${260 + k * 34}Q300 ${40 + k * 52} 620 ${230 + k * 22}T1220 ${90 + k * 48}V400H-20Z" fill="${k % 2 ? p[0] : p[1]}" opacity="${0.5 + k * 0.1}"/><path d="M-20 ${260 + k * 34}Q300 ${40 + k * 52} 620 ${230 + k * 22}T1220 ${90 + k * 48}" stroke="${p[2]}" stroke-width="${2.6 - k * 0.4}" fill="none"/>`).join('')}`,
  ],
  glass: [
    'Soft glass',
    'Premium',
    (p: any, r: any) =>
      `${[
        [250, 120, 170],
        [560, 320, 210],
        [900, 90, 190],
        [1100, 330, 150],
      ]
        .map(([x, y, q]: any, i) => `<circle cx="${x}" cy="${y}" r="${q}" fill="url(#G${i % 2})"/>`)
        .join(
          '',
        )}<g fill="#fff" fill-opacity=".16" stroke="#fff" stroke-opacity=".6" stroke-width="2"><rect x="330" y="70" width="230" height="260" rx="34" transform="rotate(-9 440 200)"/><rect x="560" y="60" width="230" height="270" rx="34" transform="rotate(7 680 200)"/></g>`,
    (p: any) =>
      [0, 1]
        .map(
          (k) =>
            `<radialGradient id="G${k}" cx=".3" cy=".25"><stop stop-color="#fff" stop-opacity=".9"/><stop offset=".45" stop-color="${p[2 - k]}"/><stop offset="1" stop-color="${p[0]}"/></radialGradient>`,
        )
        .join(''),
  ],
  geo: [
    'Paper geometry',
    'Premium',
    (p: any, r: any) =>
      Array.from({ length: 12 * 4 }, (_, i) => {
        const x = (i % 12) * 100,
          y = ((i / 12) | 0) * 100,
          c = [p[0], p[1], p[2], '#fff'][(r() * 4) | 0],
          t = (r() * 4) | 0;
        return (
          `<rect x="${x}" y="${y}" width="100" height="100" fill="${[p[0], p[1], p[2]][(r() * 3) | 0]}"/>` +
          [
            `<path d="M${x} ${y}h100l-100 100z" fill="${c}"/>`,
            `<circle cx="${x + 50}" cy="${y + 50}" r="34" fill="${c}"/>`,
            `<path d="M${x} ${y + 100}a100 100 0 0 1 100-100v100z" fill="${c}"/>`,
            `<path d="M${x} ${y + 50}a50 50 0 0 1 100 0z" fill="${c}"/>`,
          ][t]
        );
      }).join(''),
  ],
  orbs: [
    '3D spheres',
    'Premium',
    (p: any, r: any) =>
      Array.from({ length: 18 }, () => [r() * 1200, r() * 400, 20 + r() * 70])
        .sort((a: any, b: any) => a[2] - b[2])
        .map(
          ([x, y, q]: any) =>
            `<ellipse cx="${x + q * 0.3}" cy="${y + q * 1.05}" rx="${q * 0.8}" ry="${q * 0.16}" fill="#0b0620" opacity=".22"/><circle cx="${x}" cy="${y}" r="${q}" fill="url(#G0)"/>`,
        )
        .join(''),
    (p: any) =>
      `<radialGradient id="G0" cx=".32" cy=".26"><stop stop-color="#fff"/><stop offset=".3" stop-color="${p[2]}"/><stop offset=".72" stop-color="${p[1]}"/><stop offset="1" stop-color="${p[0]}"/></radialGradient>`,
  ],
  minimal: [
    'Calm lines',
    'Premium',
    (p: any, r: any) =>
      `<g fill="none" stroke="#fff" stroke-width="2" opacity=".6">${Array.from({ length: 15 }, (_, k) => `<path d="M-10 ${150 + k * 17}Q300 ${70 + k * 24} 600 ${190 + k * 12}T1210 ${120 + k * 20}"/>`).join('')}</g>`,
  ],
  biz: [
    'Skyline',
    'Professional',
    (p: any, r: any) =>
      [0, 1]
        .map((k) => {
          let x = -10,
            d = '';
          while (x < 1200) {
            const w = 44 + r() * 56,
              h = 80 + r() * (k ? 150 : 220);
            d += `<rect x="${x}" y="${400 - h}" width="${w}" height="${h}" fill="${k ? p[0] : p[1]}" opacity="${k ? 1 : 0.55}"/>`;
            if (k)
              for (let a = x + 10; a < x + w - 12; a += 15)
                for (let b = 400 - h + 14; b < 390; b += 20)
                  if (r() > 0.45)
                    d += `<rect x="${a}" y="${b}" width="7" height="9" fill="#ffe6a3" opacity=".9"/>`;
            x += w + (k ? 8 : 0);
          }
          return d;
        })
        .join(''),
  ],
  chart: [
    'Rising numbers',
    'Professional',
    (p: any, r: any) => {
      const v = Array.from({ length: 17 }, (_, i) => 330 - i * 13 - r() * 46);
      return `<g stroke="#fff" opacity=".2">${[80, 160, 240, 320].map((y) => `<path d="M0 ${y}H1200"/>`).join('')}</g>${v.map((y, i) => `<rect x="${i * 72 + 6}" y="${y + 40}" width="42" height="400" rx="9" fill="#fff" opacity=".2"/>`).join('')}<path d="M${v.map((y, i) => `${i * 72 + 27} ${y}`).join('L')}" stroke="${p[2]}" stroke-width="7" fill="none" stroke-linejoin="round"/>${v.map((y, i) => (i % 2 ? '' : `<circle cx="${i * 72 + 27}" cy="${y}" r="9" fill="#fff"/>`)).join('')}`;
    },
  ],
  circuit: [
    'Circuit',
    'Professional',
    (p: any, r: any) =>
      `<g fill="none" stroke="${p[2]}" stroke-width="3.4" opacity=".75">${Array.from(
        { length: 30 },
        () => {
          let x = (r() * 1200) | 0,
            y = (r() * 400) | 0,
            d = `M${x} ${y}`;
          for (let i = 0; i < 3; i++) {
            x += 40 + r() * 110;
            d += `H${x | 0}`;
            const q = ((r() * 5 - 2) | 0) * 22;
            y += q;
            d += `l${Math.abs(q)} ${q}`;
            x += Math.abs(q);
          }
          return `<path d="${d}"/><circle cx="${x}" cy="${y}" r="6" fill="${p[0]}"/>`;
        },
      ).join(
        '',
      )}</g><g transform="translate(600 200)"><rect x="-64" y="-64" width="128" height="128" rx="20" fill="${p[0]}" stroke="${p[2]}" stroke-width="5"/><rect x="-32" y="-32" width="64" height="64" rx="10" fill="${p[2]}"/></g>`,
  ],
  lab: [
    'Research',
    'Professional',
    (p: any, r: any) => {
      const n = Array.from({ length: 22 }, () => [r() * 1200, r() * 400]);
      return (
        n
          .map((a: any, i) =>
            n
              .slice(i + 1)
              .filter((b: any) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 230)
              .map((b) => `<path d="M${a}L${b}" stroke="#fff" stroke-width="3" opacity=".4"/>`)
              .join(''),
          )
          .join('') +
        n
          .map((a) => `<circle cx="${a[0]}" cy="${a[1]}" r="${12 + r() * 22}" fill="url(#G0)"/>`)
          .join('')
      );
    },
    (p: any) =>
      `<radialGradient id="G0" cx=".32" cy=".26"><stop stop-color="#fff"/><stop offset=".4" stop-color="${p[2]}"/><stop offset="1" stop-color="${p[1]}"/></radialGradient>`,
  ],
  neon: [
    'Neon grid',
    'Gaming & space',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#0d0630"/>${stars(r, 60, 200)}<circle cx="600" cy="230" r="140" fill="url(#G0)"/><g fill="#0d0630">${[0, 1, 2, 3, 4].map((k) => `<rect x="440" y="${190 + k * 16}" width="320" height="${3 + k * 1.6}"/>`).join('')}</g><rect y="250" width="1200" height="150" fill="#12083e"/><g stroke="${p[2]}" stroke-width="2.4">${Array.from({ length: 31 }, (_, i) => `<path d="M${600 + (i - 15) * 22} 250L${600 + (i - 15) * 150} 400"/>`).join('')}${[250, 258, 270, 287, 310, 342, 384].map((y) => `<path d="M0 ${y}H1200"/>`).join('')}</g>`,
    (p: any) =>
      `<linearGradient id="G0" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffd84a"/><stop offset="1" stop-color="${p[1]}"/></linearGradient>`,
  ],
  cyber: [
    'Cyber city',
    'Gaming & space',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#120a36"/><circle cx="880" cy="140" r="90" fill="${p[1]}" opacity=".6"/>${[
        0, 1, 2,
      ]
        .map((k) => {
          let x = -20,
            d = '';
          while (x < 1200) {
            const w = 50 + r() * 80,
              h = 110 + r() * 230 - k * 30;
            d += `<rect x="${x}" y="${400 - h}" width="${w}" height="${h}" fill="${['#2a1a6a', '#1d1250', '#0d0729'][k]}"/>`;
            if (k)
              for (let i = 0; i < 3; i++)
                if (r() > 0.35) {
                  const c = [p[2], p[1], '#ff4fa3', '#38e6ff'][(r() * 4) | 0];
                  d +=
                    r() > 0.5
                      ? `<rect x="${x + 8}" y="${400 - h + 16 + i * 36}" width="${w - 16}" height="5" rx="2.5" fill="${c}"/>`
                      : `<rect x="${x + 10 + i * 12}" y="${400 - h + 22}" width="5" height="${50 + r() * 50}" rx="2.5" fill="${c}"/>`;
                }
            x += w + 6;
          }
          return d;
        })
        .join('')}`,
  ],
  space: [
    'Deep space',
    'Gaming & space',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#0a0726"/><ellipse cx="360" cy="180" rx="430" ry="170" fill="url(#G0)"/>${stars(r, 150, 400)}<g transform="translate(850 190)"><circle r="104" fill="url(#G1)"/><ellipse rx="186" ry="38" transform="rotate(-18)" fill="none" stroke="${p[2]}" stroke-width="13" opacity=".9"/><path d="M-104 0A104 104 0 0 1 104 0Q0 44-104 0Z" transform="rotate(-18)" fill="url(#G1)"/></g><circle cx="190" cy="310" r="34" fill="url(#G1)"/>`,
    (p: any) =>
      `<radialGradient id="G0"><stop stop-color="${p[1]}" stop-opacity=".85"/><stop offset="1" stop-color="${p[0]}" stop-opacity="0"/></radialGradient><radialGradient id="G1" gradientUnits="objectBoundingBox" cx=".3" cy=".25"><stop stop-color="${p[2]}"/><stop offset=".6" stop-color="${p[1]}"/><stop offset="1" stop-color="${p[0]}"/></radialGradient>`,
  ],
  quest: [
    'Quest map',
    'Gaming & space',
    (p: any, r: any) =>
      `<path d="${hill(r, 250, 110, 4)}" fill="${p[1]}" opacity=".7"/><path d="${hill(r, 320, 90, 4)}" fill="${p[1]}"/><path d="${hill(r, 380, 60, 5)}" fill="${p[0]}"/><path d="M60 360Q240 270 400 330T720 280T1010 210" stroke="#fff" stroke-width="8" stroke-dasharray="2 20" stroke-linecap="round" fill="none"/><g transform="translate(1010 200)"><path d="M0 0V-104" stroke="#fff" stroke-width="8" stroke-linecap="round"/><path d="M4-102H92L70-76L92-50H4Z" fill="#ffd23f"/></g><g transform="translate(400 326)"><rect x="-34" y="-34" width="68" height="44" rx="6" fill="#b5652a"/><path d="M-34-34Q0-68 34-34Z" fill="#d98439"/><rect x="-8" y="-36" width="16" height="20" rx="4" fill="#ffd23f"/></g>`,
  ],
  diwali: [
    'Diwali lights',
    'Festivals',
    (p: any, r: any) =>
      `${stars(r, 60, 240, '#ffe08a')}${[
        [200, 90],
        [600, 60],
        [1000, 100],
      ]
        .map(
          ([x, y]: any) =>
            `<g transform="translate(${x} ${y})" stroke-linecap="round">${Array.from({ length: 18 }, (_, i) => `<path d="M0-18V-52" transform="rotate(${i * 20})" stroke="${i % 2 ? '#ffd257' : p[2]}" stroke-width="4.4"/>`).join('')}</g>`,
        )
        .join(
          '',
        )}${Array.from({ length: 9 }, (_, i) => `<g transform="translate(${66 + i * 134} 352)"><circle cy="-42" r="46" fill="#ffb52e" opacity=".22"/><path d="M0-74Q19-44 0-28Q-19-44 0-74Z" fill="#ffd84a"/><path d="M0-58Q9-42 0-32Q-9-42 0-58Z" fill="#fff"/><path d="M-46-28Q0-8 46-28Q38 14 0 14Q-38 14-46-28Z" fill="#c9502a"/><path d="M-46-28Q0-8 46-28Q0-36-46-28Z" fill="#ff8b45"/><path d="M-28-8L-14 2L0-7L14 2L28-8" stroke="#ffd257" stroke-width="3.6" fill="none"/></g>`).join('')}`,
  ],
  holi: [
    'Holi colours',
    'Festivals',
    (p: any, r: any) =>
      Array.from({ length: 44 }, () => {
        const c = ['#ff3d8b', '#ffcf2e', '#23c4b8', '#7a4bff', '#ff7a2e', '#39c767'][(r() * 6) | 0],
          x = r() * 1200,
          y = r() * 400,
          q = 20 + r() * 78;
        return `<g fill="${c}" opacity=".86"><circle cx="${x}" cy="${y}" r="${q}"/>${Array.from(
          { length: 7 },
          () => {
            const a = r() * 6.28;
            return `<circle cx="${x + Math.cos(a) * q * 1.35}" cy="${y + Math.sin(a) * q * 1.35}" r="${q * (0.08 + r() * 0.17)}"/>`;
          },
        ).join('')}</g>`;
      }).join(''),
  ],
  newyear: [
    'New Year',
    'Festivals',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#0c1038"/>${stars(r, 70)}${[
        [190, 130, 90],
        [470, 80, 64],
        [760, 140, 104],
        [1040, 86, 74],
      ]
        .map(
          ([x, y, q]: any, k) =>
            `<g transform="translate(${x} ${y})" stroke="${['#ffd257', '#ff5fa2', '#4fe0ff', p[2]][k]}" stroke-width="4" stroke-linecap="round">${Array.from({ length: 20 }, (_, i) => `<path d="M0 ${-q * 0.35}V${-q * (0.8 + (i % 2) * 0.25)}" transform="rotate(${i * 18})"/>`).join('')}</g>`,
        )
        .join('')}${(() => {
        let x = 0,
          d = '';
        while (x < 1200) {
          const w = 40 + r() * 60;
          d += `<rect x="${x}" y="${400 - 50 - r() * 90}" width="${w}" height="200" fill="#070a24"/>`;
          x += w;
        }
        return d;
      })()}`,
  ],
  bday: [
    'Birthday',
    'Festivals',
    (p: any, r: any) =>
      `${Array.from({ length: 60 }, () => `<rect x="${r() * 1200}" y="${r() * 400}" width="13" height="6" rx="2" transform="rotate(${r() * 180} ${r() * 1200} ${r() * 400})" fill="${['#fff', '#ffd84a', '#ff6fae', '#4fe0ff'][(r() * 4) | 0]}"/>`).join('')}${[
        [90, 170, '#ff5f8f'],
        [180, 110, '#ffd23f'],
        [270, 180, '#38c6ff'],
        [930, 170, '#8f6bff'],
        [1020, 105, '#ff8b45'],
        [1110, 175, '#3ddc97'],
      ]
        .map(
          ([x, y, c]: any) =>
            `<path d="M${x} ${y + 64}Q${x + 16} ${y + 130} ${x - 4} 400" stroke="#fff" stroke-width="3" fill="none"/><ellipse cx="${x}" cy="${y}" rx="48" ry="60" fill="${c}"/><ellipse cx="${x - 16}" cy="${y - 22}" rx="10" ry="17" fill="#fff" opacity=".55"/><path d="M${x - 7} ${y + 68}L${x} ${y + 58}L${x + 7} ${y + 68}Z" fill="${c}"/>`,
        )
        .join('')}`,
  ],
  waves: [
    'Ocean waves',
    'Nature',
    (p: any, r: any) =>
      `<circle cx="930" cy="120" r="54" fill="#fff" opacity=".85"/>${[0, 1, 2, 3, 4].map((k) => `<path d="M-40 ${190 + k * 44}${Array.from({ length: 9 }, () => `q${40 + r() * 20} ${-34 + r() * 16} 80 0t80 0`).join('')}V420H-40Z" fill="${k % 2 ? p[1] : p[0]}" opacity="${0.4 + k * 0.14}"/>`).join('')}`,
  ],
  dunes: [
    'Desert dunes',
    'Nature',
    (p: any, r: any) =>
      `<circle cx="300" cy="140" r="64" fill="#fff" opacity=".8"/>${[0, 1, 2]
        .map((k) => {
          const y = 230 + k * 52;
          return `<path d="M0 ${y + 30}C260 ${y - 90 + r() * 40} 420 ${y + 70} 640 ${y}S1010 ${y - 80 + r() * 40} 1200 ${y + 20}V400H0Z" fill="${[p[2], p[1], p[0]][k]}"/><path d="M640 ${y}C820 ${y - 50} 1010 ${y - 60} 1200 ${y + 20}V400H860Q700 ${y + 90} 640 ${y}Z" fill="#160a35" opacity=".13"/>`;
        })
        .join('')}`,
  ],
  snow: [
    'First snow',
    'Nature',
    (p: any, r: any) =>
      `<path d="${peak(r, 300, 170, 6)}" fill="${p[1]}" opacity=".6"/><path d="${hill(r, 330, 60, 4)}" fill="#fff" opacity=".75"/><path d="${hill(r, 376, 40, 5)}" fill="#fff"/>${Array.from(
        { length: 11 },
        (_, i) => {
          const x = 40 + i * 112 + r() * 40,
            y = 350 + r() * 26,
            h = 60 + r() * 50;
          return `<path d="M${x} ${y - h}l${h * 0.34} ${h}h${-h * 0.68}Z" fill="${p[0]}"/><path d="M${x} ${y - h}l${h * 0.13} ${h * 0.38}q${-h * 0.13} ${-h * 0.1} ${-h * 0.26} 0Z" fill="#fff"/>`;
        },
      ).join('')}${stars(r, 90, 380)}`,
  ],
  rain: [
    'City rain',
    'Anime & cartoon',
    (p: any, r: any) =>
      `${Array.from({ length: 15 }, (_, i) => {
        const h = 90 + r() * 190;
        return `<rect x="${i * 82 - 10}" y="${320 - h}" width="${60 + r() * 30}" height="${h}" fill="${p[0]}" opacity="${0.45 + r() * 0.5}"/>`;
      }).join(
        '',
      )}<rect y="318" width="1200" height="82" fill="${p[0]}"/><g fill="${p[2]}" opacity=".35">${Array.from({ length: 24 }, () => `<rect x="${r() * 1200}" y="${326 + r() * 60}" width="${40 + r() * 90}" height="3" rx="1.5"/>`).join('')}</g><g stroke="#fff" stroke-width="2" opacity=".4">${Array.from(
        { length: 90 },
        () => {
          const x = r() * 1240,
            y = r() * 360;
          return `<path d="M${x} ${y}l-9 30"/>`;
        },
      ).join(
        '',
      )}</g><g transform="translate(860 352)"><path d="M-78-66Q-70-136 0-140Q70-136 78-66Q58-82 39-66Q20-82 0-66Q-20-82-39-66Q-58-82-78-66Z" fill="#ff5f6d"/><path d="M0-140V-10q0 14 14 10" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/></g>`,
  ],
  comic: [
    'Comic dots',
    'Anime & cartoon',
    (p: any) =>
      `<g fill="${p[2]}">${Array.from({ length: 400 }, (_, i) => {
        const x = (i % 40) * 31 + (((i / 40) | 0) % 2) * 15,
          y = ((i / 40) | 0) * 42;
        return `<circle cx="${x}" cy="${y}" r="${(1 + (x / 1200) * 13).toFixed(1)}"/>`;
      }).join(
        '',
      )}</g><path d="M0 0H520L400 400H0Z" fill="${p[0]}"/><path d="M520 0H560L440 400H400Z" fill="#fff"/><path d="M880 74l28 58 62-24-22 62 60 30-62 24 20 64-60-28-32 58-24-62-64 18 30-58-58-34 66-16-18-64 58 34Z" fill="#ffe04a" stroke="#fff" stroke-width="8" stroke-linejoin="round"/>`,
  ],
  marble: [
    'Marble',
    'Premium',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#fbf9f6"/>${Array.from({ length: 16 }, (_, i) => {
        const y = r() * 460 - 40,
          x = r() * 260;
        return `<path d="M${-60 + x} ${y}C${240 + r() * 120} ${y + r() * 190 - 90} ${620 + r() * 120} ${y + r() * 230 - 120} 1260 ${y + r() * 240 - 90}" stroke="${i % 4 ? p[i % 3] : '#d8a838'}" stroke-width="${(0.8 + r() * (i % 4 ? 16 : 3)).toFixed(1)}" opacity="${i % 4 ? 0.13 + r() * 0.16 : 0.9}" fill="none"/>`;
      }).join('')}`,
  ],
  bokeh: [
    'City lights',
    'Premium',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#0d0a26"/>${Array.from({ length: 60 }, () => {
        const q = 12 + r() * 52;
        return `<circle cx="${r() * 1200}" cy="${120 + r() * 280}" r="${q}" fill="${[p[2], p[1], '#ffd257', '#ffffff'][(r() * 4) | 0]}" opacity="${(0.1 + r() * 0.35).toFixed(2)}" stroke="#fff" stroke-opacity=".3"/>`;
      }).join('')}`,
  ],
  water: [
    'Watercolour',
    'Premium',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#fffdf8"/>${Array.from({ length: 26 }, (_, i) => {
        const x = r() * 1200,
          y = r() * 400,
          q = 70 + r() * 130;
        return `<path d="M${x + q} ${y}Q${x + q * (0.8 + r() * 0.4)} ${y + q} ${x} ${y + q * 0.9}T${x - q} ${y}T${x} ${y - q * (0.6 + r() * 0.4)}T${x + q} ${y}Z" fill="${p[i % 3]}" opacity="${(0.12 + r() * 0.2).toFixed(2)}"/>`;
      }).join('')}`,
  ],
  hex: [
    'Hexagons',
    'Professional',
    (p: any, r: any) =>
      Array.from({ length: 84 }, (_, i) => {
        const row = (i / 14) | 0,
          x = (i % 14) * 92 + (row % 2) * 46,
          y = row * 80;
        return `<path d="M${x} ${y - 50}l44 25v50l-44 25-44-25v-50Z" fill="${p[(r() * 3) | 0]}" opacity="${(0.25 + r() * 0.6).toFixed(2)}"/>`;
      }).join(''),
  ],
  desk: [
    'Work desk',
    'Professional',
    (p: any) =>
      `<rect y="300" width="1200" height="100" fill="${p[0]}"/><rect y="296" width="1200" height="10" fill="${p[2]}" opacity=".7"/><g transform="translate(860 296)"><rect x="-128" y="-168" width="256" height="156" rx="14" fill="#141a38"/><rect x="-116" y="-156" width="232" height="132" rx="6" fill="${p[1]}"/><path d="M-100-50l44-40 34 22 52-54 66 40" stroke="#fff" stroke-width="7" fill="none" stroke-linejoin="round" stroke-linecap="round"/><path d="M-170-12H170l-16 14h-308Z" fill="#cfd6ea"/></g><g transform="translate(610 296)"><path d="M-26-52H26L20 0H-20Z" fill="#fff"/><path d="M26-44q24 2 18 20t-22 12" stroke="#fff" stroke-width="7" fill="none"/></g><g transform="translate(1090 296)"><path d="M-28-46H28L20 0H-20Z" fill="#ff9d5c"/>${[-60, -30, 0, 30, 60].map((a) => `<path d="M0-44Q-18-90 0-130Q18-90 0-44Z" fill="#3ddc97" transform="rotate(${a} 0 -44)"/>`).join('')}</g>`,
  ],
  arcade: [
    'Arcade',
    'Gaming & space',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#120a3a"/>${stars(r, 60, 240)}${Array.from({ length: 30 }, (_, i) => `<rect x="${i * 40}" y="360" width="38" height="38" fill="${i % 2 ? p[0] : p[1]}"/>`).join('')}${[
        [220, 220, 4],
        [560, 150, 5],
        [900, 230, 3],
      ]
        .map(([x, y, n]: any) =>
          Array.from(
            { length: n },
            (_, i) =>
              `<rect x="${x + i * 40}" y="${y}" width="38" height="38" rx="4" fill="${i % 2 ? '#ffb52e' : p[2]}"/><rect x="${x + i * 40 + 6}" y="${y + 6}" width="12" height="8" fill="#fff" opacity=".6"/>`,
          ).join(''),
        )
        .join(
          '',
        )}${[300, 660, 960, 420].map((x, i) => `<g transform="translate(${x} ${i == 1 ? 110 : i == 3 ? 320 : 180})"><circle r="17" fill="#ffd23f" stroke="#c98a0a" stroke-width="4"/><path d="M0-8V8" stroke="#c98a0a" stroke-width="5"/></g>`).join('')}`,
  ],
  rocket: [
    'Lift-off',
    'Gaming & space',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#0b0a2c"/>${stars(r, 120, 400)}<path d="M-20 420Q260 300 560 360T1220 330V420Z" fill="${p[0]}"/><path d="M700 210Q500 300 250 410L330 420Q560 330 716 232Z" fill="#fff" opacity=".35"/><g transform="translate(790 160) rotate(58)"><path d="M0-110Q46-56 36 40H-36Q-46-56 0-110Z" fill="#fff"/><path d="M0-110Q24-82 32-46H-32Q-24-82 0-110Z" fill="#ff5f6d"/><circle cy="-14" r="16" fill="${p[1]}" stroke="${p[0]}" stroke-width="6"/><path d="M-36 0L-66 50L-34 40ZM36 0L66 50L34 40Z" fill="#ff5f6d"/><path d="M-20 42H20Q16 90 0 112Q-16 90-20 42Z" fill="#ffb52e"/></g>`,
  ],
  lanterns: [
    'Sky lanterns',
    'Festivals',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#1a0f3c"/>${stars(r, 60)}${Array.from(
        { length: 26 },
        () => [r() * 1200, r() * 360, 0.35 + r() * 0.9],
      )
        .sort((a: any, b: any) => a[2] - b[2])
        .map(
          ([x, y, q]: any) =>
            `<g transform="translate(${x} ${y}) scale(${q})"><circle r="70" fill="#ffb52e" opacity=".14"/><path d="M-26-34Q0-46 26-34L18 32H-18Z" fill="#ffb03a"/><path d="M-10-34Q0-42 10-34L7 32H-7Z" fill="#ffe39a"/><path d="M-18 32H18V38H-18Z" fill="#b2481c"/></g>`,
        )
        .join('')}<path d="${hill(r, 390, 40, 6)}" fill="${p[0]}"/>`,
  ],
  rangoli: [
    'Rangoli',
    'Festivals',
    (p: any) =>
      `<rect width="1200" height="400" fill="${p[0]}"/>${[
        [600, 200, 1],
        [60, 370, 0.8],
        [1140, 370, 0.8],
        [60, 20, 0.6],
        [1140, 20, 0.6],
      ]
        .map(
          ([x, y, k]: any) =>
            `<g transform="translate(${x} ${y}) scale(${k})">${[
              [180, 16, '#ff5f8f'],
              [140, 16, '#ffd23f'],
              [104, 12, '#2ed0b0'],
              [68, 8, '#fff3d6'],
            ]
              .map(([q, n, c]: any) =>
                Array.from(
                  { length: n },
                  (_, i) =>
                    `<path d="M0 ${-q * 0.35}Q${q * 0.2} ${-q * 0.72} 0 ${-q}Q${-q * 0.2} ${-q * 0.72} 0 ${-q * 0.35}Z" fill="${c}" stroke="#fff" stroke-width="2" transform="rotate(${(i * 360) / n})"/>`,
                ).join(''),
              )
              .join('')}<circle r="22" fill="#ff7a2e" stroke="#fff" stroke-width="4"/></g>`,
        )
        .join('')}`,
  ],
  eid: [
    'Crescent night',
    'Festivals',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#0c1a3c"/>${stars(r, 80)}<path d="M900 60a92 92 0 1 0 74 150a74 74 0 1 1-74-150Z" fill="#ffe08a"/><g fill="${p[0]}"><rect y="330" width="1200" height="70"/>${[
        [180, 1],
        [420, 1.4],
        [660, 1],
      ]
        .map(
          ([x, k]: any) =>
            `<path d="M${x - 70 * k} 334V${300 - 30 * k}Q${x - 66 * k} ${230 - 30 * k} ${x} ${190 - 40 * k}Q${x + 66 * k} ${230 - 30 * k} ${x + 70 * k} ${300 - 30 * k}V334Z"/>`,
        )
        .join(
          '',
        )}${[70, 300, 545, 770].map((x) => `<path d="M${x - 10} 334V190L${x} 158L${x + 10} 190V334Z"/>`).join('')}</g>${[120, 330, 1080].map((x) => `<path d="M${x} 0V70" stroke="#ffe08a" stroke-width="3"/><path d="M${x} 66l20 18-8 40h-24l-8-40Z" fill="#ffb52e"/>`).join('')}`,
  ],
  xmas: [
    'Winter lights',
    'Festivals',
    (p: any, r: any) =>
      `<rect width="1200" height="400" fill="#0d2440"/>${stars(r, 110, 390)}<path d="${hill(r, 370, 40, 4)}" fill="#fff"/>${[
        [930, 1.2],
        [1080, 0.8],
        [180, 0.9],
      ]
        .map(
          ([x, k]: any) =>
            `<g transform="translate(${x} 372) scale(${k})"><rect x="-9" y="-20" width="18" height="24" fill="#6b3f2a"/>${[0, 1, 2].map((i) => `<path d="M0 ${-210 + i * 44}L${50 + i * 18} ${-104 + i * 42}H${-50 - i * 18}Z" fill="${['#2fae74', '#26935f', '#1d7a4e'][i]}"/>`).join('')}${Array.from({ length: 12 }, (_, i) => `<circle cx="${(i % 4) * 26 - 38 + ((i / 4) | 0) * 2}" cy="${-116 + ((i / 4) | 0) * 40}" r="6" fill="${['#ff5f6d', '#ffd23f', '#5fd0ff'][i % 3]}"/>`).join('')}<path d="M0-236l7 16 17 2-13 12 4 17-15-9-15 9 4-17-13-12 17-2Z" fill="#ffd23f"/></g>`,
        )
        .join(
          '',
        )}<path d="M0 26Q150 96 300 26T600 26T900 26T1200 26" stroke="${p[2]}" stroke-width="3" fill="none"/>${Array.from({ length: 24 }, (_, i) => `<circle cx="${25 + i * 50}" cy="${34 + Math.abs(Math.sin(((25 + i * 50) / 300) * Math.PI)) * 30}" r="8" fill="${['#ff5f6d', '#ffd23f', '#5fd0ff', '#5fe39a'][i % 4]}"/>`).join('')}`,
  ],
};
const DEF: any = {
  peaks: 'violet',
  beach: 'coral',
  forest: 'teal',
  aurora: 'teal',
  sakura: 'pink',
  sky: 'blue',
  isles: 'violet',
  speed: 'coral',
  lux: 'sand',
  glass: 'pink',
  geo: 'coral',
  orbs: 'violet',
  minimal: 'teal',
  biz: 'navy',
  chart: 'blue',
  circuit: 'teal',
  lab: 'green',
  neon: 'pink',
  cyber: 'violet',
  space: 'violet',
  quest: 'green',
  diwali: 'rose',
  holi: 'amber',
  newyear: 'navy',
  bday: 'pink',
  waves: 'blue',
  dunes: 'amber',
  snow: 'blue',
  rain: 'navy',
  comic: 'coral',
  marble: 'sand',
  bokeh: 'violet',
  water: 'teal',
  hex: 'blue',
  desk: 'violet',
  arcade: 'teal',
  rocket: 'violet',
  lanterns: 'rose',
  rangoli: 'pink',
  eid: 'navy',
  xmas: 'green',
};
/** One banner as SVG markup. */
export const scene = (id: string, pal?: LookPaletteId | null): string => {
  const s = S[id],
    p = LOOK_PALETTES[(pal || DEF[id]) as LookPaletteId],
    k = 's' + N++ + '_',
    r = rnd(id.length * 977 + id.charCodeAt(0) * 131 + id.charCodeAt(1));
  const light = ['peaks', 'beach', 'forest', 'sky', 'sakura', 'waves', 'dunes', 'snow'].includes(
    id,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="GB" x1="0" y1="0" x2="${light ? 0 : 1}" y2="1"><stop stop-color="${light ? p[1] : p[0]}"/><stop offset="1" stop-color="${light ? p[2] : p[1]}"/></linearGradient>${s[3] ? s[3](p) : ''}</defs><rect width="1200" height="400" fill="url(#GB)"/>${s[2](p, r)}</svg>`.replace(
    /G([0-9B])(?=["')])/g,
    k + '$1',
  );
};

export const SCENES = Object.entries(S as Record<string, [string, string]>).map(([id, x]) => ({
  id,
  name: x[0],
  category: x[1],
  palette: DEF[id] as LookPaletteId,
}));
