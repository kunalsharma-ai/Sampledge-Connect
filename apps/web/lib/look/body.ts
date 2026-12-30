import { animeHead } from './anime';
// Full-body 2D figure: a skeleton of joints. Every garment is drawn along the bones, so it fits every pose and body.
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
let N = 0;
let part = 0;
const R = Math.PI / 180,
  go = (p: any, a: any, l: any): any => [p[0] + Math.sin(a * R) * l, p[1] + Math.cos(a * R) * l],
  f = (n: any) => n.toFixed(1);
// upper arm, lower arm (viewer's left then right), upper leg, lower leg, lean, head tilt, lift. 0 = straight down, + = to the right
const POSE: any = {
  stand: [-14, -6, 14, 6, -5, -3, 5, 3, 0, 0],
  wave: [-14, -8, 128, 196, -5, -3, 5, 3, 0, 4],
  hips: [-46, 42, 46, -42, -9, -7, 9, 7, 0, 0],
  peace: [-14, -6, 36, 172, -3, -2, 8, 4, 0, -6],
  cheer: [-146, -172, 146, 172, -10, -6, 10, 6, 0, 0, 8],
  battle: [-78, -160, 64, 118, -34, -14, 30, 46, -6, 4],
  run: [-52, 40, 48, 140, -46, -88, 38, 14, 8, 2, 10],
  dance: [-104, -168, 70, 20, -8, 4, 36, -14, 8, -8],
  jump: [-124, -150, 124, 150, -40, 24, 34, -30, 0, 0, 40],
  think: [-18, 40, 30, 206, -5, -3, 6, 3, 0, 7],
};
function person(o: any = {}) {
  const id = 'b' + N++,
    c: any = {
      skin: '#f6cfae',
      hair: 'spiky',
      hc: '#2b2f55',
      eye: '#2f7bff',
      exp: 'calm',
      extra: 'none',
      beard: 'none',
      top: 'tee',
      tc: '#e8443a',
      tc2: '#ffffff',
      pat: 'plain',
      over: 'none',
      oc: '#2b3a8c',
      low: 'jeans',
      lc: '#2f4a86',
      shoe: 'sneakers',
      sc: '#ffffff',
      acc: 'none',
      ac: '#ffb52e',
      pose: 'stand',
      head: 78,
      build: 50,
      shoulder: 50,
      legs: 50,
      ...o,
    };
  const P: any = POSE[c.pose] || POSE.stand,
    ln = '#1a1436',
    sd = mix(c.skin, '#a2304c', 0.28),
    w = 0.8 + c.build / 250,
    S = 22 + c.shoulder * 0.16 + c.build * 0.05,
    L = 66 + c.legs * 0.36,
    HP = 13 + c.build * 0.05,
    arm = 43 + c.legs * 0.05;
  const C: any = [200, 236],
    lean = P[8],
    lift = P[10] || 0;
  C[1] += (50 - c.legs) * 0.7 + 14 - lift;
  const hip = go(C, lean * 0.6, 30),
    wst: any = [(C[0] + hip[0]) / 2, (C[1] + hip[1]) / 2],
    neck = go(C, 180 + lean, 52);
  const sh = (m: any): any => [neck[0] + m * S, neck[1] + 12],
    hp = (m: any): any => [hip[0] + m * HP, hip[1] + 2];
  const A = (m: any): any => {
      const i = m < 0 ? 0 : 2,
        s = sh(m),
        e = go(s, P[i], arm);
      return [s, e, go(e, P[i + 1], arm * 0.92)];
    },
    G = (m: any): any => {
      const i = m < 0 ? 4 : 6,
        s = hp(m),
        k = go(s, P[i], L);
      return [s, k, go(k, P[i + 1], L * 0.96)];
    };
  const AL = A(-1),
    AR = A(1),
    LL = G(-1),
    LR = G(1);
  const gy = Math.max(LL[2][1], LR[2][1]) + 17 + lift;
  // tapered limb through points with radii
  const seg = (a: any, b: any, r: any, q: any) => {
    const d = Math.atan2(b[1] - a[1], b[0] - a[0]),
      x = Math.sin(d),
      y = -Math.cos(d);
    return `M${f(a[0] + x * r)} ${f(a[1] + y * r)}L${f(b[0] + x * q)} ${f(b[1] + y * q)}A${f(q)} ${f(q)} 0 0 1 ${f(b[0] - x * q)} ${f(b[1] - y * q)}L${f(a[0] - x * r)} ${f(a[1] - y * r)}A${f(r)} ${f(r)} 0 0 1 ${f(a[0] + x * r)} ${f(a[1] + y * r)}Z`;
  };
  const cut = (p: any, t: any) => {
    if (t >= 2) return p;
    const i = Math.floor(t),
      u = t - i,
      a = p[i],
      b = p[i + 1],
      q = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    return i ? [p[0], p[1], q] : [p[0], q];
  };
  const limb = (p: any, r: any, col: any, o: any = {}) => {
    let d = '';
    for (let i = 1; i < p.length; i++) d += seg(p[i - 1], p[i], r[i - 1], r[i]);
    const k = o.sh ?? mix(col, '#160a35', 0.24),
      cid = id + 'c' + ++part;
    return `<path d="${d}" fill="${ln}" stroke="${ln}" stroke-width="4" stroke-linejoin="round"/><path d="${d}" fill="${o.fill || col}"/><clipPath id="${cid}"><path d="${d}"/></clipPath><g clip-path="url(#${cid})"><path d="M${p.map((q: any) => f(q[0] + r[0] * 0.72) + ' ' + f(q[1] + 1)).join('L')}" fill="none" stroke="${k}" stroke-width="${f(r[0] * 0.75)}" stroke-linejoin="round" opacity=".55"/></g>`;
  };
  const pt = c.pat == 'plain' ? c.tc : `url(#${id}p)`;
  const pats = {
    stripes: `<rect width="14" height="14" fill="${c.tc}"/><rect width="14" height="6" fill="${c.tc2}"/>`,
    dots: `<rect width="14" height="14" fill="${c.tc}"/><circle cx="7" cy="7" r="3" fill="${c.tc2}"/>`,
    checks: `<rect width="14" height="14" fill="${c.tc}"/><rect width="7" height="14" fill="${c.tc2}" opacity=".45"/><rect width="14" height="7" fill="${c.tc2}" opacity=".45"/>`,
    zigzag: `<rect width="14" height="14" fill="${c.tc}"/><path d="M0 10L7 3L14 10" fill="none" stroke="${c.tc2}" stroke-width="3"/>`,
  };
  const hand = (a: any) => {
    const d = Math.atan2(a[2][1] - a[1][1], a[2][0] - a[1][0]) / R - 90;
    const pc = c.pose == 'peace' && a == AR;
    return `<g transform="translate(${f(a[2][0])} ${f(a[2][1])}) rotate(${f(d)})"><path d="${pc ? 'M-6-2Q-7 8-5 10L-7 24Q-4 27-2 23L0 12L4 24Q8 26 8 22L5 8Q7 2 5-2Z' : 'M-6-3Q-8 6-7 11Q-6 19 0 19Q6 18 6.5 11Q7 4 5-3Z'}" fill="${c.skin}" stroke="${ln}" stroke-width="2.4" stroke-linejoin="round"/><path d="${a == AL ? 'M5 3Q11 6 9 13' : 'M-5 3Q-11 6-9 13'}" fill="none" stroke="${ln}" stroke-width="2.2" stroke-linecap="round"/></g>`;
  };
  const shoe = (g: any, m: any) => {
    const a = g[2],
      d = P[m < 0 ? 5 : 7] * 0.7,
      k = c.sc,
      kd = mix(k, '#160a35', 0.3),
      s = c.shoe,
      b =
        s == 'boots'
          ? `<path d="M-10-26H10L10 4H-10Z" fill="${k}" stroke="${ln}" stroke-width="2.6"/><path d="M-10-26H10V-20H-10Z" fill="${kd}"/>`
          : '';
    const top =
      s == 'sandals'
        ? `<path d="M-8-4L${m * 16} 9Q${m * 20} 14 ${m * 14} 14H${-m * 9}Z" fill="${c.skin}" stroke="${ln}" stroke-width="2.4"/><path d="M${-m * 8} 2L${m * 13} 10M${-m * 2}-3L${m * 3} 12" stroke="${k}" stroke-width="4.4"/>`
        : `<path d="M${-m * 10}-7Q0-3 ${m * 8}-7Q${m * 11} 1 ${m * 21} 4Q${m * 27} 8 ${m * 24} 14H${-m * 10}Q${-m * 13} 4 ${-m * 10}-7Z" fill="${k}" stroke="${ln}" stroke-width="2.6" stroke-linejoin="round"/>${s == 'sneakers' ? `<path d="M${m * 5} 0L${m * 11}-3M${m * 8} 5L${m * 14} 1" stroke="${kd}" stroke-width="2.2" stroke-linecap="round"/><path d="M${-m * 9}-2Q${-m * 2} 8 ${m * 6} 8" fill="none" stroke="${c.ac}" stroke-width="3"/>` : s == 'formal' ? `<path d="M${m * 13} 3Q${m * 11} 9 ${m * 14} 13" stroke="${kd}" stroke-width="2" fill="none"/>` : ''}`;
    return `<g transform="translate(${f(a[0])} ${f(a[1])}) rotate(${f(-d)})">${b}${top}<path d="M${-m * 11} 13H${m * 25}V${s == 'sneakers' ? 18 : 16}H${-m * 11}Z" fill="${s == 'sneakers' ? '#fff' : kd}" stroke="${ln}" stroke-width="2.2" stroke-linejoin="round"/></g>`;
  };
  const low = c.low,
    leg: any = [14.5 * w, 10.5 * w, 8 * w],
    LEN = {
      jeans: 1.96,
      joggers: 1.86,
      formal: 1.98,
      shorts: 0.86,
      skirt: 0,
      pleated: 0,
      lehenga: 0,
      armor: 1.9,
    }[low as 'jeans'],
    wide = low == 'joggers' ? 3 : low == 'formal' ? 2 : low == 'shorts' ? 4 : 1.6;
  const legs = (g: any) =>
    limb(g, leg, c.skin, { sh: sd }) +
    (LEN
      ? limb(
          cut(g, LEN),
          LEN < 1
            ? [leg[0] + wide, leg[1] + wide + 4]
            : [leg[0] + wide, leg[1] + wide, leg[2] + wide + (low == 'joggers' ? -2 : 1)],
          c.lc,
        )
      : '') +
    (low == 'armor'
      ? `<circle cx="${f(g[1][0])}" cy="${f(g[1][1])}" r="${f(13 * w)}" fill="${c.ac}" stroke="${ln}" stroke-width="2.6"/>`
      : '') +
    (low == 'jeans'
      ? `<path d="M${f(g[2][0] - 9)} ${f(g[2][1] - 8)}l18 0" stroke="${mix(c.lc, '#ffffff', 0.4)}" stroke-width="4"/>`
      : '');
  const T: any = (len: any, flare = 0, ext = 0) => {
    const a = sh(-1),
      b = sh(1),
      h1 = hp(-1),
      h2 = hp(1),
      e = ext + 4,
      q = 12 * w + flare,
      y = len;
    return `M${f(neck[0] - 11)} ${f(neck[1] - 1)}Q${f(a[0] - 4)} ${f(a[1] - 9)} ${f(a[0] - e - 3)} ${f(a[1] + 2)}Q${f(a[0] - e)} ${f(a[1] + 18)} ${f(wst[0] - 17 * w - e + 1)} ${f(wst[1] - 4)}Q${f(h1[0] - q - ext)} ${f(h1[1] - 4)} ${f(h1[0] - q - ext - flare)} ${f(h1[1] + y)}Q${f(hip[0])} ${f(hip[1] + y + 9)} ${f(h2[0] + q + ext + flare)} ${f(h2[1] + y)}Q${f(h2[0] + q + ext)} ${f(h2[1] - 4)} ${f(wst[0] + 17 * w + e - 1)} ${f(wst[1] - 4)}Q${f(b[0] + e)} ${f(b[1] + 18)} ${f(b[0] + e + 3)} ${f(b[1] + 2)}Q${f(b[0] + 4)} ${f(b[1] - 9)} ${f(neck[0] + 11)} ${f(neck[1] - 1)}Q${f(neck[0])} ${f(neck[1] + 9)} ${f(neck[0] - 11)} ${f(neck[1] - 1)}Z`;
  };
  const cloth = (d: any, col: any, x = '') => {
    const cid = id + 't' + ++part;
    return `<path d="${d}" fill="${col}" stroke="${ln}" stroke-width="2.8" stroke-linejoin="round"/><clipPath id="${cid}"><path d="${d}"/></clipPath><g clip-path="url(#${cid})"><path d="${d}" transform="translate(-15 -4)" fill="none" stroke="#160a35" stroke-width="26" opacity="0"/><path d="M${f(neck[0] + S * 0.55)} ${f(neck[1] - 10)}Q${f(wst[0] + 6)} ${f(wst[1])} ${f(hip[0] + HP + 4)} ${f(hip[1] + 150)}H400V${f(neck[1] - 10)}Z" fill="#160a35" opacity=".2"/>${x}</g>`;
  };
  const top = c.top,
    SL =
      {
        tee: 0.62,
        tank: 0,
        shirt: 1.86,
        hoodie: 1.9,
        kurta: 1.84,
        polo: 0.6,
        armor: 0.5,
        crop: 0.4,
        robe: 1.7,
        gown: 0,
      }[top as 'tee'] ?? 0.6,
    TL =
      {
        tee: 12,
        tank: 10,
        shirt: 12,
        hoodie: 13,
        kurta: 62,
        polo: 12,
        armor: 14,
        crop: -20,
        robe: 52,
        gown: 44,
      }[top as 'tee'] ?? 12;
  const ar: any = [9.5 * w, 7.6 * w, 6.2 * w],
    over = c.over != 'none';
  const armOf = (a: any) =>
    limb(a, ar, c.skin, { sh: sd }) +
    hand(a) +
    (SL
      ? limb(
          cut(a, SL),
          SL < 1
            ? [ar[0] + 3.4, ar[1] + 5]
            : [ar[0] + 3, ar[1] + (top == 'robe' ? 5 : 3), ar[2] + (top == 'robe' ? 9 : 2.6)],
          c.tc,
          { fill: pt },
        )
      : '') +
    (top == 'armor'
      ? `<circle cx="${f(a[0][0])}" cy="${f(a[0][1])}" r="${f(16 * w)}" fill="${c.tc}" stroke="${ln}" stroke-width="2.8"/><path d="M${f(a[0][0] - 9)} ${f(a[0][1] - 3)}q9-10 18 0" stroke="${c.tc2}" stroke-width="4" fill="none" stroke-linecap="round"/>`
      : '') +
    (over && c.over != 'vest'
      ? limb(cut(a, 1.88), [ar[0] + 5, ar[1] + 5, ar[2] + 4.6], c.oc)
      : '') +
    ((['watch', 'bands'].includes(c.acc) && a == AL) || c.acc == 'bands'
      ? (() => {
          const q = cut(a, 1.74).at(-1),
            z = cut(a, 1.9).at(-1);
          return `<path d="M${f(q[0])} ${f(q[1])}L${f(z[0])} ${f(z[1])}" stroke="${ln}" stroke-width="${f(ar[2] * 2 + 7)}"/><path d="M${f(q[0])} ${f(q[1])}L${f(z[0])} ${f(z[1])}" stroke="${c.ac}" stroke-width="${f(ar[2] * 2 + 3)}"/>`;
        })()
      : '');
  const nx = neck[0],
    ny = neck[1],
    cx = wst[0];
  const det =
    {
      tee: `<path d="M${nx - 13} ${ny}Q${nx} ${ny + 14} ${nx + 13} ${ny}" fill="none" stroke="${c.tc2}" stroke-width="5"/>`,
      tank: `<path d="M${nx - 15} ${ny - 4}Q${nx} ${ny + 30} ${nx + 15} ${ny - 4}Z" fill="${c.skin}"/>`,
      crop: `<path d="M${nx - 13} ${ny}Q${nx} ${ny + 16} ${nx + 13} ${ny}" fill="none" stroke="${c.tc2}" stroke-width="5"/>`,
      shirt: `<path d="M${nx} ${ny + 4}L${cx} ${hip[1] + 20}" stroke="${mix(c.tc, '#160a35', 0.35)}" stroke-width="2"/>${[22, 40, 58].map((k) => `<circle cx="${f(nx + ((cx - nx) * k) / 60)}" cy="${f(ny + k)}" r="1.9" fill="${ln}"/>`).join('')}<path d="M${nx - 14} ${ny - 5}L${nx} ${ny + 12}L${nx - 15} ${ny + 16}ZM${nx + 14} ${ny - 5}L${nx} ${ny + 12}L${nx + 15} ${ny + 16}Z" fill="${c.tc2}" stroke="${ln}" stroke-width="2"/>`,
      polo: `<path d="M${nx} ${ny + 6}V${ny + 26}" stroke="${ln}" stroke-width="2"/><path d="M${nx - 14} ${ny - 5}L${nx} ${ny + 12}L${nx - 15} ${ny + 14}ZM${nx + 14} ${ny - 5}L${nx} ${ny + 12}L${nx + 15} ${ny + 14}Z" fill="${c.tc2}" stroke="${ln}" stroke-width="2"/>`,
      hoodie: `<path d="M${nx - 19} ${ny - 6}Q${nx - 22} ${ny + 16} ${nx} ${ny + 20}Q${nx + 22} ${ny + 16} ${nx + 19} ${ny - 6}Q${nx} ${ny + 16} ${nx - 19} ${ny - 6}Z" fill="${mix(c.tc, '#ffffff', 0.18)}" stroke="${ln}" stroke-width="2.4"/><path d="M${nx - 6} ${ny + 16}v17M${nx + 6} ${ny + 16}v14" stroke="${c.tc2}" stroke-width="2.8" stroke-linecap="round"/><path d="M${cx - 17} ${hip[1] - 8}L${cx - 11} ${hip[1] - 24}H${cx + 11}L${cx + 17} ${hip[1] - 8}Z" fill="${mix(c.tc, '#160a35', 0.14)}" stroke="${ln}" stroke-width="2"/>`,
      kurta: `<path d="M${nx} ${ny}V${ny + 38}" stroke="${c.tc2}" stroke-width="7"/><path d="M${nx - 13} ${ny}Q${nx} ${ny + 10} ${nx + 13} ${ny}" fill="none" stroke="${c.tc2}" stroke-width="5"/><path d="M0 ${hip[1] + TL - 1}H400" stroke="${c.tc2}" stroke-width="8"/>`,
      robe: `<path d="M${nx - 15} ${ny - 6}L${cx + 8} ${wst[1] + 4}M${nx + 15} ${ny - 6}L${cx - 3} ${wst[1] - 14}" stroke="${c.tc2}" stroke-width="8"/><path d="M${cx - 60} ${wst[1] + 7}H${cx + 60}" stroke="${ln}" stroke-width="17"/><path d="M${cx - 60} ${wst[1] + 7}H${cx + 60}" stroke="${c.ac}" stroke-width="13"/>`,
      armor: `<path d="M${nx - 26} ${ny + 20}Q${nx} ${ny + 46} ${nx + 26} ${ny + 20}" fill="none" stroke="${c.tc2}" stroke-width="5"/><path d="M${nx} ${ny + 28}l9 11l-9 13l-9-13Z" fill="${c.ac}" stroke="${ln}" stroke-width="2"/><path d="M${cx - 60} ${hip[1] - 6}H${cx + 60}" stroke="${mix(c.tc, '#160a35', 0.5)}" stroke-width="11"/>`,
      gown: `<path d="M${nx - 15} ${ny - 4}Q${nx} ${ny + 24} ${nx + 15} ${ny - 4}Z" fill="${c.skin}"/><path d="M${cx - 60} ${wst[1] + 3}H${cx + 60}" stroke="${c.tc2}" stroke-width="7"/>`,
    }[top as 'tee'] || '';
  const mid = [(LL[1][0] + LR[1][0]) / 2, (LL[1][1] + LR[1][1]) / 2];
  const sk = (len: any, fl: any) => {
    const a = hp(-1),
      b = hp(1),
      q = 11 * w,
      yy = hip[1] + len;
    return `M${f(a[0] - q)} ${f(wst[1] + 2)}H${f(b[0] + q)}Q${f(b[0] + q + fl * 0.5)} ${f((wst[1] + yy) / 2)} ${f(b[0] + q + fl + lean)} ${f(yy)}Q${f(hip[0])} ${f(yy + 15)} ${f(a[0] - q - fl + lean)} ${f(yy)}Q${f(a[0] - q - fl * 0.5)} ${f((wst[1] + yy) / 2)} ${f(a[0] - q)} ${f(wst[1] + 2)}Z`;
  };
  const plts = (n: any, sp: any, yy: any) =>
    `<g stroke="${mix(c.lc, '#160a35', 0.4)}" stroke-width="2.2">${Array.from(
      { length: n },
      (_, i) => {
        const u = (i + 1) / (n + 1) - 0.5;
        return `<path d="M${f(hip[0] + u * 46)} ${f(wst[1] + 8)}L${f(hip[0] + u * sp)} ${f(yy)}"/>`;
      },
    ).join('')}</g>`;
  const skirt =
    low == 'skirt'
      ? cloth(sk(44, 12), c.lc)
      : low == 'pleated'
        ? cloth(
            sk(40, 24),
            c.lc,
            plts(7, 104, hip[1] + 60) +
              `<path d="M60 ${hip[1] + 37}H340" stroke="${c.tc2}" stroke-width="4"/>`,
          )
        : low == 'lehenga'
          ? cloth(
              sk(L * 1.72, 46),
              c.lc,
              plts(5, 150, hip[1] + L * 1.9) +
                `<path d="M40 ${f(hip[1] + L * 1.68)}Q200 ${f(hip[1] + L * 1.68 + 17)} 360 ${f(hip[1] + L * 1.68)}" fill="none" stroke="${c.ac}" stroke-width="12"/><path d="M40 ${f(hip[1] + L * 1.42)}Q200 ${f(hip[1] + L * 1.42 + 16)} 360 ${f(hip[1] + L * 1.42)}" fill="none" stroke="${c.tc2}" stroke-width="4"/>`,
            )
          : '';
  const gown = top == 'gown' ? cloth(T(46, 16), pt, det + plts(5, 120, hip[1] + 70)) : '';
  const Ot = { jacket: 12, blazer: 20, coat: 84, vest: 10 }[c.over as 'jacket'];
  const ov = over
    ? (() => {
        const d = T(Ot, c.over == 'coat' ? 9 : 0, 4),
          cid = id + 'o',
          gap = c.over == 'blazer' ? 10 : 14;
        const hole = `M${nx - 12} ${ny - 8}L${nx + 12} ${ny - 8}L${f(cx + gap)} ${f(wst[1] - 2)}L${f(cx + gap + (c.over == 'coat' ? 10 : 4))} ${hip[1] + Ot + 30}H${f(cx - gap - (c.over == 'coat' ? 10 : 4))}L${f(cx - gap)} ${f(wst[1] - 2)}Z`;
        return `<mask id="${cid}"><rect width="400" height="560" fill="#fff"/><path d="${hole}" fill="#000"/></mask><g mask="url(#${cid})">${cloth(d, c.oc)}</g><path d="M${nx - 13} ${ny - 3}L${f(cx - gap)} ${f(wst[1] - 2)}L${f(cx - gap - (c.over == 'coat' ? 10 : 4))} ${f(hip[1] + Ot + 3)}M${nx + 13} ${ny - 3}L${f(cx + gap)} ${f(wst[1] - 2)}L${f(cx + gap + (c.over == 'coat' ? 10 : 4))} ${f(hip[1] + Ot + 3)}" fill="none" stroke="${ln}" stroke-width="2.8" stroke-linejoin="round"/>${c.over == 'vest' ? '' : `<path d="M${nx - 13} ${ny - 5}L${nx - 23} ${ny + 20}L${nx - 15} ${ny + 24}L${f(cx - gap)} ${f(wst[1] - 6)}ZM${nx + 13} ${ny - 5}L${nx + 23} ${ny + 20}L${nx + 15} ${ny + 24}L${f(cx + gap)} ${f(wst[1] - 6)}Z" fill="${mix(c.oc, '#ffffff', 0.2)}" stroke="${ln}" stroke-width="2.2" stroke-linejoin="round"/>`}`;
      })()
    : '';
  const back =
    {
      cape: `<path d="M${nx - S - 2} ${ny + 8}Q${nx - S - 50} ${hip[1] + 40} ${nx - S - 38} ${hip[1] + L * 1.5}Q${nx - 30} ${hip[1] + L * 1.34} ${nx} ${hip[1] + L * 1.55}Q${nx + 34} ${hip[1] + L * 1.34} ${nx + S + 38} ${hip[1] + L * 1.5}Q${nx + S + 50} ${hip[1] + 40} ${nx + S + 2} ${ny + 8}Z" fill="${c.ac}" stroke="${ln}" stroke-width="3" stroke-linejoin="round"/><path d="M${nx - S - 24} ${hip[1] + 90}Q${nx - S - 10} ${hip[1]} ${nx - S + 4} ${ny + 40}M${nx + S + 24} ${hip[1] + 90}Q${nx + S + 10} ${hip[1]} ${nx + S - 4} ${ny + 40}" stroke="#160a35" opacity=".3" stroke-width="6" fill="none"/>`,
      wings: [-1, 1]
        .map(
          (m) =>
            `<g transform="translate(${nx + m * 8} ${ny + 26}) scale(${m} 1)"><path d="M0 0Q40-86 128-84Q122-62 108-52Q124-50 130-46Q116-22 94-18Q106-12 110-6Q84 18 52 14Q62 22 62 28Q26 36 0 14Z" fill="${mix(c.ac, '#ffffff', 0.55)}" stroke="${ln}" stroke-width="3" stroke-linejoin="round"/><path d="M12-2Q50-50 104-54M16 6Q56-18 92-18M18 12Q34 16 50 14" fill="none" stroke="${c.ac}" stroke-width="4" stroke-linecap="round"/></g>`,
        )
        .join(''),
      bag: `<rect x="${nx - S - 9}" y="${ny + 4}" width="${2 * S + 18}" height="84" rx="22" fill="${c.ac}" stroke="${ln}" stroke-width="3"/>`,
      sword: `<g transform="translate(${nx + 6} ${ny + 46}) rotate(38)"><path d="M-5-104L0-114L5-104V46H-5Z" fill="#e9eef8" stroke="${ln}" stroke-width="2.6"/><path d="M0-108V46" stroke="#9fb0cf" stroke-width="3"/></g><g transform="translate(${nx + 6} ${ny + 46}) rotate(218)"><path d="M-15 0H15V8H-15Z" transform="translate(0 -56)" fill="${c.ac}" stroke="${ln}" stroke-width="2.6"/><path d="M-4-56H4V-88H-4Z" fill="#5a2a3a" stroke="${ln}" stroke-width="2.6"/></g>`,
    }[c.acc as 'cape'] || '';
  const fr =
    {
      bag: `<path d="M${nx - S + 7} ${ny + 4}Q${nx - S + 12} ${wst[1] - 10} ${nx - S + 4} ${wst[1]}M${nx + S - 7} ${ny + 4}Q${nx + S - 12} ${wst[1] - 10} ${nx + S - 4} ${wst[1]}" stroke="${ln}" stroke-width="10" fill="none"/><path d="M${nx - S + 7} ${ny + 4}Q${nx - S + 12} ${wst[1] - 10} ${nx - S + 4} ${wst[1]}M${nx + S - 7} ${ny + 4}Q${nx + S - 12} ${wst[1] - 10} ${nx + S - 4} ${wst[1]}" stroke="${c.ac}" stroke-width="6" fill="none"/>`,
      scarf: `<path d="M${nx - 19} ${ny - 10}Q${nx} ${ny + 7} ${nx + 19} ${ny - 10}Q${nx + 26} ${ny + 2} ${nx + 19} ${ny + 9}Q${nx} ${ny + 21} ${nx - 19} ${ny + 9}Q${nx - 26} ${ny + 2} ${nx - 19} ${ny - 10}ZM${nx + 8} ${ny + 12}L${nx + 22} ${ny + 8}L${nx + 27} ${ny + 58}L${nx + 12} ${ny + 60}Z" fill="${c.ac}" stroke="${ln}" stroke-width="2.6" stroke-linejoin="round"/>`,
      tie: `<path d="M${nx - 5} ${ny + 6}H${nx + 5}L${nx + 4} ${ny + 13}L${nx + 8} ${ny + 50}L${nx} ${ny + 60}L${nx - 8} ${ny + 50}L${nx - 4} ${ny + 13}Z" fill="${c.ac}" stroke="${ln}" stroke-width="2"/>`,
      chain: `<path d="M${nx - 14} ${ny}Q${nx} ${ny + 44} ${nx + 14} ${ny}" stroke="${c.ac}" stroke-width="3.6" stroke-dasharray="5 2.4" fill="none"/><circle cx="${nx}" cy="${ny + 25}" r="6" fill="${c.ac}" stroke="${ln}" stroke-width="2"/>`,
      cape: `<circle cx="${nx - 19}" cy="${ny + 5}" r="6" fill="#ffd257" stroke="${ln}" stroke-width="2"/><circle cx="${nx + 19}" cy="${ny + 5}" r="6" fill="#ffd257" stroke="${ln}" stroke-width="2"/><path d="M${nx - 19} ${ny + 5}Q${nx} ${ny + 18} ${nx + 19} ${ny + 5}" stroke="#ffd257" stroke-width="3" fill="none"/>`,
    }[c.acc as 'bag'] || '';
  const hs = 0.42 + c.head * 0.0068,
    Hd = animeHead({ ...c, wc: c.ac, cloth: c.ac }),
    ht = `translate(${f(nx)} ${f(ny + 2)}) rotate(${lean * 0.4 + P[9]}) scale(${f(hs * 100) / 100}) translate(-100 -158)`;
  const up = (a: any) => a[2][1] < a[0][1] + 6 || c.pose == 'hips' || c.pose == 'think';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${o.crop == 'face' ? `${f(nx - 74)} ${f(ny - 146)} 148 148` : o.crop == 'half' ? `${f(nx - 112)} ${f(ny - 152)} 224 224` : o.crop == 'legs' ? `${f(hip[0] - 110)} ${f(hip[1] - 40)} 220 260` : o.crop == 'feet' ? `${f((LL[2][0] + LR[2][0]) / 2 - 60)} ${f(gy - 78)} 120 92` : o.crop == 'body' ? `${f(nx - 85)} ${f(ny - 26)} 170 170` : '20 26 360 480'}" preserveAspectRatio="xMidYMid meet" width="100%" height="100%" role="img" aria-label="Full-body character"><defs>${(pats as any)[c.pat] ? `<pattern id="${id}p" width="14" height="14" patternUnits="userSpaceOnUse">${(pats as any)[c.pat]}</pattern>` : ''}</defs>${o.crop && o.crop != 'full' ? '' : `<ellipse cx="200" cy="${f(gy)}" rx="${lift ? 46 : 72}" ry="11" fill="#0b0620" opacity=".28"/>`}<g class="${o.idle ? 'idle' : ''}">
 ${back}<g transform="${ht}">${Hd.back}</g>
 ${legs(LL)}${shoe(LL, -1)}${legs(LR)}${shoe(LR, 1)}
 ${up(AL) ? '' : ''}<path d="M${f(nx - 9)} ${f(ny - 14)}H${f(nx + 9)}L${f(nx + 11)} ${f(ny + 8)}Q${f(nx)} ${f(ny + 18)} ${f(nx - 11)} ${f(ny + 8)}Z" fill="${sd}" stroke="${ln}" stroke-width="2.4"/>
 ${['kurta', 'robe'].includes(top) ? skirt : ''}${top == 'crop' ? `<path d="${T(6)}" fill="${c.skin}" stroke="${ln}" stroke-width="2.4"/>` : ''}${over ? '' : (up(AL) ? '' : armOf(AL)) + (up(AR) ? '' : armOf(AR))}
 ${['kurta', 'robe', 'gown'].includes(top) ? '' : cloth(`M${f(hp(-1)[0] - 13 * w)} ${f(wst[1] + 6)}H${f(hp(1)[0] + 13 * w)}L${f(hp(1)[0] + 15 * w)} ${f(hip[1] + 12)}Q${f(hip[0])} ${f(hip[1] + 26)} ${f(hp(-1)[0] - 15 * w)} ${f(hip[1] + 12)}Z`, LEN ? c.lc : c.lc)}
 ${top == 'gown' ? gown : cloth(T(TL, top == 'kurta' || top == 'robe' ? 6 : 0), pt, det)}${['kurta', 'robe', 'gown'].includes(top) ? '' : skirt}
 ${over ? (up(AL) ? '' : armOf(AL)) + (up(AR) ? '' : armOf(AR)) : ''}${ov}${fr}
 <path d="M${f(nx - 8.5)} ${f(ny - 16)}H${f(nx + 8.5)}V${f(ny + 1)}Q${f(nx)} ${f(ny + 10)} ${f(nx - 8.5)} ${f(ny + 1)}Z" fill="${c.skin}"/><path d="M${f(nx - 8.5)} ${f(ny - 12)}H${f(nx + 8.5)}V${f(ny - 7)}Q${f(nx)} ${f(ny + 3)} ${f(nx - 8.5)} ${f(ny - 7)}Z" fill="${sd}"/>
 ${c.pose != 'think' ? (up(AL) ? armOf(AL) : '') + (up(AR) ? armOf(AR) : '') : up(AL) ? armOf(AL) : ''}<g transform="${ht}">${Hd.front}</g>${c.pose == 'think' && up(AR) ? armOf(AR) : ''}</g></svg>`;
}
export { person };
export const POSES = Object.keys(POSE);
