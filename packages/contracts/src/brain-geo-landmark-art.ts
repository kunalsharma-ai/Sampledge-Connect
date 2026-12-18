/**
 * Original flat illustrations of the Landmark Finder landmarks, drawn for SampConnect (no photos,
 * nothing to license). Apps only: the rules never import this file. Each is a whole SVG
 * (viewBox 0 0 240 160) that web renders as an <img> data URI and the phone through SvgXml.
 */

type Sky = 'day' | 'dusk' | 'night' | 'desert' | 'dawn';
const SKIES: Record<Sky, [string, string]> = {
  day: ['#7DD3FC', '#E0F2FE'],
  dusk: ['#F97316', '#FDE68A'],
  night: ['#1E1B4B', '#6366F1'],
  desert: ['#FCD34D', '#FEF3C7'],
  dawn: ['#F9A8D4', '#BAE6FD'],
};

function frame(id: string, sky: Sky, ground: string, body: string): string {
  const [a, b] = SKIES[sky];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 160"><defs><linearGradient id="s-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="240" height="160" fill="url(#s-${id})"/>${body}<rect y="138" width="240" height="22" fill="${ground}"/></svg>`;
}

const sun = (x: number, y: number, r = 14, c = '#FDE047') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity=".9"/>`;
const cloud = (x: number, y: number) =>
  `<g fill="#fff" opacity=".85"><ellipse cx="${x}" cy="${y}" rx="16" ry="6"/><ellipse cx="${x + 10}" cy="${y - 4}" rx="10" ry="6"/></g>`;
const water = (y: number, c = '#0EA5E9') =>
  `<rect y="${y}" width="240" height="${160 - y}" fill="${c}"/><path d="M0 ${y + 6} q10 -4 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0" stroke="#fff" stroke-opacity=".4" fill="none"/>`;

export const GEO_LANDMARK_ART: Readonly<Record<string, string>> = {
  eiffel: frame(
    'eiffel',
    'dawn',
    '#65A30D',
    `${cloud(40, 30)}${cloud(185, 22)}
    <path d="M120 14 L124 40 L130 72 L138 104 L156 138 L140 138 Q120 112 100 138 L84 138 L102 104 L110 72 L116 40 Z" fill="#78350F"/>
    <rect x="104" y="70" width="32" height="5" fill="#92400E"/><rect x="96" y="102" width="48" height="6" fill="#92400E"/>
    <path d="M110 76 L130 76 L128 100 L112 100 Z" fill="#B45309" opacity=".5"/><rect x="118" y="6" width="4" height="10" fill="#78350F"/>`,
  ),
  taj: frame(
    'taj',
    'dawn',
    '#F1F5F9',
    `${water(140, '#7DD3FC')}
    <rect x="60" y="92" width="120" height="46" fill="#F8FAFC" stroke="#CBD5E1"/>
    <path d="M92 92 Q92 52 120 46 Q148 52 148 92 Z" fill="#F8FAFC" stroke="#CBD5E1"/><rect x="119" y="34" width="2" height="14" fill="#CBD5E1"/>
    <path d="M108 138 L108 110 Q120 96 132 110 L132 138 Z" fill="#CBD5E1"/>
    ${[38, 196].map((x) => `<rect x="${x}" y="62" width="6" height="76" fill="#F8FAFC" stroke="#CBD5E1"/><circle cx="${x + 3}" cy="60" r="5" fill="#F8FAFC" stroke="#CBD5E1"/>`).join('')}
    ${[70, 158].map((x) => `<path d="M${x} 92 Q${x} 78 ${x + 6} 76 Q${x + 12} 78 ${x + 12} 92 Z" fill="#F8FAFC" stroke="#CBD5E1"/>`).join('')}`,
  ),
  giza: frame(
    'giza',
    'desert',
    '#D97706',
    `${sun(196, 34, 16, '#F59E0B')}
    <path d="M20 138 L78 58 L136 138 Z" fill="#D4A15A"/><path d="M78 58 L136 138 L104 138 Z" fill="#B7813F"/>
    <path d="M110 138 L158 74 L206 138 Z" fill="#D4A15A"/><path d="M158 74 L206 138 L180 138 Z" fill="#B7813F"/>
    <path d="M190 138 L214 108 L238 138 Z" fill="#D4A15A"/>`,
  ),
  liberty: frame(
    'liberty',
    'day',
    '#1E3A8A',
    `${water(128, '#0369A1')}
    <path d="M104 128 L104 112 L136 112 L136 128 Z" fill="#64748B"/><path d="M110 112 L112 70 L128 70 L130 112 Z" fill="#14B8A6"/>
    <circle cx="120" cy="62" r="8" fill="#14B8A6"/><path d="M110 56 L104 48 M114 53 L112 44 M120 52 L120 42 M126 53 L128 44 M130 56 L136 48" stroke="#14B8A6" stroke-width="3"/>
    <path d="M126 72 L136 40" stroke="#14B8A6" stroke-width="6" stroke-linecap="round"/><path d="M136 40 L132 28 L140 28 Z" fill="#FBBF24"/>
    <rect x="108" y="78" width="8" height="12" fill="#0F766E"/>`,
  ),
  greatwall: frame(
    'greatwall',
    'day',
    '#4D7C0F',
    `${cloud(60, 26)}
    <path d="M0 120 L40 80 L80 104 L130 60 L180 94 L240 70 L240 138 L0 138 Z" fill="#65A30D"/>
    <path d="M0 114 L40 74 L80 98 L130 54 L180 88 L240 64" stroke="#A8A29E" stroke-width="10" fill="none" stroke-linejoin="round"/>
    <path d="M0 108 L40 68 L80 92 L130 48 L180 82 L240 58" stroke="#78716C" stroke-width="3" stroke-dasharray="4 3" fill="none"/>
    ${[
      [40, 62],
      [130, 42],
      [180, 76],
    ]
      .map(
        ([x, y]) =>
          `<rect x="${x! - 7}" y="${y}" width="14" height="16" fill="#A8A29E"/><path d="M${x! - 9} ${y} h18 l-9 -8 z" fill="#57534E"/>`,
      )
      .join('')}`,
  ),
  colosseum: frame(
    'colosseum',
    'dusk',
    '#A8A29E',
    `
    <path d="M30 138 L30 60 Q120 40 210 60 L210 138 Z" fill="#D6A16B"/><path d="M150 52 Q186 56 210 60 L210 138 L170 138 Z" fill="#B7834E"/>
    ${[66, 90, 114].map((y) => Array.from({ length: 9 }, (_, i) => `<path d="M${40 + i * 19} ${y + 18} v-10 a6 6 0 0 1 12 0 v10 z" fill="#7C4A21"/>`).join('')).join('')}
    <path d="M30 60 Q120 40 210 60" stroke="#7C4A21" stroke-width="2" fill="none"/>`,
  ),
  opera: frame(
    'opera',
    'day',
    '#0369A1',
    `${water(118, '#0284C7')}
    <rect x="40" y="110" width="160" height="10" fill="#E7E5E4"/>
    ${[
      [50, 46],
      [80, 30],
      [112, 40],
      [140, 56],
      [168, 64],
    ]
      .map(
        ([x, h]) =>
          `<path d="M${x} 110 Q${x! + 4} ${110 - h!} ${x! + 30} ${110 - h! - 8} Q${x! + 18} ${110 - h! / 2} ${x! + 28} 110 Z" fill="#F8FAFC" stroke="#CBD5E1"/>`,
      )
      .join('')}`,
  ),
  bigben: frame(
    'bigben',
    'day',
    '#57534E',
    `${cloud(180, 30)}
    <rect x="104" y="44" width="32" height="94" fill="#C2A36B"/><rect x="100" y="40" width="40" height="8" fill="#A47E3B"/>
    <path d="M102 40 L120 6 L138 40 Z" fill="#334155"/><circle cx="120" cy="60" r="11" fill="#FEF9C3" stroke="#78350F" stroke-width="2"/>
    <path d="M120 60 L120 53 M120 60 L125 62" stroke="#1C1917" stroke-width="1.5"/>
    ${Array.from({ length: 5 }, (_, i) => `<rect x="${108 + i * 5.5}" y="80" width="3" height="50" fill="#A47E3B"/>`).join('')}
    <rect x="20" y="96" width="84" height="42" fill="#C2A36B"/><rect x="136" y="96" width="84" height="42" fill="#C2A36B"/>`,
  ),
  redeemer: frame(
    'redeemer',
    'day',
    '#166534',
    `${cloud(40, 40)}
    <path d="M60 138 Q120 60 180 138 Z" fill="#15803D"/>
    <rect x="114" y="74" width="12" height="10" fill="#E7E5E4"/>
    <path d="M114 84 L126 84 L128 112 L112 112 Z" fill="#F5F5F4"/><rect x="74" y="60" width="92" height="7" rx="3" fill="#F5F5F4"/>
    <rect x="112" y="56" width="16" height="30" rx="4" fill="#F5F5F4"/><circle cx="120" cy="50" r="6" fill="#F5F5F4"/>`,
  ),
  machupicchu: frame(
    'machupicchu',
    'dawn',
    '#4D7C0F',
    `
    <path d="M120 138 L170 30 Q182 20 196 36 L240 138 Z" fill="#166534"/><path d="M168 32 Q182 20 196 36 L188 60 Z" fill="#14532D"/>
    <path d="M0 138 L40 100 L150 100 L190 138 Z" fill="#65A30D"/>
    ${[0, 1, 2, 3].map((i) => `<rect x="${44 + i * 24}" y="${86 - (i % 2) * 6}" width="18" height="${14 + (i % 2) * 6}" fill="#A8A29E"/><path d="M${42 + i * 24} ${86 - (i % 2) * 6} l11 -8 l11 8 z" fill="#78716C"/>`).join('')}
    ${[108, 118, 128].map((y) => `<path d="M10 ${y} H180" stroke="#3F6212" stroke-width="2"/>`).join('')}`,
  ),
  pisa: frame(
    'pisa',
    'day',
    '#A3E635',
    `${cloud(50, 28)}
    <g transform="rotate(5 120 138)"><rect x="100" y="30" width="40" height="108" fill="#F8FAFC" stroke="#CBD5E1"/>
    ${[44, 58, 72, 86, 100, 114].map((y) => `<rect x="98" y="${y}" width="44" height="3" fill="#CBD5E1"/>${[104, 114, 124, 134].map((x) => `<rect x="${x}" y="${y + 4}" width="4" height="8" rx="2" fill="#94A3B8"/>`).join('')}`).join('')}
    <rect x="106" y="18" width="28" height="12" fill="#F8FAFC" stroke="#CBD5E1"/></g>`,
  ),
  fuji: frame(
    'fuji',
    'dawn',
    '#65A30D',
    `${sun(60, 40, 18, '#FB7185')}${water(126, '#38BDF8')}
    <path d="M30 128 L104 46 Q120 38 136 46 L210 128 Z" fill="#6366F1"/><path d="M104 46 Q120 38 136 46 L150 62 L140 58 L132 66 L122 58 L112 66 L104 58 L92 62 Z" fill="#F8FAFC"/>`,
  ),
  burj: frame(
    'burj',
    'desert',
    '#D6B98C',
    `
    ${[30, 54, 174, 196].map((x, i) => `<rect x="${x}" y="${100 - i * 6}" width="18" height="${38 + i * 6}" fill="#94A3B8"/>`).join('')}
    <path d="M110 138 L110 70 L114 70 L114 40 L118 40 L118 8 L122 8 L122 40 L126 40 L126 70 L130 70 L130 138 Z" fill="#CBD5E1"/>
    <path d="M100 138 L106 96 L110 96 L110 138 Z M134 138 L140 108 L130 108 L130 138 Z" fill="#94A3B8"/>
    <path d="M120 4 L120 10" stroke="#CBD5E1" stroke-width="2"/>`,
  ),
  goldengate: frame(
    'goldengate',
    'dusk',
    '#475569',
    `${water(112, '#1E40AF')}
    <rect x="0" y="96" width="240" height="6" fill="#C2410C"/>
    ${[60, 180].map((x) => `<rect x="${x - 5}" y="28" width="10" height="84" fill="#C2410C"/><rect x="${x - 7}" y="44" width="14" height="3" fill="#9A3412"/><rect x="${x - 7}" y="70" width="14" height="3" fill="#9A3412"/>`).join('')}
    <path d="M0 50 Q30 92 60 30 Q120 96 180 30 Q210 92 240 50" stroke="#C2410C" stroke-width="2.5" fill="none"/>
    ${Array.from({ length: 23 }, (_, i) => `<path d="M${6 + i * 10} 96 V${60}" stroke="#C2410C" stroke-width=".6" opacity=".7"/>`).join('')}`,
  ),
  petra: frame(
    'petra',
    'desert',
    '#C2410C',
    `
    <rect x="0" y="0" width="240" height="138" fill="#E07B53"/><path d="M0 0 H240 V20 Q180 40 120 18 Q60 40 0 20 Z" fill="#C2410C"/>
    <rect x="70" y="36" width="100" height="102" fill="#F0A37F"/><path d="M66 82 L120 64 L174 82 Z" fill="#E07B53"/>
    ${[78, 98, 136, 156].map((x) => `<rect x="${x}" y="86" width="6" height="52" fill="#E07B53"/>`).join('')}
    ${[80, 100, 136, 156].map((x) => `<rect x="${x}" y="40" width="4" height="22" fill="#E07B53"/>`).join('')}
    <rect x="108" y="38" width="24" height="26" rx="12" fill="#F0A37F" stroke="#E07B53"/><rect x="112" y="100" width="16" height="38" fill="#7C2D12"/>`,
  ),
  stonehenge: frame(
    'stonehenge',
    'dusk',
    '#4D7C0F',
    `${sun(190, 70, 20, '#FDBA74')}
    ${[
      [30, 84],
      [64, 76],
      [112, 80],
      [158, 76],
      [196, 86],
    ]
      .map(
        ([x, y]) =>
          `<rect x="${x}" y="${y}" width="14" height="${138 - y!}" fill="#78716C"/><rect x="${x! + 22}" y="${y}" width="14" height="${138 - y!}" fill="#78716C"/><rect x="${x! - 2}" y="${y! - 8}" width="40" height="9" fill="#57534E"/>`,
      )
      .join('')}`,
  ),
  angkor: frame(
    'angkor',
    'dawn',
    '#65A30D',
    `${water(128, '#38BDF8')}
    <rect x="30" y="104" width="180" height="24" fill="#A8A29E"/>
    ${[
      [60, 70],
      [90, 60],
      [120, 34],
      [150, 60],
      [180, 70],
    ]
      .map(
        ([x, y]) =>
          `<path d="M${x! - 12} 104 L${x! - 8} ${y! + 16} Q${x} ${y! - 18} ${x! + 8} ${y! + 16} L${x! + 12} 104 Z" fill="#78716C"/>`,
      )
      .join('')}`,
  ),
  sagrada: frame(
    'sagrada',
    'day',
    '#D6D3D1',
    `${cloud(200, 24)}
    <rect x="50" y="90" width="140" height="48" fill="#D6B98C"/>
    ${[
      [64, 34],
      [86, 22],
      [154, 22],
      [176, 34],
      [120, 8],
    ]
      .map(
        ([x, y]) =>
          `<path d="M${x! - 9} 92 L${x! - 6} ${y! + 30} Q${x} ${y} ${x! + 6} ${y! + 30} L${x! + 9} 92 Z" fill="#C8A574"/><circle cx="${x}" cy="${y! + 4}" r="3" fill="#F59E0B"/>`,
      )
      .join('')}
    <path d="M100 138 L100 110 Q120 92 140 110 L140 138 Z" fill="#92733F"/>`,
  ),
  basil: frame(
    'basil',
    'day',
    '#A8A29E',
    `${cloud(36, 24)}
    <rect x="50" y="96" width="140" height="42" fill="#B91C1C"/>
    ${[
      [70, 70, '#16A34A'],
      [96, 60, '#EAB308'],
      [144, 60, '#2563EB'],
      [170, 70, '#DC2626'],
    ]
      .map(
        ([x, y, c]) =>
          `<rect x="${(x as number) - 8}" y="${(y as number) + 10}" width="16" height="${96 - (y as number) - 10}" fill="#DC2626"/><path d="M${(x as number) - 11} ${(y as number) + 12} Q${(x as number) - 12} ${y} ${x} ${(y as number) - 10} Q${(x as number) + 12} ${y} ${(x as number) + 11} ${(y as number) + 12} Z" fill="${c}"/><path d="M${(x as number) - 8} ${(y as number) + 4} q8 -6 16 0" stroke="#fff" stroke-width="2" fill="none"/>`,
      )
      .join('')}
    <rect x="112" y="30" width="16" height="66" fill="#DC2626"/><path d="M110 32 L120 8 L130 32 Z" fill="#16A34A"/><circle cx="120" cy="6" r="2" fill="#EAB308"/>`,
  ),
  chichen: frame(
    'chichen',
    'day',
    '#65A30D',
    `${sun(200, 30)}
    ${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${40 + i * 12}" y="${124 - i * 14}" width="${160 - i * 24}" height="14" fill="${i % 2 ? '#A8A29E' : '#B9B4AE'}"/>`).join('')}
    <rect x="104" y="40" width="32" height="18" fill="#A8A29E"/><rect x="114" y="46" width="12" height="12" fill="#57534E"/>
    <path d="M112 138 L116 58 L124 58 L128 138 Z" fill="#D6D3D1" opacity=".7"/>`,
  ),
  moai: frame(
    'moai',
    'dusk',
    '#4D7C0F',
    `${water(126, '#0EA5E9')}
    ${[
      [54, 44],
      [104, 34],
      [156, 40],
    ]
      .map(
        ([x, y]) =>
          `<path d="M${x} 138 L${x! + 2} ${y! + 24} Q${x! + 2} ${y} ${x! + 18} ${y} Q${x! + 34} ${y} ${x! + 32} ${y! + 24} L${x! + 34} 138 Z" fill="#57534E"/><rect x="${x! + 4}" y="${y! + 22}" width="26" height="4" fill="#292524"/><path d="M${x! + 16} ${y! + 26} l3 16 l-6 0 z" fill="#44403C"/>`,
      )
      .join('')}`,
  ),
  neuschwanstein: frame(
    'neuschwanstein',
    'day',
    '#15803D',
    `
    <path d="M0 138 L60 70 L110 110 L170 60 L240 138 Z" fill="#166534"/>
    <rect x="96" y="72" width="60" height="44" fill="#F5F5F4"/>
    ${[
      [96, 52],
      [126, 40],
      [156, 58],
    ]
      .map(
        ([x, y]) =>
          `<rect x="${x! - 7}" y="${y}" width="14" height="${116 - y!}" fill="#F5F5F4"/><path d="M${x! - 9} ${y} L${x} ${y! - 22} L${x! + 9} ${y} Z" fill="#1E3A8A"/>`,
      )
      .join('')}
    ${[106, 118, 134, 146].map((x) => `<rect x="${x}" y="84" width="4" height="8" fill="#64748B"/>`).join('')}`,
  ),
  parthenon: frame(
    'parthenon',
    'day',
    '#A8A29E',
    `${sun(46, 34)}
    <path d="M0 138 L30 112 L210 112 L240 138 Z" fill="#A16207"/>
    <rect x="44" y="102" width="152" height="10" fill="#E7E5E4"/>
    ${Array.from({ length: 8 }, (_, i) => `<rect x="${52 + i * 18}" y="64" width="8" height="38" fill="#F5F5F4"/>`).join('')}
    <rect x="44" y="56" width="152" height="8" fill="#E7E5E4"/><path d="M44 56 L120 36 L196 56 Z" fill="#D6D3D1"/>`,
  ),
  towerbridge: frame(
    'towerbridge',
    'day',
    '#475569',
    `${water(110, '#0369A1')}
    <rect x="0" y="90" width="240" height="6" fill="#64748B"/><rect x="70" y="56" width="100" height="5" fill="#2563EB"/>
    ${[70, 170].map((x) => `<rect x="${x - 13}" y="40" width="26" height="70" fill="#D6C8A8"/><path d="M${x - 15} 40 L${x} 22 L${x + 15} 40 Z" fill="#475569"/>${[x - 13, x + 9].map((xx) => `<path d="M${xx} 40 v-8 l2 -4 l2 4 v8 z" fill="#475569"/>`).join('')}<rect x="${x - 5}" y="66" width="10" height="16" rx="5" fill="#475569"/>`).join('')}
    <path d="M0 70 Q30 92 57 70 M183 70 Q210 92 240 70" stroke="#2563EB" stroke-width="3" fill="none"/>`,
  ),
  kilimanjaro: frame(
    'kilimanjaro',
    'dusk',
    '#A16207',
    `${sun(190, 44, 20, '#FDE047')}
    <path d="M0 138 L80 54 Q120 44 160 54 L240 138 Z" fill="#7C2D12"/><path d="M80 54 Q120 44 160 54 L170 66 L150 62 L140 70 L128 62 L116 70 L102 62 L90 68 Z" fill="#F8FAFC"/>
    <path d="M20 132 L20 112 M14 112 Q20 104 26 112 Z" stroke="#3F3F46" stroke-width="2" fill="#3F6212"/>
    <path d="M200 132 L200 106 M186 108 Q200 96 214 108 Z" stroke="#3F3F46" stroke-width="2" fill="#3F6212"/>`,
  ),
  petronas: frame(
    'petronas',
    'night',
    '#334155',
    `${Array.from({ length: 18 }, (_, i) => `<circle cx="${(i * 53) % 240}" cy="${(i * 29) % 70}" r="1" fill="#fff"/>`).join('')}
    ${[92, 148].map((x) => `<path d="M${x - 12} 138 L${x - 12} 60 L${x - 8} 60 L${x - 8} 40 L${x - 4} 40 L${x - 4} 24 L${x} 6 L${x + 4} 24 L${x + 4} 40 L${x + 8} 40 L${x + 8} 60 L${x + 12} 60 L${x + 12} 138 Z" fill="#CBD5E1"/>${Array.from({ length: 10 }, (_, i) => `<rect x="${x - 10}" y="${64 + i * 7}" width="20" height="2" fill="#94A3B8"/>`).join('')}`).join('')}
    <rect x="104" y="74" width="32" height="5" fill="#94A3B8"/>`,
  ),
  brandenburg: frame(
    'brandenburg',
    'day',
    '#A8A29E',
    `${cloud(40, 30)}
    <rect x="44" y="64" width="152" height="12" fill="#D6C8A8"/><rect x="40" y="58" width="160" height="8" fill="#C2B28A"/>
    ${Array.from({ length: 6 }, (_, i) => `<rect x="${50 + i * 27}" y="76" width="10" height="62" fill="#E7DCC0"/>`).join('')}
    <path d="M104 58 L108 44 L132 44 L136 58 Z" fill="#C2B28A"/>
    <path d="M110 44 L114 32 L126 32 L130 44 Z" fill="#15803D"/><path d="M118 34 L122 20" stroke="#15803D" stroke-width="3"/>`,
  ),
  cntower: frame(
    'cntower',
    'day',
    '#475569',
    `${water(128, '#0284C7')}
    ${[30, 50, 70, 168, 188, 206].map((x, i) => `<rect x="${x}" y="${96 - (i % 3) * 10}" width="16" height="${32 + (i % 3) * 10}" fill="#64748B"/>`).join('')}
    <path d="M114 128 L118 60 L122 60 L126 128 Z" fill="#CBD5E1"/><ellipse cx="120" cy="60" rx="14" ry="6" fill="#94A3B8"/>
    <rect x="117" y="38" width="6" height="20" fill="#CBD5E1"/><ellipse cx="120" cy="40" rx="5" ry="3" fill="#94A3B8"/><path d="M120 38 L120 8" stroke="#CBD5E1" stroke-width="2"/>`,
  ),
  atomium: frame(
    'atomium',
    'day',
    '#65A30D',
    `${cloud(200, 30)}
    ${(() => {
      const pts: [number, number][] = [
        [120, 30],
        [86, 60],
        [154, 60],
        [120, 76],
        [86, 100],
        [154, 100],
        [120, 120],
      ];
      const links = [
        [0, 1],
        [0, 2],
        [1, 3],
        [2, 3],
        [3, 4],
        [3, 5],
        [4, 6],
        [5, 6],
        [0, 3],
        [3, 6],
        [1, 4],
        [2, 5],
      ];
      return (
        links
          .map(
            ([a, b]) =>
              `<path d="M${pts[a!]![0]} ${pts[a!]![1]} L${pts[b!]![0]} ${pts[b!]![1]}" stroke="#94A3B8" stroke-width="4"/>`,
          )
          .join('') +
        pts
          .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="11" fill="#E2E8F0" stroke="#94A3B8"/>`)
          .join('')
      );
    })()}
    <path d="M116 120 L112 138 M124 120 L128 138" stroke="#94A3B8" stroke-width="4"/>`,
  ),
  kinderdijk: frame(
    'kinderdijk',
    'dawn',
    '#65A30D',
    `${water(120, '#38BDF8')}
    ${[
      [60, 1],
      [130, 0.8],
      [190, 0.65],
    ]
      .map(
        ([x, s]) =>
          `<g transform="translate(${x} ${120}) scale(${s})"><path d="M-14 0 L-9 -60 L9 -60 L14 0 Z" fill="#57534E"/><path d="M-11 -60 L0 -74 L11 -60 Z" fill="#292524"/><g stroke="#78350F" stroke-width="4"><path d="M0 -66 L-34 -100 M0 -66 L34 -32 M0 -66 L34 -100 M0 -66 L-34 -32"/></g><circle cy="-66" r="4" fill="#292524"/></g>`,
      )
      .join('')}`,
  ),
  tablemountain: frame(
    'tablemountain',
    'day',
    '#0EA5E9',
    `${water(124, '#0284C7')}
    <path d="M10 124 L50 52 L190 52 L230 124 Z" fill="#78716C"/><path d="M50 52 L190 52 L186 60 L54 60 Z" fill="#57534E"/>
    <path d="M44 50 Q80 38 120 46 Q160 38 196 50 Q190 58 120 56 Q50 58 44 50 Z" fill="#fff" opacity=".9"/>
    ${[30, 50, 180, 200].map((x) => `<rect x="${x}" y="114" width="10" height="10" fill="#F8FAFC"/>`).join('')}`,
  ),
  gatewayindia: frame(
    'gatewayindia',
    'dusk',
    '#0369A1',
    `${water(126, '#0369A1')}
    <rect x="70" y="58" width="100" height="68" fill="#D6A16B"/><path d="M104 126 L104 92 Q120 70 136 92 L136 126 Z" fill="#7C4A21"/>
    ${[66, 164].map((x) => `<rect x="${x}" y="40" width="10" height="86" fill="#C08A55"/><circle cx="${x + 5}" cy="38" r="6" fill="#C08A55"/>`).join('')}
    <rect x="70" y="52" width="100" height="8" fill="#C08A55"/>${[80, 92, 140, 152].map((x) => `<rect x="${x}" y="68" width="6" height="14" rx="3" fill="#7C4A21"/>`).join('')}`,
  ),
};
