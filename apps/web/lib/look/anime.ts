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
const HAIR: any = {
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
  const eyeAt = (x: any, m: any) => {
    const closed = c.exp == 'happy' || (c.exp == 'wink' && m < 0);
    if (closed)
      return `<path d="M${x - 9} 111Q${x} 98 ${x + 9} 111" fill="none" stroke="${ln}" stroke-width="3.4" stroke-linecap="round"/>`;
    const top =
      c.exp == 'bold'
        ? `M${x - 10 * m} 98.5L${x + 11 * m} 95.5`
        : c.exp == 'cool'
          ? `M${x - 10 * m} 103L${x + 11.5 * m} 101.5`
          : `M${x - 10 * m} 101Q${x} 91.5 ${x + 11 * m} 99`;
    const up = c.exp == 'cool' ? 102 : c.exp == 'bold' ? 97 : 96;
    return `<clipPath id="${id}e${m}"><path d="M${x - 10} ${up + 3}Q${x} ${up - 3} ${x + 10} ${up + 3}Q${x + 9} 119 ${x} 119.5Q${x - 9} 119 ${x - 10} ${up + 3}Z"/></clipPath><g clip-path="url(#${id}e${m})"><rect x="${x - 12}" y="88" width="24" height="34" fill="#fff"/><rect x="${x - 12}" y="88" width="24" height="${up - 81}" fill="${sd}" opacity=".35"/><ellipse cx="${x - m * 0.6}" cy="108" rx="7.2" ry="10.6" fill="url(#${id}i)"/><ellipse cx="${x - m * 0.6}" cy="107" rx="3.1" ry="5" fill="${mix(c.eye, '#0b0620', 0.82)}"/><ellipse cx="${x - m * 0.6}" cy="115" rx="4.2" ry="2.6" fill="#fff" opacity=".45"/><circle cx="${x - 3}" cy="103" r="3" fill="#fff"/><circle cx="${x + 3.4}" cy="111.5" r="1.4" fill="#fff"/></g><path d="${top}" fill="none" stroke="${ln}" stroke-width="4" stroke-linecap="round"/><path d="M${x + 10.4 * m} ${up + 2}L${x + 13.6 * m} ${up - 2}" stroke="${ln}" stroke-width="2.6" stroke-linecap="round"/><path d="M${x - 4} 120.4Q${x + 3 * m} 121.6 ${x + 7 * m} 118.6" stroke="${ln}" stroke-width="1.3" fill="none" opacity=".7"/>`;
  };
  const br = {
    bold: 'M70 88L92 94M130 88L108 94',
    cool: 'M71 93L91 94M129 91L109 94',
    happy: 'M71 88Q80 82 90 87M129 88Q120 82 110 87',
    wink: 'M71 90Q80 85 90 89M129 87Q120 81 110 86',
    calm: 'M71 90Q80 85 91 88M129 90Q120 85 109 88',
  }[c.exp as 'bold'];
  const mo = {
    bold: '<path d="M91 131Q102 134 111 129Q108 138 100 138Q93 137 91 131Z" fill="#7c1f35"/><path d="M93 131.6Q102 134 109 130.6L108 133Q101 135 94 133.6Z" fill="#fff"/>',
    happy:
      '<path d="M88 128Q100 133 112 128Q111 142 100 142Q89 142 88 128Z" fill="#8a2038"/><path d="M89 129Q100 134 111 129L110.6 132Q100 136 89.4 132Z" fill="#fff"/><path d="M93 139Q100 134 107 139Q104 142 100 142Q96 142 93 139Z" fill="#ff7f8d"/>',
    cool: '<path d="M93 133Q102 135 110 129.6" fill="none" stroke="#7c2a3c" stroke-width="2.4" stroke-linecap="round"/>',
    wink: '<path d="M91 130Q100 138 110 129" fill="none" stroke="#7c2a3c" stroke-width="2.6" stroke-linecap="round"/><path d="M101 134.6a4 4 0 0 0 7-2.4z" fill="#ff7f8d"/>',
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
  const X =
    {
      none: '',
      scar: `<path d="M120 116L130 126M123 124L128 119" stroke="${sd}" stroke-width="2.6" stroke-linecap="round"/>`,
      freckles: `<g fill="${sd}"><circle cx="74" cy="121" r="1.4"/><circle cx="79" cy="124" r="1.4"/><circle cx="84" cy="121" r="1.4"/><circle cx="116" cy="121" r="1.4"/><circle cx="121" cy="124" r="1.4"/><circle cx="126" cy="121" r="1.4"/></g>`,
      glasses: `<g fill="#ffffff22" stroke="${ln}" stroke-width="2.8"><rect x="67" y="97" width="28" height="24" rx="10"/><rect x="105" y="97" width="28" height="24" rx="10"/><path d="M95 106Q100 103 105 106" fill="none"/></g>`,
      paint: `<path d="M66 116L82 120L68 122ZM134 116L118 120L132 122Z" fill="${c.wc}"/>`,
      phones: `<path d="M54 100Q48 34 100 32Q152 34 146 100" fill="none" stroke="#20264a" stroke-width="7"/><rect x="44" y="90" width="17" height="30" rx="8" fill="${c.wc}"/><rect x="139" y="90" width="17" height="30" rx="8" fill="${c.wc}"/><rect x="47" y="94" width="5" height="20" rx="2.5" fill="#fff" opacity=".5"/>`,
      ears: `<path d="M58 62L54 20L88 44ZM142 62L146 20L112 44Z" fill="${c.hc}"/><path d="M63 54L60 32L79 45ZM137 54L140 32L121 45Z" fill="#ff9db5"/>`,
      horns: `<path d="M70 52Q48 42 54 16Q64 32 86 42ZM130 52Q152 42 146 16Q136 32 114 42Z" fill="#fff1d6"/><path d="M70 52Q56 42 54 16Q60 40 78 46Z" fill="#d9b48a"/>`,
      flower: `<g transform="translate(134 66)">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-8" rx="6" ry="8" fill="#ffd3e4" transform="rotate(${a})"/>`).join('')}<circle r="4.6" fill="#ffb52e"/></g>`,
      crown: `<path d="M72 46L66 20L84 32L100 12L116 32L134 20L128 46Q100 36 72 46Z" fill="#ffc53a"/><path d="M72 46Q100 36 128 46L127 39Q100 30 73 39Z" fill="#e58f12"/><circle cx="100" cy="27" r="4" fill="#fff"/>`,
      visor: `<path d="M60 98Q100 88 140 98L137 116Q118 122 104 113H96Q82 122 63 116Z" fill="${c.eye}" opacity=".88"/><path d="M66 100Q90 94 98 95L82 116Q70 117 65 113Z" fill="#fff" opacity=".45"/>`,
    }[c.extra as 'none'] || '';
  const fr = H.front(),
    shine = cloth
      ? ''
      : `<g clip-path="url(#${id}h)"><path d="M58 76Q100 46 142 74L142 82Q100 56 58 84Z" fill="${hl}" opacity=".75"/><path d="M56 118Q64 80 100 70Q80 60 56 70ZM128 40Q150 60 146 120L134 90Q138 60 120 42Z" fill="${hd}" opacity=".45"/></g>`;
  const folds =
    cloth == 'turban'
      ? `<g fill="none" stroke="${hd}" stroke-width="2.4" stroke-linecap="round"><path d="M60 78Q84 44 142 50M66 58Q92 34 132 38M58 84Q74 62 100 58Q126 60 143 78"/></g><path d="M100 60L92 46L100 34L108 46Z" fill="#ffd257"/>`
      : cloth == 'hijab'
        ? `<g fill="none" stroke="${hd}" stroke-width="2.4" stroke-linecap="round" opacity=".7"><path d="M58 128Q74 158 104 162M142 60Q152 98 136 136M52 112Q58 150 88 176"/></g>`
        : '';
  const defs = `<defs><linearGradient id="${id}i" x1="0" y1="0" x2="0" y2="1"><stop offset=".1" stop-color="${mix(c.eye, '#0b0620', 0.6)}"/><stop offset=".62" stop-color="${c.eye}"/><stop offset="1" stop-color="${mix(c.eye, '#ffffff', 0.6)}"/></linearGradient><clipPath id="${id}h"><path d="${fr}"/></clipPath><clipPath id="${id}f"><path d="M63 84C62 56 138 56 137 84L136 110C134 126 116 140 100 147C84 140 66 126 64 110Z"/></clipPath></defs>`;
  const bk =
    (H.back
      ? `<path d="${H.back}" fill="${hd}" stroke="${ln}" stroke-width="2.4" stroke-linejoin="round"/>`
      : '') + (c.extra == 'ears' ? X : '');
  const bd =
    {
      none: '',
      stubble: `<path d="M65 114Q80 128 100 124Q120 128 135 114C133 128 116 140 100 147C84 140 67 128 65 114Z" fill="${c.hc}" opacity=".28"/>`,
      beard: `<path d="M64 108Q70 124 84 124Q100 118 116 124Q130 124 136 108C136 134 118 150 100 158C82 150 64 134 64 108Z" fill="${c.hc}" stroke="${ln}" stroke-width="1.6"/>`,
      goatee: `<path d="M90 138Q100 143 110 138Q109 152 100 158Q91 152 90 138Z" fill="${c.hc}"/>`,
      moustache: `<path d="M100 126Q90 122 80 130Q92 133 100 129Q108 133 120 130Q110 122 100 126Z" fill="${c.hc}"/>`,
    }[(c.beard || 'none') as 'none'] || '';
  const fc = `${cloth == 'hijab' ? '' : `<path d="M64 98Q54 94 56 106Q58 118 66 118ZM136 98Q146 94 144 106Q142 118 134 118Z" fill="${c.skin}"/><path d="M60 102Q58 108 63 113M140 102Q142 108 137 113" stroke="${sd}" stroke-width="2" fill="none"/>`}
 <path d="M63 84C62 56 138 56 137 84L136 110C134 126 116 140 100 147C84 140 66 126 64 110Z" fill="${c.skin}" ${flat ? `stroke="${ln}" stroke-width="2"` : ''}/>
 <g clip-path="url(#${id}f)"><path d="${fr}" transform="translate(2 6)" fill="${sd}" opacity=".6"/><path d="M137 84L136 110C134 126 116 140 100 147Q126 124 128 84Z" fill="${sd}" opacity=".4"/><ellipse cx="75" cy="122" rx="8" ry="4" fill="#ff6f7d" opacity=".32"/><ellipse cx="125" cy="122" rx="8" ry="4" fill="#ff6f7d" opacity=".32"/></g>${bd}
 ${eyeAt(81, -1)}${eyeAt(119, 1)}<path d="M100.6 119L98.4 123.4L101 124" fill="none" stroke="${sd}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${mo}
 ${['scar', 'freckles', 'paint', 'glasses', 'visor'].includes(c.extra) ? X : ''}
 <path d="${fr}" fill="${hc}" fill-rule="evenodd" stroke="${ln}" stroke-width="2.2" stroke-linejoin="round"/>${shine}${folds}
 <path d="${br}" fill="none" stroke="${ln}" stroke-width="3" stroke-linecap="round"/>
 ${H.tie ? `<circle cx="${H.tie[0]}" cy="${H.tie[1]}" r="6" fill="${c.wc}"/>` : ''}${H.ties ? `<circle cx="58" cy="62" r="6" fill="${c.wc}"/><circle cx="142" cy="62" r="6" fill="${c.wc}"/>` : ''}
 ${['phones', 'horns', 'flower', 'crown'].includes(c.extra) ? X : ''}`;
  if (flat) return { back: defs + bk, front: fc };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="100%" height="100%" aria-hidden="true">${defs}${bk}${cloth == 'hijab' ? '' : `<path d="M86 134H114V160Q100 172 86 160Z" fill="${c.skin}"/><path d="M86 140Q100 152 114 140V150Q100 160 86 152Z" fill="${sd}"/>`}${W}${cloth == 'hijab' ? `<path d="${H.back}" fill="${hd}"/>` : ''}${fc}</svg>`;
}
export const animeHead = (o: any) => anime(o, 1) as { back: string; front: string };
export const animeBust = (o: any) => anime(o) as string;
export const HAIRS = Object.keys(HAIR);
export const EXPRESSIONS = EXP;
