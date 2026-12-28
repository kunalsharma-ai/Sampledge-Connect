import { isDarkColor, mixColor } from './card-art.js';
import { occasionTheme } from './card-studio.js';
import { emojiArtPath } from './creative-base.js';
import { onCreativeLibrary } from './creative-library.js';
import { allOccasions, greetingOccasion, type GreetingOccasion } from './greetings.js';
import type { HtmlCard } from './html-card.js';

/**
 * Ready-made HTML cards: one layout per entry here, each dressed for every occasion with the
 * colours, art and words of the card library. `email` layouts are tables with their styles in
 * place, which mail apps show as they are; the others move or open and are best in SampConnect.
 */
export const HTML_LAYOUTS = [
  { id: 'letter', name: 'Letter', email: true },
  { id: 'banner', name: 'Banner', email: true },
  { id: 'business', name: 'Business', email: true },
  { id: 'framed', name: 'Gold frame', email: true },
  { id: 'photo', name: 'Photo', email: true },
  { id: 'poster', name: 'Poster', email: true },
  { id: 'flip', name: '3D flip', email: false },
  { id: 'reveal', name: 'Open the gift', email: false },
  { id: 'night', name: 'Night lights', email: false },
  { id: 'garland', name: 'Garland', email: false },
] as const;
export type HtmlLayoutId = (typeof HTML_LAYOUTS)[number]['id'];

interface Look {
  a: string;
  b: string;
  c: string;
  /** The nth picture of the occasion. */
  pic: (n: number, size: number, style?: string) => string;
  title: string;
  msg: string;
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const SERIF = "Georgia,'Times New Roman',serif";
const SANS = 'Arial,Helvetica,sans-serif';
const table = (style: string, inner: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${style}"><tbody>${inner}</tbody></table>`;
const row = (style: string, inner: string, align = 'center') =>
  `<tr><td align="${align}" style="${style}">${inner}</td></tr>`;
/** Text that reads on a colour. */
const on = (bg: string) => (isDarkColor(bg) ? '#ffffff' : '#2a2233');
/** A colour dark enough for words on a light page. */
const ink = (c: string) => (isDarkColor(c) ? c : mixColor(c, '#000000', 0.55));

const LAYOUTS: Record<HtmlLayoutId, (t: Look) => string> = {
  letter: (t) =>
    table(
      `background:${mixColor(t.b, '#ffffff', 0.82)};min-height:533px`,
      row(
        'padding:28px 22px',
        table(
          `background:#ffffff;border-radius:16px;border-top:8px solid ${t.a}`,
          row('padding:30px 26px 6px', t.pic(0, 96)) +
            row(
              `padding:6px 26px;font-family:${SERIF};font-size:30px;line-height:1.2;color:${ink(t.a)}`,
              `<h1 style="margin:0;font-size:30px;font-weight:700">${t.title}</h1>`,
            ) +
            row(
              `padding:12px 28px 4px;font-family:${SERIF};font-size:16px;line-height:1.6;color:#4a4453`,
              `<p style="margin:0 0 10px">Dear {name},</p><p style="margin:0">${t.msg}</p>`,
              'left',
            ) +
            row(
              `padding:18px 28px 28px;font-family:${SERIF};font-size:16px;font-style:italic;color:${ink(t.a)}`,
              '<p style="margin:0">With warm wishes,</p><p style="margin:0">{from}</p>',
              'left',
            ),
        ),
      ),
    ),
  banner: (t) =>
    table(
      'background:#ffffff;min-height:533px',
      row(
        `padding:34px 20px;background-color:${t.a};background-image:linear-gradient(135deg,${t.a},${mixColor(t.a, t.b, 0.55)})`,
        `${t.pic(1, 58, 'vertical-align:middle')}${t.pic(0, 116, 'vertical-align:middle')}${t.pic(2, 58, 'vertical-align:middle')}`,
      ) +
        row(
          `padding:26px 26px 4px;font-family:${SANS};color:${ink(t.a)}`,
          `<h1 style="margin:0;font-size:32px;line-height:1.15;font-weight:800">${t.title}</h1>`,
        ) +
        row(
          `padding:10px 30px;font-family:${SANS};font-size:16px;line-height:1.6;color:#4b5563`,
          `<p style="margin:0 0 8px">Dear {name},</p><p style="margin:0">${t.msg}</p>`,
        ) +
        row(
          `padding:14px 30px 30px;font-family:${SANS};font-size:15px;font-weight:700;color:${ink(t.a)}`,
          '<p style="margin:0">{from}</p>',
        ),
    ),
  business: (t) =>
    table(
      'background:#f3f5f8;min-height:533px',
      row(
        'padding:22px 18px',
        table(
          'background:#ffffff;border:1px solid #dfe4ec',
          row(
            `padding:16px 24px;border-bottom:1px solid #dfe4ec;font-family:${SANS};font-size:15px;font-weight:700;letter-spacing:.5px;color:#1f2a3d`,
            `${t.pic(3, 26, 'vertical-align:middle;margin-right:10px')}<span>Your company name</span>`,
            'left',
          ) +
            row(
              `padding:30px 24px;background:${ink(t.a)};font-family:${SANS};color:#ffffff`,
              `<h1 style="margin:0;font-size:27px;line-height:1.25;font-weight:700">${t.title}</h1><div style="width:46px;height:4px;margin-top:14px;background:${t.b}"></div>`,
              'left',
            ) +
            row(
              `padding:24px 24px 8px;font-family:${SANS};font-size:15px;line-height:1.65;color:#3d4757`,
              `<p style="margin:0 0 10px">Dear {name},</p><p style="margin:0">${t.msg}</p>`,
              'left',
            ) +
            row(
              `padding:14px 24px 26px;font-family:${SANS};font-size:15px;line-height:1.5;color:#1f2a3d`,
              '<p style="margin:0">Kind regards,</p><p style="margin:0;font-weight:700">{from}</p>',
              'left',
            ),
        ),
      ),
    ),
  framed: (t) => {
    const deep = mixColor(ink(t.a), '#000000', 0.35);
    return table(
      `background:${deep};min-height:533px`,
      row(
        'padding:20px',
        table(
          'border:1px solid #d9b25f;min-height:490px',
          row(
            'padding:7px',
            table(
              'border:3px double #d9b25f;min-height:474px',
              row('padding:30px 20px 8px', t.pic(0, 88)) +
                row(
                  `padding:6px 22px;font-family:sc-cinzel,${SERIF};color:#e8c877`,
                  `<h1 style="margin:0;font-size:29px;line-height:1.25;font-weight:700">${t.title}</h1><div style="width:90px;height:1px;margin:16px auto 0;background:#d9b25f"></div>`,
                ) +
                row(
                  `padding:12px 24px;font-family:${SERIF};font-size:15px;line-height:1.65;color:#f6ecd6`,
                  `<p style="margin:0 0 8px">Dear {name},</p><p style="margin:0">${t.msg}</p>`,
                ) +
                row(
                  `padding:8px 24px 28px;font-family:${SERIF};font-size:15px;font-style:italic;color:#e8c877`,
                  '<p style="margin:0">{from}</p>',
                ),
            ),
          ),
        ),
      ),
    );
  },
  photo: (t) =>
    table(
      `background:${mixColor(t.c, '#ffffff', 0.4)};min-height:533px`,
      row(
        'padding:26px 24px 10px',
        table(
          'background:#ffffff;box-shadow:0 10px 30px rgba(30,20,50,.18)',
          row(
            'padding:12px 12px 0',
            table(
              `background:${mixColor(t.b, '#ffffff', 0.35)}`,
              // Swap this picture for a photo of your own.
              row('padding:26px 0', t.pic(0, 170, 'display:block;margin:0 auto')),
            ),
          ) +
            row(
              `padding:14px 14px 18px;font-family:sc-caveat,'Comic Sans MS',cursive;color:${ink(t.a)}`,
              `<h1 style="margin:0;font-size:32px;line-height:1.1;font-weight:700">${t.title}</h1>`,
            ),
        ),
      ) +
        row(
          `padding:12px 30px 26px;font-family:${SANS};font-size:15px;line-height:1.6;color:#4a4453`,
          `<p style="margin:0 0 6px">Dear {name},</p><p style="margin:0 0 10px">${t.msg}</p><p style="margin:0;font-weight:700">{from}</p>`,
        ),
    ),
  poster: (t) =>
    table(
      `background-color:${t.b};min-height:533px`,
      row(
        `padding:34px 26px 0;font-family:sc-archivo-black,Impact,${SANS};color:${on(t.b)}`,
        `<h1 style="margin:0;font-size:52px;line-height:1;font-weight:900;text-transform:uppercase">${t.title}</h1>`,
        'left',
      ) +
        row('padding:10px 20px', t.pic(0, 150), 'right') +
        row(
          `padding:20px 26px 28px;background:${ink(t.a)};font-family:${SANS};font-size:15px;line-height:1.55;color:#ffffff`,
          `<p style="margin:0 0 6px">Dear {name},</p><p style="margin:0 0 10px">${t.msg}</p><p style="margin:0;font-weight:700">{from}</p>`,
          'left',
        ),
    ),
  flip: (t) =>
    `<style>.fl{min-height:533px;display:flex;align-items:center;justify-content:center;perspective:1100px;background:radial-gradient(circle at 50% 30%,${mixColor(t.b, '#ffffff', 0.5)},${t.a})}.fl input{position:absolute;opacity:0}.fl label{display:block;position:relative;width:310px;height:430px;cursor:pointer;transform-style:preserve-3d;transition:transform 1.1s cubic-bezier(.3,1.3,.5,1);animation:sway 5s ease-in-out infinite}.fl input:checked+label{transform:rotateY(180deg);animation:none}.fl .side{position:absolute;inset:0;padding:28px 24px;border-radius:22px;backface-visibility:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;box-shadow:0 24px 50px rgba(0,0,0,.35)}.fl .front{background:linear-gradient(150deg,${ink(t.a)},${mixColor(ink(t.a), t.b, 0.4)});color:#ffffff}.fl .in{background:#fffdf8;color:#40384a;transform:rotateY(180deg);font:16px/1.6 ${SERIF}}.fl h1{margin:18px 0 0;font:700 34px/1.15 sc-playfair-display,${SERIF}}.fl .pop{transform:translateZ(60px)}.fl .hint{margin-top:22px;font:700 13px ${SANS};opacity:.85}@keyframes sway{50%{transform:rotateY(14deg) rotateX(4deg)}}</style><div class="fl"><input type="checkbox" id="turn" aria-label="Turn the card"><label for="turn"><div class="side front">${t.pic(0, 140).replace('<img', '<img class="pop"')}<h1>${t.title}</h1><span class="hint">Tap to turn</span></div><div class="side in"><p>Dear {name},</p><p>${t.msg}</p><p><b>{from}</b></p>${t.pic(1, 54)}</div></label></div>`,
  reveal: (t) =>
    `<style>.rv{position:relative;min-height:533px;overflow:hidden;background:linear-gradient(${mixColor(t.a, '#ffffff', 0.15)},${ink(t.a)});font-family:${SANS};text-align:center;color:#ffffff}.rv input{position:absolute;opacity:0}.rv .box{position:absolute;left:50%;bottom:90px;width:190px;height:150px;margin-left:-95px;cursor:pointer}.rv .base{position:absolute;inset:36px 8px 0;border-radius:6px;background:linear-gradient(90deg,transparent 42%,${t.c} 42% 58%,transparent 58%),${t.b};box-shadow:0 20px 36px rgba(0,0,0,.35)}.rv .lid{position:absolute;left:0;right:0;top:4px;height:40px;border-radius:6px;background:linear-gradient(90deg,transparent 43%,${t.c} 43% 57%,transparent 57%),${mixColor(t.b, '#ffffff', 0.2)};transition:transform 1s cubic-bezier(.3,1.4,.5,1);transform-origin:0 100%;animation:shake 2.4s infinite}.rv .hint{position:absolute;left:0;right:0;bottom:34px;font-weight:700;font-size:14px;transition:opacity .4s}.rv .card{position:absolute;left:26px;right:26px;top:26px;padding:22px 20px;border-radius:18px;background:#fffdf8;color:#3f3650;font-size:15px;line-height:1.55;opacity:0;transform:translateY(260px) scale(.3);transition:all 1s .25s cubic-bezier(.3,1.2,.5,1)}.rv h1{margin:8px 0;font:700 27px/1.15 sc-playfair-display,${SERIF};color:${ink(t.a)}}.rv .fly{position:absolute;left:50%;bottom:150px;margin-left:-22px;opacity:0;transition:all 1.4s .1s ease-out}.rv input:checked~.box .lid{transform:translate(-70px,-70px) rotate(-50deg);animation:none}.rv input:checked~.card{opacity:1;transform:none}.rv input:checked~.hint{opacity:0}.rv input:checked~.f1{opacity:1;transform:translate(-150px,60px) rotate(-30deg)}.rv input:checked~.f2{opacity:1;transform:translate(150px,50px) rotate(30deg)}.rv p{margin:0 0 8px}@keyframes shake{0%,70%,100%{transform:none}76%,88%{transform:rotate(-3deg)}82%,94%{transform:rotate(2deg)}}</style><div class="rv"><input type="checkbox" id="gift" aria-label="Open the gift"><label class="box" for="gift"><div class="base"></div><div class="lid"></div></label><div class="fly f1">${t.pic(1, 46)}</div><div class="fly f2">${t.pic(2, 46)}</div><div class="card">${t.pic(0, 74)}<h1>${t.title}</h1><p>Dear {name},</p><p>${t.msg}</p><p><b>{from}</b></p></div><div class="hint">Tap the gift to open it</div></div>`,
  night: (t) => {
    const stars = Array.from(
      { length: 26 },
      (_, i) =>
        `<i style="left:${(i * 37) % 100}%;top:${(i * 23) % 62}%;animation-delay:-${(i * 7) % 30}00ms"></i>`,
    ).join('');
    return `<style>.nt{position:relative;min-height:533px;overflow:hidden;background:linear-gradient(#0b1030,${mixColor(ink(t.a), '#0b1030', 0.45)} 70%,${mixColor(ink(t.a), t.b, 0.35)});text-align:center;color:#ffffff;font-family:${SANS}}.nt i{position:absolute;width:4px;height:4px;border-radius:50%;background:#fff6d8;animation:twinkle 3s infinite}.nt .art{position:relative;padding-top:44px;animation:hover 5s ease-in-out infinite}.nt h1{position:relative;margin:16px 24px 0;font:400 44px/1.1 sc-great-vibes,cursive;color:#ffe3a0;text-shadow:0 0 18px rgba(255,205,110,.65)}.nt .msg{position:relative;padding:16px 34px 34px;font-size:15px;line-height:1.65}.nt p{margin:0 0 8px}@keyframes twinkle{50%{opacity:.15;transform:scale(.6)}}@keyframes hover{50%{transform:translateY(-10px)}}</style><div class="nt">${stars}<div class="art">${t.pic(0, 130)}</div><h1>${t.title}</h1><div class="msg"><p>Dear {name},</p><p>${t.msg}</p><p><b>{from}</b></p></div></div>`;
  },
  garland: (t) => {
    const flags = Array.from(
      { length: 9 },
      (_, i) =>
        `<i style="background:${[t.a, t.b, mixColor(t.a, '#ffffff', 0.45)][i % 3]};animation-delay:-${i * 230}ms"></i>`,
    ).join('');
    return `<style>.gl{min-height:533px;overflow:hidden;background:${mixColor(t.c, '#ffffff', 0.35)};text-align:center;font-family:${SANS};color:#4a4453}.gl .line{display:flex;justify-content:space-between;padding:0 6px;border-top:3px solid ${ink(t.a)}}.gl i{width:38px;height:48px;clip-path:polygon(0 0,100% 0,50% 100%);transform-origin:50% 0;animation:swing 2.6s ease-in-out infinite}.gl .arts{padding:26px 0 0;display:flex;justify-content:center;align-items:flex-end;gap:10px}.gl .arts img{animation:hop 2.2s ease-in-out infinite}.gl .arts img:nth-child(2){animation-delay:-.7s}.gl .arts img:nth-child(3){animation-delay:-1.4s}.gl h1{margin:18px 22px 0;font:700 36px/1.1 sc-fredoka,${SANS};color:${ink(t.a)}}.gl .msg{padding:14px 32px 30px;font-size:16px;line-height:1.6}.gl p{margin:0 0 8px}@keyframes swing{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(7deg)}}@keyframes hop{50%{transform:translateY(-12px)}}</style><div class="gl"><div class="line">${flags}</div><div class="arts">${t.pic(1, 78)}${t.pic(0, 118)}${t.pic(2, 78)}</div><h1>${t.title}</h1><div class="msg"><p>Dear {name},</p><p>${t.msg}</p><p><b>{from}</b></p></div></div>`;
  },
};

export interface HtmlTemplate {
  /** `<occasion>.<layout>`. */
  id: string;
  name: string;
  occasion: GreetingOccasion;
  /** Null for a finished design from the Console. */
  layout: HtmlLayoutId | null;
  email: boolean;
  design?: HtmlCard;
}
/** Nothing that opens like a present or hangs flags over a loss. */
const QUIET: readonly HtmlLayoutId[] = ['letter', 'photo'];
const templatesOf = (o: GreetingOccasion): HtmlTemplate[] =>
  HTML_LAYOUTS.filter((l) => !o.quiet || QUIET.includes(l.id)).map((l) => ({
    id: `${o.id}.${l.id}`,
    name: `${o.name}, ${l.name}`,
    occasion: o,
    layout: l.id,
    email: l.email,
  }));
/** Every ready HTML card; a new list whenever the Console's library changes. */
export let HTML_TEMPLATES: readonly HtmlTemplate[] = [];

const TONE: Partial<Record<HtmlLayoutId, string>> = {
  business: 'formal',
  framed: 'formal',
  poster: 'playful',
  garland: 'playful',
  night: 'poetic',
};
/** A ready HTML card, with `{name}` and `{from}` where the names go. */
export function buildHtmlCard(
  occasionId: string,
  layout: HtmlLayoutId,
  names: { to?: string; from?: string } = {},
): HtmlCard {
  const o = greetingOccasion(occasionId) ?? greetingOccasion('best-wishes')!;
  const { a, b, c, art } = occasionTheme(o.id);
  const title = o.titles[0]!;
  const html = LAYOUTS[layout]({
    a,
    b,
    c,
    title: esc(title),
    msg: esc((o.messages.find((m) => m.tone === TONE[layout]) ?? o.messages[0]!).text),
    pic: (n, size, style) =>
      `<img src="${emojiArtPath(art[n % art.length]!, '3d')}" width="${size}" height="${size}" alt=""${style ? ` style="${style}"` : ''}>`,
  });
  return {
    title,
    occasion: o.id as HtmlCard['occasion'],
    html,
    shape: 'card',
    to: names.to ?? '',
    from: names.from ?? '',
  };
}

/** The card a template starts with. */
export const templateHtml = (
  t: HtmlTemplate,
  names: { to?: string; from?: string } = {},
): HtmlCard =>
  t.design
    ? { ...t.design, to: names.to ?? '', from: names.from ?? '' }
    : buildHtmlCard(t.occasion.id, t.layout!, names);

let hay = new Map<string, string>();
onCreativeLibrary((l) => {
  HTML_TEMPLATES = [
    ...l.designs.flatMap((d): HtmlTemplate[] =>
      d.creative.kind === 'html'
        ? [
            {
              id: `x.${d.id}`,
              name: d.name,
              occasion: greetingOccasion(d.occasionId) ?? greetingOccasion('best-wishes')!,
              layout: null,
              email: false,
              design: d.creative.card,
            },
          ]
        : [],
    ),
    ...allOccasions().flatMap(templatesOf),
  ];
  hay = new Map(
    HTML_TEMPLATES.map((t) => [
      t.id,
      `${t.name} ${t.occasion.keywords?.join(' ') ?? ''} ${t.email ? 'email' : 'animated 3d interactive'}`.toLowerCase(),
    ]),
  );
});
export const searchHtmlTemplates = (
  list: readonly HtmlTemplate[],
  query: string,
): HtmlTemplate[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((t) => words.every((w) => hay.get(t.id)!.includes(w)));
};

/** Where "Start with code" begins. */
export const HTML_START = `<style>
  .card { min-height: 533px; padding: 40px 28px; box-sizing: border-box;
    text-align: center; font-family: Georgia, serif; color: #3b2140;
    background: linear-gradient(160deg, #fff1f5, #ffe3c2); }
  .card h1 { font-size: 34px; margin: 24px 0 12px; animation: rise 1s ease-out; }
  @keyframes rise { from { opacity: 0; transform: translateY(20px); } }
</style>
<div class="card">
  <img src="/creative/emoji/3d/1f389.webp" width="120" alt="">
  <h1>Congratulations!</h1>
  <p>Dear {name},</p>
  <p>Write your message here.</p>
  <p><b>{from}</b></p>
</div>`;
