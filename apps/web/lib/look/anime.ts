// Original anime-style portrait, drawn from parts. No franchise character, costume or logo is copied.
let N = 0;
const mix = (a: string, b: string, t: number): string => {
  const h = (s: string): any[] => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)),
    x = h(a),
    y = h(b);
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v + (y[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
};
// locks: points alternate tip and valley; b is how far each edge bows out
const locks = (p: any, b = 0.16) => {
  let d = '';
  for (let i = 1; i < p.length; i++) {
    const [a, c] = p[i - 1],
      [e, f] = p[i],
      s = i % 2 ? -1 : 1,
      mx = (a + e) / 2,
      my = (c + f) / 2;
    d += `Q${(mx + (f - c) * b * s).toFixed(1)} ${(my - (e - a) * b * s).toFixed(1)} ${e} ${f}`;
  }
  return d;
};
// a ring of round bumps, for curls
const ring = (x: number, y: number, rx: number, ry: number, n: number, a0 = 0, a1 = 360) => {
  const at = (i: number) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [x + Math.sin(a) * rx, y - Math.cos(a) * ry] as const;
  };
  let d = `M${at(0)
    .map((v) => v.toFixed(1))
    .join(' ')}`;
  for (let i = 1; i <= n; i++) {
    const [a, b] = at(i - 1),
      [e, f] = at(i),
      r = (Math.hypot(e - a, f - b) * 0.58).toFixed(1);
    d += `A${r} ${r} 0 0 1 ${e.toFixed(1)} ${f.toFixed(1)}`;
  }
  return d + 'Z';
};
const strand = (x: number, y: number, to: number, r = 6) =>
  `M${x - r} ${y}V${to}a${r} ${r} 0 0 0 ${2 * r} 0V${y}Z`;
const plait = (pts: number[][]) =>
  pts
    .map(
      ([x, y, r]) =>
        `M${x! - r!} ${y}a${r} ${r! * 0.8} 0 1 0 ${2 * r!} 0a${r} ${r! * 0.8} 0 1 0 ${-2 * r!} 0Z`,
    )
    .join('');
const CENTRE =
  'M59 124Q50 96 58 72Q66 42 100 40Q134 42 142 72Q150 96 141 124Q141 98 131 84Q112 76 101 56Q90 76 69 84Q59 98 59 124Z';
const SLICK =
  'M59 98Q52 62 64 44Q80 29 100 29Q120 29 136 44Q148 62 141 98Q139 78 130 68Q116 52 100 52Q84 52 70 68Q61 78 59 98Z';
const CURLS =
  'M61 104a13 13 0 0 1-3-20a14 14 0 0 1 10-22a17 17 0 0 1 24-16a18 18 0 0 1 30 4a16 16 0 0 1 19 17a13 13 0 0 1 2 19a12 12 0 0 1-4 18a14 14 0 0 1-9-17a13 13 0 0 1-17-6a14 14 0 0 1-20 4a13 13 0 0 1-17 5a14 14 0 0 1-15 14Z';
const LONG =
  'M100 34Q48 36 50 90Q50 130 38 176Q60 186 74 168L126 168Q140 186 162 176Q150 130 150 90Q152 36 100 34Z';
// skull: the hair leaves the top of the head open; side: short shaved sides; over: hair in front of the shoulders
const MORE: any = {
  bald: { back: '', front: () => 'M100 60h.1', skull: 1, plain: 1 },
  buzz: {
    back: '',
    skull: 1,
    front: () => 'M60 92Q54 41 100 38Q146 41 140 92Q138 76 130 68Q100 58 70 68Q62 76 60 92Z',
  },
  crew: {
    back: '',
    skull: 1,
    front: () =>
      'M60 94Q54 60 62 44Q80 30 100 31Q122 30 138 44Q146 60 140 94Q139 78 131 70L124 62L114 68L104 61L94 68L84 61L75 68L69 70Q61 78 60 94Z',
  },
  sidepart: {
    back: 'M57 108Q48 52 100 34Q152 52 143 108Z',
    front: () =>
      'M59 98Q52 66 62 46Q80 28 108 30Q138 34 142 60Q147 80 141 98Q140 84 133 74Q112 72 86 54Q80 68 68 76Q60 86 59 98Z',
  },
  slick: { back: 'M57 108Q48 52 100 34Q152 52 143 108Z', front: () => SLICK },
  undercut: {
    back: '',
    skull: 1,
    side: 1,
    front: () => 'M66 76Q56 40 90 28Q130 18 144 44Q151 58 140 74Q128 56 112 58Q96 74 66 76Z',
  },
  pompadour: {
    back: '',
    skull: 1,
    side: 1,
    front: () => 'M63 78Q46 36 84 20Q122 4 145 32Q155 54 138 78Q128 60 100 60Q76 62 63 78Z',
  },
  flattop: {
    back: '',
    skull: 1,
    side: 1,
    front: () => 'M61 78L57 26Q100 17 143 26L139 78Q126 62 100 62Q74 62 61 78Z',
  },
  mohawk: {
    back: '',
    skull: 1,
    side: 1,
    front: () =>
      'M84 74Q80 42 76 24L87 30L88 6L100 20L112 6L113 30L124 24Q120 42 116 74Q108 62 100 80Q92 62 84 74Z',
  },
  afro: { back: ring(100, 74, 60, 58, 18), front: () => CURLS },
  dreads: {
    back:
      'M54 110Q44 46 100 34Q156 46 146 110Z' +
      [52, 64, 76, 88, 112, 124, 136, 148]
        .map((x, i) => strand(x, 90, 150 + ((i * 7) % 4) * 6))
        .join(''),
    front: () => CENTRE,
    over: strand(58, 78, 128, 5) + strand(142, 78, 128, 5),
  },
  topknot: {
    back: 'M100 4a17 17 0 1 0 .1 34a17 17 0 1 0-.1-34Z',
    skull: 1,
    side: 1,
    front: () => 'M66 74Q60 38 100 32Q140 38 134 74Q124 56 100 54Q76 56 66 74Z',
    tie: [100, 34],
  },
  pixie: {
    back: 'M56 114Q42 52 100 33Q158 52 145 114Z',
    front: () =>
      'M58 116Q50 84 60 62Q74 38 104 38Q138 42 143 74Q146 92 140 108Q138 92 132 82Q112 88 92 68Q84 86 70 92Q64 100 58 116Z',
  },
  lob: {
    back: 'M100 32Q46 34 46 92Q42 130 34 150Q50 152 58 142Q62 154 78 150L122 150Q138 154 142 142Q150 152 166 150Q158 130 154 92Q154 34 100 32Z',
    front: () =>
      'M58 134Q48 100 57 72Q66 42 100 40Q136 42 143 72Q152 100 142 134Q141 110 135 90Q120 86 110 66Q96 90 68 92Q60 110 58 134Z',
  },
  centre: {
    back: 'M100 34Q48 36 48 92Q48 122 46 144Q60 150 72 140L128 140Q140 150 154 144Q152 122 152 92Q152 36 100 34Z',
    front: () => CENTRE,
  },
  hime: {
    back: LONG,
    front: () =>
      'M57 142Q50 96 58 72Q66 42 100 40Q134 42 142 72Q150 96 143 142L133 140Q138 112 135 92L118 94L117 88L115 94L86 94L84 88L82 94L65 92Q62 112 67 140Z',
  },
  wavy: {
    back: 'M100 32Q46 34 48 84Q34 100 44 116Q30 132 42 148Q30 164 44 180Q60 188 72 170L128 170Q140 188 156 180Q170 164 158 148Q170 132 156 116Q166 100 152 84Q154 34 100 32Z',
    front: () =>
      'M58 130Q48 112 56 98Q50 82 60 66Q70 42 100 40Q132 42 141 66Q150 82 144 98Q152 112 142 130Q144 112 134 100Q138 88 124 82Q110 78 106 58Q92 84 74 86Q62 90 66 100Q56 112 58 130Z',
  },
  curls: { back: ring(100, 108, 56, 78, 20), front: () => CURLS },
  highpony: {
    back: 'M96 40Q80 8 112 6Q162 6 164 70Q166 110 178 136Q146 132 144 90Q142 48 112 40ZM56 108Q48 48 100 34Q152 48 144 108Z',
    front: () => SLICK,
    tie: [104, 33],
  },
  braid: {
    back: 'M56 112Q44 48 100 34Q156 48 146 112Z',
    front: () =>
      'M59 116Q50 88 60 66Q72 40 102 40Q136 42 142 72Q148 96 144 116Q140 96 134 86Q104 84 88 60Q82 84 68 90Q60 100 59 116Z',
    over: plait([
      [142, 112, 10],
      [144, 127, 10],
      [143, 142, 9.5],
      [140, 156, 9],
      [136, 169, 8.5],
      [132, 181, 7.5],
      [129, 192, 6],
    ]),
  },
  braids: {
    back: 'M56 112Q44 48 100 34Q156 48 146 112Z',
    front: () => CENTRE,
    over: [-1, 1]
      .map((m) =>
        plait([
          [100 + m * 43, 122, 9.5],
          [100 + m * 44, 136, 9.5],
          [100 + m * 43, 150, 9],
          [100 + m * 41, 163, 8.5],
          [100 + m * 38, 175, 7.5],
          [100 + m * 36, 186, 6],
        ]),
      )
      .join(''),
  },
  bun: {
    back: 'M100-2a22 22 0 1 0 .1 44a22 22 0 1 0-.1-44ZM56 110Q46 50 100 34Q154 50 144 110Z',
    front: () =>
      'M59 112Q50 84 61 62Q74 40 102 40Q134 42 141 68Q147 92 141 112Q139 90 131 78Q108 74 92 58Q82 76 69 82Q60 94 59 112Z',
  },
  halfup: {
    back: `M100 2a17 17 0 1 0 .1 34a17 17 0 1 0-.1-34Z${LONG}`,
    front: () => CENTRE,
    tie: [100, 35],
  },
  wild: {
    back: 'M70 40L52 20L82 30L88 6L104 28L126 8L126 34L156 26L142 52L172 58L152 78L182 98L156 108L180 138L154 138L166 170L136 158L100 170L64 158L34 170L46 138L20 138L44 108L18 98L48 78L28 58L58 52Z',
    front: () =>
      'M61 122Q50 96 57 76Q60 46 98 40Q136 42 143 74Q150 98 139 122Q138 98 133 86L124 104L118 78L104 102L98 78L84 100L78 80L66 100Q62 110 61 122Z',
  },
  flame: {
    back: 'M56 108Q36 70 56 44Q54 60 66 58Q56 24 88 6Q84 28 96 32Q104 10 132-2Q122 24 134 36Q144 30 146 20Q166 52 150 74Q164 72 166 62Q170 92 144 108Z',
    front: () =>
      'M61 112Q54 90 59 74Q62 48 84 34Q84 46 94 46Q100 32 118 28Q114 42 124 48Q132 46 134 40Q148 64 142 86Q142 100 138 112Q138 96 132 86L122 98L118 76L104 96L98 76L82 96L78 78Q64 92 61 112Z',
  },
};
const HAIR: any = {
  ...MORE,
  spiky: {
    back: 'M50 104L40 84L52 80L34 58L56 58L50 32L74 40L82 14L102 32L126 12L130 38L156 30L148 56L168 58L150 80L160 86L150 106Z',
    front: () =>
      'M62 106Q56 84 60 72Q66 46 100 44Q136 44 141 72Q144 86 138 106L134 88L128 96L124 74L112 98L106 74L92 100L88 74L76 96L74 78L66 92Z',
    top: 1,
  },
  messy: {
    back: 'M56 118Q40 96 52 66Q50 50 66 44Q72 28 96 32Q116 20 130 38Q150 42 148 64Q160 92 144 118Z',
    front: () =>
      'M61 116Q52 96 57 76Q60 46 98 40Q136 42 143 74Q147 98 139 116Q138 98 133 86Q130 98 121 101Q124 88 117 78Q112 98 95 103Q100 90 97 78Q88 98 73 100Q76 90 74 84Q66 98 61 116Z',
  },
  long: {
    back: 'M100 34Q48 36 50 90Q50 130 38 176Q60 186 74 168L126 168Q140 186 162 176Q150 130 150 90Q152 36 100 34Z',
    front: () =>
      'M60 124Q50 96 58 72Q66 42 100 40Q134 42 142 72Q150 96 140 124Q138 102 134 90L128 98L118 97L112 80L106 99L94 99L88 80L82 97L72 98L66 90Q62 104 60 124Z',
  },
  pony: {
    back: 'M126 44Q176 24 172 80Q170 116 186 142Q150 142 146 96Q144 72 128 62ZM56 112Q46 60 78 42Q100 32 126 44Q154 66 144 112Z',
    front: () =>
      'M60 120Q52 92 59 72Q68 42 102 41Q136 44 142 74Q146 100 140 120Q138 98 132 84Q116 84 104 66Q94 90 70 96Q64 104 60 120Z',
    tie: [136, 50],
  },
  twin: {
    back: 'M62 60Q18 50 26 108Q30 142 14 164Q52 164 54 112ZM138 60Q182 50 174 108Q170 142 186 164Q148 164 146 112ZM56 104Q48 44 100 36Q152 44 144 104Z',
    front: () =>
      'M60 118Q52 92 59 72Q68 42 100 41Q132 42 141 72Q148 92 140 118Q138 98 133 88L125 98L117 80L109 99L100 80L91 99L83 80L75 98L67 88Q62 98 60 118Z',
    ties: 1,
  },
  bob: {
    back: 'M100 34Q46 36 48 92Q46 120 54 136Q66 144 76 136L124 136Q134 144 146 136Q154 120 152 92Q154 36 100 34Z',
    front: () =>
      'M58 132Q48 100 57 72Q66 42 100 40Q136 42 143 72Q152 100 142 132Q139 104 134 88Q106 92 86 70Q80 88 67 92Q62 108 58 132Z',
  },
  swept: {
    back: 'M54 116Q40 60 74 40Q108 22 138 44Q158 70 146 116Z',
    front: () =>
      'M60 110Q52 84 60 68Q68 44 96 38Q130 34 144 66Q150 92 140 114Q137 98 132 88Q128 74 118 68Q122 94 104 106Q92 116 78 116Q88 104 86 90Q76 102 66 102Q70 92 68 84Q62 96 60 110Z',
  },
  curly: {
    back: 'M58 116a18 18 0 0 1-12-30a19 19 0 0 1 8-32a21 21 0 0 1 26-22a24 24 0 0 1 40 0a21 21 0 0 1 26 22a19 19 0 0 1 8 32a18 18 0 0 1-12 30Z',
    front: () =>
      'M61 104a13 13 0 0 1-3-20a14 14 0 0 1 10-22a17 17 0 0 1 24-16a18 18 0 0 1 30 4a16 16 0 0 1 19 17a13 13 0 0 1 2 19a12 12 0 0 1-4 18a14 14 0 0 1-9-17a13 13 0 0 1-17-6a14 14 0 0 1-20 4a13 13 0 0 1-17 5a14 14 0 0 1-15 14Z',
  },
  buns: {
    back: 'M66 24a18 18 0 1 0 .1 36a18 18 0 1 0-.1-36M134 24a18 18 0 1 0 .1 36a18 18 0 1 0-.1-36M56 112Q46 42 100 36Q154 42 144 112Z',
    front: () =>
      'M60 126Q50 94 59 72Q68 43 100 41Q132 43 141 72Q150 94 140 126Q139 102 132 86Q120 84 100 58Q80 84 68 86Q61 102 60 126Z',
  },
  turban: {
    back: '',
    front: () => 'M58 86Q46 34 100 26Q154 34 142 86Q124 66 100 64Q76 66 58 86Z',
    cloth: 'turban',
  },
  hijab: {
    back: 'M100 30Q44 34 48 96Q48 140 30 180Q100 214 170 180Q152 140 152 96Q156 34 100 30Z',
    front: () =>
      'M100 32Q46 36 50 96Q52 134 78 156Q100 170 122 156Q148 134 150 96Q154 36 100 32ZM100 62Q134 64 136 98Q134 132 100 148Q66 132 64 98Q66 64 100 62Z',
    cloth: 'hijab',
  },
};
const EXP = ['calm', 'bold', 'happy', 'cool', 'wink'];
const FACES = {
  sharp: 'M63 84C62 56 138 56 137 84L136 110C134 126 116 140 100 147C84 140 66 126 64 110Z',
  oval: 'M63 84C62 56 138 56 137 84L136 112C134 131 116 148 100 148C84 148 66 131 64 112Z',
  round: 'M62 84C61 56 139 56 138 84L139 112C138 136 120 147 100 147C80 147 62 136 61 112Z',
  square: 'M63 84C62 56 138 56 137 84L137 116C136 132 122 147 112 147H88C78 147 64 132 63 116Z',
  heart: 'M61 84C60 56 140 56 139 84L137 106C133 122 112 142 100 149C88 142 67 122 63 106Z',
};
function anime(o = {}, flat = 0) {
  const id = 'q' + N++,
    c: any = {
      hair: 'spiky',
      hc: '#2b2f55',
      skin: '#f6cfae',
      eye: '#2f7bff',
      exp: 'calm',
      wear: 'jacket',
      wc: '#e8443a',
      wc2: '#ffffff',
      extra: 'none',
      hat: 'none',
      hatc: '#e8443a',
      specs: 'none',
      specc: '#20264a',
      face: 'sharp',
      eyes: 'anime',
      eyeSize: 50,
      brows: 'soft',
      hc2: null,
      ...o,
    };
  const H = HAIR[c.hair] || HAIR.messy,
    cloth = H.cloth,
    hc = cloth ? c.cloth || c.wc : c.hc,
    hd = mix(hc, '#120a30', 0.38),
    hl = mix(hc, '#ffffff', 0.36),
    sd = mix(c.skin, '#a2304c', 0.3),
    ln = mix(hc, '#0c0820', 0.66),
    wd = mix(c.wc, '#160a35', 0.34),
    wl = mix(c.wc, '#ffffff', 0.25);
  const FACE = FACES[c.face as 'sharp'] ?? FACES.sharp;
  const eyeAt = (x: any, m: any) => {
    const closed =
      ['happy', 'laugh'].includes(c.exp) || (['wink', 'playful'].includes(c.exp) && m < 0);
    if (closed)
      return `<path d="M${x - 9} 111Q${x} 98 ${x + 9} 111" fill="none" stroke="${ln}" stroke-width="3.4" stroke-linecap="round"/>`;
    const line = `stroke="${ln}" stroke-linecap="round"`;
    if (c.eyes == 'round')
      return `<circle cx="${x}" cy="108" r="11.4" fill="#fff" stroke="${ln}" stroke-width="2.4"/><circle cx="${x - m}" cy="108.6" r="7" fill="${c.eye}"/><circle cx="${x - m}" cy="108.6" r="3.6" fill="#120a24"/><circle cx="${x - 3}" cy="105" r="2.4" fill="#fff"/>`;
    if (c.eyes == 'dot')
      return `<ellipse cx="${x}" cy="108" rx="5" ry="7.4" fill="#17102b"/><circle cx="${x - 1.6}" cy="105" r="2" fill="#fff"/><ellipse cx="${x}" cy="112" rx="2.6" ry="1.6" fill="${c.eye}"/>`;
    if (c.eyes == 'glow')
      return `<ellipse cx="${x}" cy="108" rx="14" ry="11" fill="${c.eye}" opacity=".28"/><rect x="${x - 9.5}" y="102" width="19" height="12" rx="6" fill="${c.eye}" stroke="${ln}" stroke-width="2"/><rect x="${x - 6}" y="104.6" width="12" height="4" rx="2" fill="#fff" opacity=".85"/>`;
    const pupil =
      c.eyes == 'cat'
        ? `<ellipse cx="${x - m * 0.6}" cy="107.5" rx="1.7" ry="8.4" fill="${mix(c.eye, '#0b0620', 0.86)}"/>`
        : c.eyes == 'star'
          ? `<path d="M${x} 100.5l2.1 4.6 5 .5-3.8 3.4 1.1 5-4.4-2.6-4.4 2.6 1.1-5-3.8-3.4 5-.5Z" fill="#fff6c9"/>`
          : `<ellipse cx="${x - m * 0.6}" cy="107" rx="3.1" ry="5" fill="${mix(c.eye, '#0b0620', 0.82)}"/>`;
    const lash =
      c.eyes == 'lashes'
        ? `<path d="M${x + 7 * m} 96l${3.5 * m}-5M${x + 10.5 * m} 99l${5 * m}-3.6M${x + 12 * m} 102.6l${5 * m}-1.4" ${line} stroke-width="2.2"/>`
        : '';
    const top = ['bold', 'angry'].includes(c.exp)
      ? `M${x - 10 * m} 98.5L${x + 11 * m} 95.5`
      : ['cool', 'mystery', 'serious'].includes(c.exp)
        ? `M${x - 10 * m} 103L${x + 11.5 * m} 101.5`
        : `M${x - 10 * m} 101Q${x} 91.5 ${x + 11 * m} 99`;
    const up = ['cool', 'mystery', 'serious'].includes(c.exp)
      ? 102
      : ['bold', 'angry'].includes(c.exp)
        ? 97
        : 96;
    return `<clipPath id="${id}e${m}"><path d="M${x - 10} ${up + 3}Q${x} ${up - 3} ${x + 10} ${up + 3}Q${x + 9} 119 ${x} 119.5Q${x - 9} 119 ${x - 10} ${up + 3}Z"/></clipPath><g clip-path="url(#${id}e${m})"><rect x="${x - 12}" y="88" width="24" height="34" fill="#fff"/><rect x="${x - 12}" y="88" width="24" height="${up - 81}" fill="${sd}" opacity=".35"/><ellipse cx="${x - m * 0.6}" cy="108" rx="7.2" ry="10.6" fill="url(#${id}i)"/>${pupil}<ellipse cx="${x - m * 0.6}" cy="115" rx="4.2" ry="2.6" fill="#fff" opacity=".45"/><circle cx="${x - 3}" cy="103" r="3" fill="#fff"/><circle cx="${x + 3.4}" cy="111.5" r="1.4" fill="#fff"/></g><path d="${top}" fill="none" stroke="${ln}" stroke-width="4" stroke-linecap="round"/><path d="M${x + 10.4 * m} ${up + 2}L${x + 13.6 * m} ${up - 2}" stroke="${ln}" stroke-width="2.6" stroke-linecap="round"/><path d="M${x - 4} 120.4Q${x + 3 * m} 121.6 ${x + 7 * m} 118.6" stroke="${ln}" stroke-width="1.3" fill="none" opacity=".7"/>${lash}`;
  };
  const eye = (x: number, m: number) => {
    const k = (0.8 + c.eyeSize * 0.004) * (c.exp == 'surprised' || c.exp == 'excited' ? 1.1 : 1),
      ky = k * (c.eyes == 'almond' ? 0.8 : 1);
    return k == 1 && ky == 1
      ? eyeAt(x, m)
      : `<g transform="translate(${x} 108) scale(${(k * (c.eyes == 'almond' ? 1.06 : 1)).toFixed(3)} ${ky.toFixed(3)}) translate(${-x} -108)">${eyeAt(x, m)}</g>`;
  };
  const br = {
    bold: 'M70 88L92 94M130 88L108 94',
    cool: 'M71 93L91 94M129 91L109 94',
    happy: 'M71 88Q80 82 90 87M129 88Q120 82 110 87',
    wink: 'M71 90Q80 85 90 89M129 87Q120 81 110 86',
    calm: 'M71 90Q80 85 91 88M129 90Q120 85 109 88',
    laugh: 'M71 88Q80 82 90 87M129 88Q120 82 110 87',
    excited: 'M70 85Q80 78 91 84M130 85Q120 78 109 84',
    playful: 'M71 90Q80 85 90 89M129 85Q120 79 110 84',
    serious: 'M70 92L92 93M130 92L108 93',
    mystery: 'M71 93L91 94M129 84Q120 79 109 88',
    surprised: 'M71 82Q80 75 90 81M129 82Q120 75 110 81',
    shy: 'M70 92Q80 87 91 85M130 92Q120 87 109 85',
    sad: 'M69 94Q80 88 91 84M131 94Q120 88 109 84',
    angry: 'M69 86L93 96M131 86L107 96',
  }[c.exp as 'bold'];
  const mo = {
    bold: '<path d="M91 131Q102 134 111 129Q108 138 100 138Q93 137 91 131Z" fill="#7c1f35"/><path d="M93 131.6Q102 134 109 130.6L108 133Q101 135 94 133.6Z" fill="#fff"/>',
    happy:
      '<path d="M88 128Q100 133 112 128Q111 142 100 142Q89 142 88 128Z" fill="#8a2038"/><path d="M89 129Q100 134 111 129L110.6 132Q100 136 89.4 132Z" fill="#fff"/><path d="M93 139Q100 134 107 139Q104 142 100 142Q96 142 93 139Z" fill="#ff7f8d"/>',
    cool: '<path d="M93 133Q102 135 110 129.6" fill="none" stroke="#7c2a3c" stroke-width="2.4" stroke-linecap="round"/>',
    wink: '<path d="M91 130Q100 138 110 129" fill="none" stroke="#7c2a3c" stroke-width="2.6" stroke-linecap="round"/><path d="M101 134.6a4 4 0 0 0 7-2.4z" fill="#ff7f8d"/>',
    laugh:
      '<path d="M85 126Q100 131 115 126Q115 144 100 144Q85 144 85 126Z" fill="#8a2038"/><path d="M86 127Q100 132 114 127L113 131Q100 135 87 131Z" fill="#fff"/><path d="M91 141Q100 134 109 141Q105 144 100 144Q95 144 91 141Z" fill="#ff7f8d"/>',
    excited:
      '<path d="M89 126Q100 130 111 126Q112 143 100 143Q88 143 89 126Z" fill="#8a2038"/><path d="M90 127Q100 131 110 127L110 130Q100 134 90 130Z" fill="#fff"/><path d="M94 140Q100 135 106 140Q103 143 100 143Q97 143 94 140Z" fill="#ff7f8d"/>',
    playful:
      '<path d="M100 133Q99 145 106 144Q112 142 108 130Z" fill="#ff7f8d" stroke="#7c2a3c" stroke-width="1.6"/><path d="M89 129Q100 139 111 129" fill="none" stroke="#7c2a3c" stroke-width="2.6" stroke-linecap="round"/>',
    serious: '<path d="M92 133H108" stroke="#7c2a3c" stroke-width="2.6" stroke-linecap="round"/>',
    mystery:
      '<path d="M92 134Q104 135 110 129" fill="none" stroke="#7c2a3c" stroke-width="2.4" stroke-linecap="round"/>',
    surprised: '<ellipse cx="100" cy="134" rx="5" ry="7" fill="#8a2038"/>',
    shy: '<path d="M93 133Q96.5 129.5 100 133Q103.5 136.5 107 133" fill="none" stroke="#7c2a3c" stroke-width="2.4" stroke-linecap="round"/><path d="M68 120l5-4M74 121l5-4M121 121l5-4M127 120l5-4" stroke="#ff5f76" stroke-width="2" stroke-linecap="round" opacity=".7"/>',
    sad: '<path d="M92 137Q100 129 108 137" fill="none" stroke="#7c2a3c" stroke-width="2.6" stroke-linecap="round"/><path d="M130 119q5 7 0 10q-5-3 0-10Z" fill="#7fd0ff"/>',
    angry:
      '<path d="M89 130Q100 127 111 130L109 139Q100 137 91 139Z" fill="#fff" stroke="#7c2a3c" stroke-width="2.2" stroke-linejoin="round"/><path d="M96 129V138M104 129V138" stroke="#7c2a3c" stroke-width="1.4"/>',
    calm: '<path d="M93 131.5Q100 136 107 131.5" fill="none" stroke="#7c2a3c" stroke-width="2.4" stroke-linecap="round"/>',
  }[c.exp as 'bold'];
  const B = 'M100 150Q92 160 70 164Q34 170 24 212L176 212Q166 170 130 164Q108 160 100 150Z';
  const W =
    {
      jacket: `<path d="${B}" fill="${c.wc}"/><path d="M80 160L100 212L120 160L112 154H88Z" fill="${c.wc2}"/><path d="M76 158L70 176L92 212H100L84 158ZM124 158L130 176L108 212H100L116 158Z" fill="${wd}"/><path d="M24 212Q32 172 66 165Q46 180 42 212Z" fill="${wl}" opacity=".55"/><path d="M146 170Q160 184 162 212H176Q168 176 146 170Z" fill="${wd}"/>`,
      armor: `<path d="${B}" fill="${wd}"/><path d="M66 164Q100 190 134 164L140 212H60Z" fill="${c.wc}"/><path d="M100 176L112 190L100 206L88 190Z" fill="${c.wc2}"/><path d="M20 206Q14 172 48 164Q72 162 74 188Q52 186 44 212H22ZM180 206Q186 172 152 164Q128 162 126 188Q148 186 156 212H178Z" fill="${c.wc}"/><path d="M24 196Q24 172 50 168Q62 168 68 176Q42 172 32 200Z" fill="${wl}"/>`,
      robe: `<path d="${B}" fill="${c.wc}"/><path d="M74 160L108 212H92L62 166ZM126 160L84 212H112L138 166Z" fill="${c.wc2}"/><path d="M100 188L116 212H84Z" fill="${wd}"/><path d="M24 212Q32 172 58 167Q44 184 46 212Z" fill="${wl}" opacity=".5"/>`,
      hoodie: `<path d="M58 170Q60 146 100 150Q140 146 142 170Q122 186 100 186Q78 186 58 170Z" fill="${wd}"/><path d="${B}" fill="${c.wc}"/><path d="M62 166Q80 190 100 190Q120 190 138 166Q132 160 124 160Q114 174 100 174Q86 174 76 160Q68 160 62 166Z" fill="${wl}"/><path d="M90 188V206M110 188V203" stroke="${c.wc2}" stroke-width="3" stroke-linecap="round"/>`,
      scarf: `<path d="${B}" fill="${wd}"/><path d="M62 152Q100 176 138 152Q146 166 136 178Q100 194 64 178Q54 166 62 152Z" fill="${c.wc}"/><path d="M124 176Q158 186 172 164Q176 194 134 196Z" fill="${c.wc}"/><path d="M64 160Q100 184 136 160L137 168Q100 190 62 168Z" fill="${wl}" opacity=".6"/>`,
      suit: `<path d="${B}" fill="${c.wc}"/><path d="M84 158L100 206L116 158L110 152H90Z" fill="#fff"/><path d="M96 168H104L108 200L100 210L92 200Z" fill="${c.wc2}"/><path d="M78 160L68 180L80 184L98 212H100L86 160ZM122 160L132 180L120 184L102 212H100L114 160Z" fill="${wd}"/>`,
    }[c.wear as 'jacket'] || '';
  const X = (kind: string, k = c.wc, sp = ln) =>
    ({
      none: '',
      round: `<g fill="#ffffff22" stroke="${k}" stroke-width="2.8"><circle cx="81" cy="108" r="14"/><circle cx="119" cy="108" r="14"/><path d="M95 106Q100 102 105 106" fill="none"/></g>`,
      shades: `<path d="M64 100Q100 94 136 100Q136 120 120 120Q106 120 103 106H97Q94 120 80 120Q64 120 64 100Z" fill="${k}" stroke="${ln}" stroke-width="2"/><path d="M70 103L84 102L74 115Z" fill="#fff" opacity=".35"/>`,
      mask: `<path d="M65 116Q100 108 135 116Q134 134 100 148Q66 134 65 116Z" fill="${k}" stroke="${ln}" stroke-width="2"/><path d="M76 125Q100 121 124 125M80 133Q100 130 120 133" stroke="#fff" opacity=".4" stroke-width="2" fill="none"/>`,
      patch: `<path d="M60 88L140 100" stroke="${k}" stroke-width="4"/><path d="M106 96H132Q132 122 119 122Q106 122 106 96Z" fill="${k}" stroke="${ln}" stroke-width="2"/>`,
      bindi: `<circle cx="100" cy="82" r="3.6" fill="${k}"/>`,
      cap: `<path d="M55 74Q52 27 100 25Q148 27 145 74Q100 58 55 74Z" fill="${k}" stroke="${ln}" stroke-width="2.4"/><path d="M100 26V60M76 31Q68 44 68 66M124 31Q132 44 132 66" stroke="${mix(k, '#160a35', 0.3)}" stroke-width="2" fill="none"/><circle cx="100" cy="26" r="4" fill="${mix(k, '#160a35', 0.3)}"/><path d="M56 73Q100 52 144 73Q160 80 158 88Q100 68 42 88Q40 80 56 73Z" fill="${mix(k, '#160a35', 0.22)}" stroke="${ln}" stroke-width="2.4" stroke-linejoin="round"/>`,
      beanie: `<circle cx="100" cy="17" r="10" fill="${mix(k, '#ffffff', 0.45)}" stroke="${ln}" stroke-width="2.4"/><path d="M54 74Q50 23 100 21Q150 23 146 74Z" fill="${k}" stroke="${ln}" stroke-width="2.4"/><path d="M52 82Q48 66 55 62Q100 46 145 62Q152 66 148 82Q100 64 52 82Z" fill="${mix(k, '#ffffff', 0.2)}" stroke="${ln}" stroke-width="2.4" stroke-linejoin="round"/><path d="M66 60V74M80 56V69M94 54V67M108 54V67M122 57V70M135 60V75" stroke="${mix(k, '#160a35', 0.3)}" stroke-width="2"/>`,
      fedora: `<path d="M64 64Q62 20 84 18Q100 28 116 18Q138 20 136 64Z" fill="${k}" stroke="${ln}" stroke-width="2.4"/><path d="M63 62Q63 52 64 48Q100 40 136 48Q137 52 137 62Q100 54 63 62Z" fill="${mix(k, '#160a35', 0.5)}"/><path d="M32 68Q100 40 168 68Q160 84 100 72Q40 84 32 68Z" fill="${k}" stroke="${ln}" stroke-width="2.4" stroke-linejoin="round"/>`,
      headband: `<path d="M57 74Q100 50 143 74L143 86Q100 62 57 86Z" fill="${k}" stroke="${ln}" stroke-width="2.2"/><path d="M57 80Q100 56 143 80" stroke="#fff" opacity=".4" stroke-width="2.4" fill="none"/>`,
      helmet: `<circle cx="100" cy="88" r="70" fill="#d6eeff" opacity=".2"/><circle cx="100" cy="88" r="70" fill="none" stroke="${k}" stroke-width="8"/><circle cx="100" cy="88" r="74" fill="none" stroke="${ln}" stroke-width="2"/><path d="M46 74Q54 40 86 30" stroke="#fff" stroke-width="7" stroke-linecap="round" fill="none" opacity=".75"/><rect x="24" y="78" width="13" height="26" rx="6" fill="${k}" stroke="${ln}" stroke-width="2"/><rect x="163" y="78" width="13" height="26" rx="6" fill="${k}" stroke="${ln}" stroke-width="2"/>`,
      bow: `<path d="M130 50L108 36Q104 52 110 66ZM130 50L154 38Q157 54 149 68Z" fill="${k}" stroke="${ln}" stroke-width="2.4" stroke-linejoin="round"/><circle cx="130" cy="51" r="6.5" fill="${mix(k, '#ffffff', 0.25)}" stroke="${ln}" stroke-width="2.2"/>`,
      halo: `<ellipse cx="100" cy="12" rx="36" ry="9" fill="none" stroke="#e59a12" stroke-width="8"/><ellipse cx="100" cy="11.5" rx="36" ry="9" fill="none" stroke="#ffe27a" stroke-width="4.5"/>`,
      scar: `<path d="M120 116L130 126M123 124L128 119" stroke="${sd}" stroke-width="2.6" stroke-linecap="round"/>`,
      freckles: `<g fill="${sd}"><circle cx="74" cy="121" r="1.4"/><circle cx="79" cy="124" r="1.4"/><circle cx="84" cy="121" r="1.4"/><circle cx="116" cy="121" r="1.4"/><circle cx="121" cy="124" r="1.4"/><circle cx="126" cy="121" r="1.4"/></g>`,
      glasses: `<g fill="#ffffff22" stroke="${sp}" stroke-width="2.8"><rect x="67" y="97" width="28" height="24" rx="10"/><rect x="105" y="97" width="28" height="24" rx="10"/><path d="M95 106Q100 103 105 106" fill="none"/></g>`,
      paint: `<path d="M66 116L82 120L68 122ZM134 116L118 120L132 122Z" fill="${k}"/>`,
      phones: `<path d="M54 100Q48 34 100 32Q152 34 146 100" fill="none" stroke="#20264a" stroke-width="7"/><rect x="44" y="90" width="17" height="30" rx="8" fill="${k}"/><rect x="139" y="90" width="17" height="30" rx="8" fill="${k}"/><rect x="47" y="94" width="5" height="20" rx="2.5" fill="#fff" opacity=".5"/>`,
      ears: `<path d="M58 62L54 20L88 44ZM142 62L146 20L112 44Z" fill="${c.hc}" stroke="${ln}" stroke-width="2"/><path d="M63 54L60 32L79 45ZM137 54L140 32L121 45Z" fill="#ff9db5"/>`,
      horns: `<path d="M70 52Q48 42 54 16Q64 32 86 42ZM130 52Q152 42 146 16Q136 32 114 42Z" fill="#fff1d6"/><path d="M70 52Q56 42 54 16Q60 40 78 46Z" fill="#d9b48a"/>`,
      flower: `<g transform="translate(134 66)">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-8" rx="6" ry="8" fill="#ffd3e4" transform="rotate(${a})"/>`).join('')}<circle r="4.6" fill="#ffb52e"/></g>`,
      crown: `<path d="M72 46L66 20L84 32L100 12L116 32L134 20L128 46Q100 36 72 46Z" fill="#ffc53a"/><path d="M72 46Q100 36 128 46L127 39Q100 30 73 39Z" fill="#e58f12"/><circle cx="100" cy="27" r="4" fill="#fff"/>`,
      visor: `<path d="M60 98Q100 88 140 98L137 116Q118 122 104 113H96Q82 122 63 116Z" fill="${sp == ln ? c.eye : k}" opacity=".88"/><path d="M66 100Q90 94 98 95L82 116Q70 117 65 113Z" fill="#fff" opacity=".45"/>`,
    })[kind as 'none'] || '';
  const cover = !cloth && ['cap', 'beanie', 'fedora'].includes(c.hat);
  const under = cover ? ` clip-path="url(#${id}u)"` : '';
  const hat = cloth && ['cap', 'beanie', 'fedora', 'headband'].includes(c.hat) ? 'none' : c.hat;
  const skin = c.skin;
  const fr = H.front(),
    shine =
      cloth || H.plain
        ? ''
        : `<g clip-path="url(#${id}h)"><path d="M58 76Q100 46 142 74L142 82Q100 56 58 84Z" fill="${hl}" opacity=".75"/><path d="M56 118Q64 80 100 70Q80 60 56 70ZM128 40Q150 60 146 120L134 90Q138 60 120 42Z" fill="${hd}" opacity=".45"/></g>`;
  const folds =
    cloth == 'turban'
      ? `<g fill="none" stroke="${hd}" stroke-width="2.4" stroke-linecap="round"><path d="M60 78Q84 44 142 50M66 58Q92 34 132 38M58 84Q74 62 100 58Q126 60 143 78"/></g><path d="M100 60L92 46L100 34L108 46Z" fill="#ffd257"/>`
      : cloth == 'hijab'
        ? `<g fill="none" stroke="${hd}" stroke-width="2.4" stroke-linecap="round" opacity=".7"><path d="M58 128Q74 158 104 162M142 60Q152 98 136 136M52 112Q58 150 88 176"/></g>`
        : '';
  const defs = `<defs><linearGradient id="${id}i" x1="0" y1="0" x2="0" y2="1"><stop offset=".1" stop-color="${mix(c.eye, '#0b0620', 0.6)}"/><stop offset=".62" stop-color="${c.eye}"/><stop offset="1" stop-color="${mix(c.eye, '#ffffff', 0.6)}"/></linearGradient><clipPath id="${id}h"><path d="${fr}"/></clipPath><clipPath id="${id}f"><path d="${FACE}"/></clipPath>${cover ? `<clipPath id="${id}u"><path d="M-40 ${c.hat == 'fedora' ? 58 : 66}H240V260H-40Z"/></clipPath>` : ''}${c.hc2 ? `<linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset=".25" stop-color="${hc}"/><stop offset=".95" stop-color="${c.hc2}"/></linearGradient><linearGradient id="${id}d" x1="0" y1="0" x2="0" y2="1"><stop offset=".25" stop-color="${hd}"/><stop offset="1" stop-color="${mix(c.hc2, '#120a30', 0.22)}"/></linearGradient>` : ''}</defs>`;
  const hf = c.hc2 && !cloth ? `url(#${id}g)` : hc,
    hb = c.hc2 && !cloth ? `url(#${id}d)` : hd;
  const bk =
    (H.back
      ? `<g${under}><path d="${H.back}" fill="${hb}" stroke="${ln}" stroke-width="2.4" stroke-linejoin="round"/></g>`
      : '') +
    (H.skull
      ? `<path d="M60 98Q52 40 100 38Q148 40 140 98Z" fill="${skin}" stroke="${ln}" stroke-width="2"/>`
      : '') +
    (c.extra == 'ears' || hat == 'ears' ? X('ears') : '');
  const bd =
    {
      none: '',
      stubble: `<path d="M65 114Q80 128 100 124Q120 128 135 114C133 128 116 140 100 147C84 140 67 128 65 114Z" fill="${c.bc ?? c.hc}" opacity=".28"/>`,
      beard: `<path d="M64 108Q70 124 84 124Q100 118 116 124Q130 124 136 108C136 134 118 150 100 158C82 150 64 134 64 108Z" fill="${c.bc ?? c.hc}" stroke="${ln}" stroke-width="1.6"/>`,
      short: `<path d="M64 106Q70 121 84 124Q100 119 116 124Q130 121 136 106C136 129 117 144 100 151C83 144 64 129 64 106Z" fill="${c.bc ?? c.hc}" stroke="${ln}" stroke-width="1.4"/>`,
      long: `<path d="M64 108Q70 124 84 124Q100 118 116 124Q130 124 136 108C140 140 126 176 100 188C74 176 60 140 64 108Z" fill="${c.bc ?? c.hc}" stroke="${ln}" stroke-width="1.6"/><path d="M84 150Q88 168 96 178M116 150Q112 168 104 178" stroke="${mix(c.bc ?? c.hc, '#120a30', 0.4)}" stroke-width="2" fill="none"/>`,
      handlebar: `<path d="M100 126Q90 121 80 129Q72 134 68 126Q69 139 82 136Q93 134 100 129Q107 134 118 136Q131 139 132 126Q128 134 120 129Q110 121 100 126Z" fill="${c.bc ?? c.hc}"/>`,
      goatee: `<path d="M90 138Q100 143 110 138Q109 152 100 158Q91 152 90 138Z" fill="${c.bc ?? c.hc}"/>`,
      moustache: `<path d="M100 126Q90 122 80 130Q92 133 100 129Q108 133 120 130Q110 122 100 126Z" fill="${c.bc ?? c.hc}"/>`,
    }[(c.beard || 'none') as 'none'] || '';
  const fc = `${cloth == 'hijab' ? '' : `<path d="M64 98Q54 94 56 106Q58 118 66 118ZM136 98Q146 94 144 106Q142 118 134 118Z" fill="${c.skin}"/><path d="M60 102Q58 108 63 113M140 102Q142 108 137 113" stroke="${sd}" stroke-width="2" fill="none"/>`}
 ${H.skull ? `<path d="M62 92Q54 41 100 39Q146 41 138 92Z" fill="${skin}"/>` : ''}${H.side ? `<path d="M61 98Q55 60 70 48L74 66Q66 78 66 98ZM139 98Q145 60 130 48L126 66Q134 78 134 98Z" fill="${c.hc}" opacity=".5"/>` : ''}
 <path d="${FACE}" fill="${c.skin}" ${flat && !H.skull ? `stroke="${ln}" stroke-width="2"` : ''}/>
 <g clip-path="url(#${id}f)"><path d="${fr}" transform="translate(2 6)" fill="${sd}" opacity=".6"/><path d="M137 84L136 110C134 126 116 140 100 147Q126 124 128 84Z" fill="${sd}" opacity=".4"/><ellipse cx="75" cy="122" rx="8" ry="4" fill="#ff6f7d" opacity=".32"/><ellipse cx="125" cy="122" rx="8" ry="4" fill="#ff6f7d" opacity=".32"/></g>${bd}
 ${eye(81, -1)}${eye(119, 1)}<path d="M100.6 119L98.4 123.4L101 124" fill="none" stroke="${sd}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${mo}
 ${['scar', 'freckles', 'paint', 'glasses', 'visor'].includes(c.extra) ? X(c.extra) : ''}${c.specs == 'none' ? '' : X(c.specs, c.specc, c.specc)}
 <g${under}><path d="${fr}" fill="${hf}" fill-rule="evenodd" stroke="${ln}" stroke-width="${H.plain ? 0 : 2.2}" stroke-linejoin="round"/>${shine}${folds}</g>${H.over ? `<path d="${H.over}" fill="${hf}" stroke="${ln}" stroke-width="2.2"/>` : ''}
 <path d="${br}" fill="none" stroke="${ln}" stroke-width="${{ soft: 3, thin: 1.8, thick: 5.4, none: 0 }[c.brows as 'soft'] ?? 3}" stroke-linecap="round"/>
 ${H.tie ? `<circle cx="${H.tie[0]}" cy="${H.tie[1]}" r="6" fill="${c.wc}"/>` : ''}${H.ties ? `<circle cx="58" cy="62" r="6" fill="${c.wc}"/><circle cx="142" cy="62" r="6" fill="${c.wc}"/>` : ''}
 ${['phones', 'horns', 'flower', 'crown'].includes(c.extra) ? X(c.extra) : ''}${['none', 'ears'].includes(hat) ? '' : X(hat, c.hatc)}`;
  if (flat) return { back: defs + bk, front: fc };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="100%" height="100%" aria-hidden="true">${defs}${bk}${cloth == 'hijab' ? '' : `<path d="M86 134H114V160Q100 172 86 160Z" fill="${c.skin}"/><path d="M86 140Q100 152 114 140V150Q100 160 86 152Z" fill="${sd}"/>`}${W}${cloth == 'hijab' ? `<path d="${H.back}" fill="${hd}"/>` : ''}${fc}</svg>`;
}
export const animeHead = (o: any) => anime(o, 1) as { back: string; front: string };
export const animeBust = (o: any) => anime(o) as string;
export const HAIRS = Object.keys(HAIR);
export const EXPRESSIONS = EXP;
