import {
  CARD_H,
  CARD_STYLES,
  CARD_W,
  CardDesignSchema,
  cardMedia,
  type CardDesign,
  type CardOpening,
  type CardPage,
  type CardStyleId,
} from './card.js';
import type { z } from 'zod';
import { isDarkColor, mixColor } from './card-art.js';
import { onCreativeLibrary, type OccasionLook } from './creative-library.js';
import { allOccasions, greetingOccasion, type GreetingOccasion } from './greetings.js';

export * from './card-art.js';

/**
 * The greeting library of the Creative Studio (docs/creative-studio.md → Cards). An occasion is
 * one line below: three colours, its emoji, what floats over it, its 3D object and its tune.
 * Every style turns that line and the occasion's own words into a finished card, so a new
 * occasion brings a full set of cards with it. Loaded only when the studio opens.
 */

type Input = z.input<typeof CardDesignSchema>;
type LayerInput = Input['pages'][number]['layers'][number];
type Theme = OccasionLook;

// id | deep, bright, light | emoji (first is the main one) | ambient (or falling/rising emoji) | 3D object | tune
const THEMES = `
diwali|7a1f5c ff8f1f ffe08a|🪔 ✨ 🎆 🌼 🎇|fireworks|lantern|utsav
holi|7b2ff7 ff3d81 ffe14d|🎨 🌈 💦 🌸 🥳|confetti|orbit|utsav
raksha-bandhan|8a1538 f0a02b ffe3b3|🧵 🎁 🍬 🌸 💛|sparkle|gift|utsav
janmashtami|12397a 1fa7a0 ffdf80|🪈 🦚 🧈 🪷 ✨|sparkle|orbit|raga
ganesh-chaturthi|a62108 ffa21a ffe7a8|🌺 🪔 🥥 🌼 🙏|fall 🌺 🌼|coin|utsav
navratri|9c1457 ff7a1a ffe066|💃 🪔 🌺 🥁 ✨|confetti|orbit|utsav
durga-puja|9b1010 ff9f2e ffe2b0|🪷 🔱 🥁 🌺 🪔|fall 🌺|coin|utsav
dussehra|8c2f00 ffb01f ffe8a3|🏹 🔥 🌼 ✨ 🪔|fireworks|star|utsav
bhai-dooj|7c1d6f ff9e44 ffe5bd|🍬 🎁 🪔 💛 🌸|sparkle|gift|utsav
chhath-puja|a43c00 ffb12b fff0b8|🌅 🪔 🍌 🌾 🙏|glow|coin|raga
makar-sankranti|0c5aa6 ff9d1f ffeb99|🪁 ☀️ 🌾 🍬 🌼|rise 🪁|cube|utsav
pongal|2c6b1f ffa51f fff0ad|🍚 🌾 ☀️ 🐄 🌼|glow|coin|utsav
lohri|7d1b05 ff7a14 ffd766|🔥 🥜 🌽 🥁 ✨|sparkle|orbit|utsav
baisakhi|8a5a00 ffb81c fff0b0|🌾 🥁 💃 ☀️ 🌼|confetti|orbit|utsav
onam|0f6b3a ffb52e fff2c2|🌸 🌼 🛶 🥥 🌺|fall 🌼 🌸|orbit|raga
ugadi-gudi-padwa|1f6b34 f6a81c f7f0b4|🌿 🥭 🌼 🍬 🪔|fall 🍃|coin|raga
maha-shivratri|1a2a6c 5b86e5 dbe7ff|🔱 🌙 🪔 🌸 🙏|sparkle|coin|raga
ram-navami|a8380a ffae34 ffedb8|🏹 🪷 🪔 🌼 🙏|glow|coin|raga
guru-nanak-jayanti|123f7a f4a62a ffedc2|🪔 🙏 ✨ 📖 🌼|glow|lantern|raga
eid-ul-fitr|0b5d4e d9a93a f6efcf|🌙 🕌 ⭐ 🍬 🏮|sparkle|lantern|raga
eid-al-adha|0a4f5c c9a24a eef2dc|🕌 🌙 ⭐ 🐑 🏮|sparkle|lantern|raga
buddha-purnima|6a3d9a f5a742 fbefd2|🪷 🌕 🙏 🕯️ 🍃|glow|coin|raga
mahavir-jayanti|a14a00 f7b32b fff1cc|🙏 🪷 🕊️ 🌼 ✨|glow|coin|raga
navroz|146c5b f27a9b f9f1cf|🌷 🌱 🍎 🥚 🐠|fall 🌸|orbit|music-box
independence-day|0b6b2e ff8a1f ffffff|🇮🇳 🕊️ 🪁 🎆 🧡|confetti|star|fanfare
republic-day|0d4f9c ff8a1f ffffff|🇮🇳 🎖️ 🕊️ 💚 🧡|confetti|coin|fanfare
new-year|1b1464 ffc53d fff1b8|🎆 🥂 🎉 ⏰ 🎇|fireworks|star|auld
christmas|0f5132 d62839 fff3d6|🎄 🎅 🎁 ⛄ 🔔|snow|tree|jingle
lunar-new-year|9d0208 ffb703 ffe8a3|🏮 🐉 🧧 🧨 🍊|fireworks|lantern|fanfare
ramadan|1b2a6b d4a73b f5ecd0|🌙 🏮 🕌 🌴 ⭐|sparkle|lantern|raga
easter|6b4fa3 f78fb3 fdf3c4|🐰 🥚 🐣 🌷 🍫|fall 🌸|orbit|music-box
hanukkah|123c8c 5fa8ff f7f3d7|🕎 ✡️ 🍩 🪙 ✨|sparkle|star|music-box
thanksgiving|7a3300 f28c28 ffe8bf|🦃 🍂 🥧 🌽 🍁|fall 🍂 🍁|orbit|music-box
valentines-day|9d0b3f ff4d7e ffd9e2|💝 🌹 💌 🍫 💞|rise ❤️ 💕|heart|canon
womens-day|7b2382 e84393 fbe3f3|💐 👩 💪 🌸 💜|fall 🌸|heart|joy
mothers-day|a3195b ff7aa8 ffe9ef|🌷 👩‍👧 💗 ☕ 💐|rise 💗|heart|lullaby
fathers-day|123a63 2f8fd8 dff0ff|👔 👨‍👧 🏆 ☕ 💙|confetti|coin|joy
friendship-day|c2410c ffb020 fff0c2|🤝 👯 🎈 💛 😎|rise 🎈 💛|cube|joy
teachers-day|1f5c4a f2a93b fdf3d0|📚 🍎 ✏️ 🎓 🌟|sparkle|star|joy
mid-autumn|2b2a6b f2b84b fff0c9|🥮 🌕 🏮 🐇 🍵|glow|lantern|raga
chuseok|8a4b08 eab54d fff3d3|🌕 🌾 🍐 🍁 🥮|fall 🍁|coin|raga
rosh-hashanah|8c1c13 e9a23b fff0cf|🍎 🍯 📖 🕊️ ✨|sparkle|star|music-box
passover|4b2e83 c9a227 f4edd8|🍷 📖 🕊️ 🌿 ✨|glow|star|music-box
kwanzaa|14532d d62828 fcd34d|🕯️ 🌽 🍇 🥁 🧺|glow|orbit|fanfare
st-patricks-day|0b6e3b 5cc264 fff1b0|☘️ 🍀 🌈 🎩 🪙|fall ☘️ 🍀|coin|fanfare
carnival|6a1b9a ff4081 ffe14d|🎭 🥁 🎉 💃 🪩|confetti|orbit|fanfare
halloween|2d1457 ff7a1a ffd08a|🎃 👻 🦇 🕸️ 🍬|fall 🦇|cube|raga
day-of-the-dead|5b1a8c ff8a00 ffe082|💀 🌼 🕯️ 🌺 🎸|fall 🌼|orbit|fanfare
songkran|0369a1 22c1dc fff3b0|💦 🐘 🌺 🔫 🪷|rain|orbit|utsav
loy-krathong|14215c f29f3d ffeab0|🪷 🏮 🌕 🕯️ ✨|rise 🏮|lantern|raga
earth-day|0b5563 2fa866 d9f7e5|🌍 🌱 🌳 💧 🐢|fall 🍃|coin|music-box
environment-day|14532d 4caf50 e4f8d8|🌱 🌳 🦋 ♻️ 🌎|fall 🍃|tree|music-box
yoga-day|5b3a91 ff9a76 fdebd8|🧘 🌅 🪷 🍃 🙏|glow|coin|raga
labour-day|7c2d12 f59e0b fde9c0|🛠️ 👷 ⚙️ 💪 🧰|confetti|coin|fanfare
childrens-day|0277bd ff7043 fff176|🪁 🧸 🎈 🍭 🚂|rise 🎈|cube|music-box
nurses-day|0e7490 f472b6 e0f7fa|🩺 💉 💗 🌷 🏥|rise 💗|heart|lullaby
doctors-day|0b4f6c 20b2aa e0f7f5|🩺 🏥 💊 ❤️‍🩹 🌟|sparkle|heart|joy
mental-health-day|14665a 66c2a5 e3f8ec|💚 🧠 🌿 ☕ 🫶|glow|heart|lullaby
peace-day|2563a8 8fc7f2 f1f9ff|🕊️ ☮️ 🌍 🌿 🤍|glow|coin|joy
kindness-day|c2590a ffc94d fff5d6|💛 🤗 🌻 ☕ 🫶|rise 💛|heart|music-box
mens-day|1e3a8a 3b9ae1 e2f1ff|💙 👨 💪 🏆 ⚽|confetti|coin|fanfare
grandparents-day|7a4419 e8a87c fff0dd|👵 👴 🧶 🍪 💗|glow|heart|lullaby
pride|5b21b6 f43f5e fde047|🌈 💖 🎉 🦄 ✨|confetti|heart|joy
national-day|0a3d91 e63946 fff3c4|🎆 🎉 🎖️ 🕊️ 🌟|fireworks|star|fanfare
birthday|6d28d9 ff5c8a ffe066|🎂 🎈 🎁 🎉 🧁|confetti|cake|birthday
wedding|8a5a2b d9a94f fff4e3|💍 💐 👰 🥂 🕊️|fall 🌸|heart|canon
engagement|8e2457 e8a0b4 fff0f0|💞 💍 🥂 🌹 ✨|sparkle|heart|canon
anniversary|7a0c2e e0527a ffe1d6|❤️ 🌹 🥂 💑 🎁|rise ❤️|heart|canon
new-baby|2b7a9b f9a8c4 fff6d8|👶 🍼 🧸 🐣 🎈|rise 🎈|cube|lullaby
graduation|1b2f6e e0a92e fff2c7|🎓 📜 🏆 🎉 🌟|confetti|coin|fanfare
housewarming|7c3a12 f29d49 fff0d6|🏡 🔑 🪴 🕯️ 🥂|sparkle|cube|music-box
good-luck|0f6b43 7ccf5a f7f7c6|🍀 🤞 🌟 🐞 🌈|fall 🍀|star|joy
work-anniversary|123b6d e2a93b fdf2d2|🏅 🎉 📅 🌟 🥂|confetti|coin|fanfare
promotion|2a1f7a ff8a3d ffe9b8|🚀 📈 🏆 🌟 🎉|confetti|star|fanfare
welcome|0f5e9c 2bb3a3 fdf3d3|👋 🎉 🌟 🤝 ☕|confetti|gift|joy
farewell|1f4e79 f4a259 fff0dc|✈️ 🧳 💌 🌅 🤗|glow|cube|auld
congratulations|5b1fb0 ffab2e fff0b5|🎉 🏆 🥂 🎊 🌟|confetti|star|fanfare
thank-you|1c6b5a f3a73f fff3d8|🙏 💐 🌻 💛 🎁|sparkle|gift|joy
great-work|c2410c ffb703 fff3c2|🌟 👏 💪 🏆 🔥|confetti|star|fanfare
retirement|0e5a7a ffa552 fff1d3|🌅 🏖️ 🎣 ⛵ 🥂|glow|coin|auld
launch|1e1b6e ff6b35 ffe2b0|🚀 🎯 🎉 💡 🛰️|fireworks|star|fanfare
get-well|1f7a6c f59ab0 f3fbe9|💐 🍲 🧸 🌈 ❤️‍🩹|rise 💗|heart|lullaby
condolence|3f4a5a 8d99ae eef1f5|🕊️ 🕯️ 🤍 🌿 🌷|none|heart|lullaby
thinking-of-you|7a4a8a f2a7b8 fff3ea|🤗 💌 ☕ 🌼 💗|glow|heart|music-box
friendship|b4371a ffa62b fff1c9|👯 🤝 🍕 💛 🎧|rise 💛|cube|joy
best-wishes|3b2a8c f6ae2d fff3cf|🌟 💐 🍀 🎈 ✨|sparkle|star|joy
good-morning|e0660b ffc53d fff6cf|☀️ ☕ 🌻 🐦 🥐|rays|coin|music-box
good-night|151c4f 6d7ce0 fdf0b8|🌙 ⭐ 🦉 😴 ☁️|sparkle|star|lullaby
appreciation|a34708 ffb627 fff4cf|💛 👏 🌻 🌟 🫶|sparkle|heart|joy
business-congratulations|12305c d8a339 f6efdc|🏆 📈 🥂 🤝 🌟|confetti|coin|fanfare
client-appreciation|0f4c5c e0a458 f5f0e3|🤝 💼 💐 🌟 🙏|sparkle|gift|joy
business-anniversary|1d2f5f d6a545 f8f1de|🏢 🥂 🎉 📈 🌟|fireworks|coin|fanfare
foundation-day|3a1d5c dca744 f7eedc|🏛️ 🕯️ 🎉 🌟 🤝|confetti|star|fanfare
employee-appreciation|0f5f57 f2a541 f8f3df|🌟 👏 🏅 💼 🙌|confetti|star|joy
employee-birthday|23408e ff8a5b fff0c9|🎂 🎈 🎉 🎁 ☕|confetti|cake|birthday
project-completion|14507a 38b27a e9f8ee|✅ 🎯 🚀 🎉 🙌|confetti|coin|fanfare
partnership|1e3a5f 2fa3a0 eef7f4|🤝 🌉 📈 🌟 ✍️|sparkle|orbit|joy
corporate-festive|6b1530 dca437 fbf0d9|🎊 🪔 🎄 🎁 ✨|sparkle|gift|joy
professional-thanks|24405f 5b9bd5 eef5fb|💼 🙏 ☕ 🌟 🤝|none|gift|music-box
spring|2f7d4f ff9ebb f8fbd8|🌷 🌸 🦋 🐝 🌼|fall 🌸|orbit|music-box
summer|0b7fab ffb52b fff6c4|🌞 🥭 🍉 🏖️ 🍦|rays|coin|joy
monsoon|1c4f72 47a3c9 dff3f0|🌧️ ☔ 🫖 🌿 🐸|rain|orbit|raga
autumn|7f2f0a f08a24 ffe9bd|🍁 🍂 🎃 🍄 🐿️|fall 🍁 🍂|orbit|music-box
winter|1d3f72 7db9e8 f2f9ff|❄️ ⛄ 🧣 ☕ 🧤|snow|tree|music-box
christmas-season|7c0f1f 1f7a4a fff3d6|🎅 🎄 🦌 🍪 🔔|snow|tree|jingle
new-year-season|14213d fca311 fff2cc|🥂 🎆 📅 🎉 ✨|fireworks|star|auld
`;

const themes = new Map<string, Theme>();
for (const line of THEMES.trim().split('\n')) {
  const [id, colors, art, amb, obj, tune] = line.split('|') as [
    string,
    string,
    string,
    string,
    Theme['obj'],
    Theme['tune'],
  ];
  const [a, b, c] = colors.split(' ').map((x) => `#${x}`) as [string, string, string];
  const [ambient, ...fall] = amb.split(' ');
  themes.set(id, {
    a,
    b,
    c,
    art: art.split(' '),
    ambient: ambient as Theme['ambient'],
    fall,
    obj,
    tune,
  });
}

/** The colours, art and words an occasion starts with; the HTML templates share them. */
export const occasionTheme = (id: string): Pick<Theme, 'a' | 'b' | 'c' | 'art'> =>
  themes.get(id) ?? themes.get('best-wishes')!;

// ─── layouts, one per style ─────────────────────────────────────────────────────────────────

/** The size at which words fit a width in at most `lines` lines and `tall` units. */
function fit(text: string, font: number, w: number, lines: number, max: number, min = 10): number {
  for (let size = max; size > min; size -= 1) {
    const perLine = w / (size * font);
    let used = 1;
    let at = 0;
    let ok = true;
    for (const word of text.split(/\s+/)) {
      const n = [...word].length;
      if (n > perLine) ok = false;
      if (at && at + 1 + n > perLine) {
        used++;
        at = n;
      } else at += (at ? 1 : 0) + n;
    }
    if (ok && used <= lines) return size;
  }
  return min;
}
const text = (
  id: string,
  words: string,
  x: number,
  y: number,
  w: number,
  size: number,
  font: string,
  color: string,
  more: Partial<Extract<LayerInput, { k: 'text' }>> = {},
): LayerInput => ({ k: 'text', id, text: words, x, y, w, size, font, color, ...more });
const pic = (
  id: string,
  e: string,
  x: number,
  y: number,
  w: number,
  more: Partial<Extract<LayerInput, { k: 'art' }>> = {},
): LayerInput => ({ k: 'art', id, e, x, y, w, ...more });
const decor = (
  id: string,
  d: Extract<LayerInput, { k: 'decor' }>['d'],
  x: number,
  y: number,
  w: number,
  color: string,
  more: Partial<Extract<LayerInput, { k: 'decor' }>> = {},
): LayerInput => ({ k: 'decor', id, d, x, y, w, color, ...more });
/** The message shrinks a little when it is long, so it always fits its place. */
const bodySize = (m: string, w: number, tall: number, max = 16, font = 0.49): number => {
  for (let size = max; size > 9; size -= 0.5)
    if (fit(m, font, w, Math.floor(tall / (size * 1.45)), size, size - 1) === size) return size;
  return 9;
};

interface Words {
  title: string;
  msg: string;
}
type Build = (
  t: Theme,
  x: Words,
  n: number,
) => Pick<Input, 'pages' | 'opening' | 'ambient' | 'tune'>;

const GOLD = '#d9b25f';
const DEAR = 'Dear {name},';
const SIGN = 'With love,\n{from}';

const LOOKS: Record<CardStyleId, Build> = {
  luxury: (t, x, n) => {
    const deep = mixColor(t.a, '#000000', 0.55);
    const size = fit(x.title, 0.66, 262, 2, 38, 18);
    return {
      opening: 'none',
      ambient: 'sparkle',
      tune: 'none',
      pages: [
        {
          colors: [mixColor(t.a, '#000000', 0.2), deep],
          angle: -1,
          pattern: n % 2 ? 'jaali' : 'none',
          ink: GOLD,
          frame: n % 3 ? 'deco' : 'corners',
          frameColor: GOLD,
          layers: [
            pic('hero', t.art[0]!, 180, 106, 108, { move: 'float', enter: 'zoom' }),
            text('title', x.title, 180, 206, 284, size, 'cinzel', '#e8c66f', {
              weight: 700,
              fx: 'gold',
              line: 1.15,
              enter: 'up',
            }),
            decor('line', 'flourish', 180, 258, 120, GOLD, { enter: 'fade' }),
            text('dear', DEAR, 180, 292, 270, 17, 'cormorant-garamond', '#f3e3b8', {
              italic: true,
              weight: 600,
              enter: 'fade',
            }),
            text(
              'msg',
              x.msg,
              180,
              358,
              262,
              bodySize(x.msg, 262, 104, 17, 0.4),
              'cormorant-garamond',
              '#fbf4e2',
              { weight: 500, line: 1.28, enter: 'fade' },
            ),
            text('from', '{from}', 180, 424, 250, 14, 'cinzel', GOLD, { gap: 1, enter: 'fade' }),
          ],
        },
      ],
    };
  },
  minimalist: (t, x, n) => {
    const left = n % 2 === 1;
    const ink = mixColor(t.a, '#1c1c1c', 0.55);
    const at = { align: left ? ('left' as const) : ('center' as const) };
    const paper = mixColor(t.c, '#ffffff', 0.78);
    return {
      opening: 'none',
      ambient: 'none',
      tune: 'none',
      pages: [
        {
          colors: [paper],
          frame: n % 3 === 2 ? 'line' : 'none',
          frameColor: mixColor(t.b, '#ffffff', 0.35),
          layers: [
            ...(left
              ? []
              : [
                  decor('dot', 'circle', 180, 118, 128, mixColor(t.b, '#ffffff', 0.72), {
                    enter: 'zoom',
                  }),
                ]),
            pic('hero', t.art[0]!, left ? 76 : 180, left ? 92 : 118, left ? 84 : 78, {
              enter: 'zoom',
            }),
            text(
              'title',
              x.title,
              180,
              222,
              290,
              fit(x.title, 0.55, 290, 2, 38, 18),
              'outfit',
              ink,
              { ...at, weight: 300, line: 1.12, enter: 'up' },
            ),
            decor('bar', 'panel', left ? 55 : 180, 272, 40, t.b, { h: 4, enter: 'fade' }),
            text('dear', DEAR, 180, 300, 290, 13, 'dm-sans', ink, {
              ...at,
              weight: 600,
              enter: 'fade',
            }),
            text(
              'msg',
              x.msg,
              180,
              368,
              290,
              bodySize(x.msg, 290, 112, 14.5),
              'dm-sans',
              mixColor(ink, '#ffffff', 0.18),
              { ...at, line: 1.5, enter: 'fade' },
            ),
            text('from', '{from}', 180, 440, 290, 12, 'dm-sans', ink, {
              ...at,
              weight: 600,
              enter: 'fade',
            }),
          ],
        },
      ],
    };
  },
  traditional: (t, x, n) => {
    const cream = '#fff6df';
    const deep = mixColor(t.a, '#7a0f12', 0.35);
    return {
      opening: n % 2 ? 'doors' : 'none',
      ambient: t.ambient,
      tune: n % 2 ? t.tune : 'none',
      pages: [
        {
          colors: [mixColor(deep, '#ff7a00', 0.22), deep],
          angle: -1,
          pattern: 'mandala',
          ink: '#ffc861',
          frame: 'toran',
          layers: [
            decor('art', 'rangoli', 180, 172, 196, '#ffb300', { move: 'spin', enter: 'zoom' }),
            pic('hero', t.art[0]!, 180, 172, 92, { enter: 'zoom' }),
            text(
              'title',
              x.title,
              180,
              316,
              310,
              fit(x.title, 0.5, 300, 2, 42, 20),
              'lobster',
              '#ffe39a',
              { line: 1.12, fx: 'shadow', enter: 'up' },
            ),
            ...(n % 2
              ? [decor('line', 'flourish', 180, 384, 130, '#ffd166', { enter: 'fade' })]
              : [
                  text('msg', x.msg, 180, 412, 296, bodySize(x.msg, 296, 96, 14), 'lora', cream, {
                    line: 1.35,
                    enter: 'fade',
                  }),
                ]),
          ],
        },
        ...(n % 2
          ? [
              {
                colors: [cream, '#ffe8b8'],
                pattern: 'jaali' as const,
                ink: '#e8a33d',
                frame: 'double' as const,
                frameColor: deep,
                layers: [
                  pic('lamp1', t.art[1]!, 74, 74, 52, { move: 'swing', enter: 'zoom' }),
                  pic('lamp2', t.art[1]!, 286, 74, 52, { move: 'swing', enter: 'zoom' }),
                  decor('mini', 'rangoli', 180, 82, 84, deep, { move: 'spin', enter: 'zoom' }),
                  text('dear', DEAR, 180, 158, 280, 20, 'lobster', deep, { enter: 'fade' }),
                  text(
                    'msg',
                    x.msg,
                    180,
                    262,
                    270,
                    bodySize(x.msg, 270, 172, 17),
                    'lora',
                    '#4a1d10',
                    { line: 1.45, enter: 'up' },
                  ),
                  decor('line2', 'flourish', 180, 366, 120, deep, { enter: 'fade' }),
                  text('from', SIGN, 180, 416, 270, 16, 'lobster', deep, { enter: 'fade' }),
                ],
              },
            ]
          : []),
      ],
    };
  },
  corporate: (t, x, n) => {
    const navy = mixColor(t.a, '#0b1b33', 0.45);
    return {
      opening: 'none',
      ambient: 'none',
      tune: 'none',
      pages: [
        {
          colors: ['#ffffff', mixColor(t.c, '#ffffff', 0.5)],
          angle: 180,
          pattern: n % 2 ? 'split' : 'none',
          ink: navy,
          frame: 'none',
          layers: [
            ...(n % 2
              ? [
                  decor('disc', 'circle', 180, 208, 96, '#ffffff', { enter: 'zoom' }),
                  pic('hero', t.art[0]!, 180, 208, 60, { enter: 'zoom' }),
                  text(
                    'title',
                    x.title,
                    180,
                    98,
                    300,
                    fit(x.title, 0.6, 296, 2, 33, 17),
                    'montserrat',
                    '#ffffff',
                    { weight: 700, line: 1.15, enter: 'up' },
                  ),
                ]
              : [
                  decor('side', 'panel', 4, 240, 24, navy, { h: 480 }),
                  decor('tick', 'panel', 74, 64, 60, t.b, { h: 6, enter: 'fade' }),
                  pic('hero', t.art[0]!, 292, 86, 78, { enter: 'zoom' }),
                  text(
                    'title',
                    x.title,
                    190,
                    190,
                    292,
                    fit(x.title, 0.6, 288, 2, 33, 17),
                    'montserrat',
                    navy,
                    { weight: 700, align: 'left' as const, line: 1.15, enter: 'up' },
                  ),
                ]),
            text('dear', DEAR, 190, 282, 292, 13, 'inter', navy, {
              weight: 600,
              align: 'left',
              enter: 'fade',
            }),
            text('msg', x.msg, 190, 346, 292, bodySize(x.msg, 292, 104, 14), 'inter', '#334155', {
              align: 'left',
              line: 1.5,
              enter: 'fade',
            }),
            decor('rule', 'panel', 190, 412, 292, mixColor(navy, '#ffffff', 0.75), {
              h: 4,
              alpha: 0.6,
            }),
            text('from', '{from}', 190, 436, 292, 13, 'inter', navy, {
              weight: 700,
              align: 'left',
              enter: 'fade',
            }),
          ],
        },
      ],
    };
  },
  modern3d: (t, x, n) => {
    const cake = t.obj === 'cake';
    const dark = n % 2 === 0;
    const bg = dark
      ? [mixColor(t.a, '#000000', 0.25), mixColor(t.a, t.b, 0.55)]
      : [mixColor(t.b, '#ffffff', 0.5), mixColor(t.c, '#ffffff', 0.2)];
    const ink = dark ? '#ffffff' : mixColor(t.a, '#000000', 0.35);
    const sides = t.art.slice(0, 5);
    const title = fit(x.title, 0.62, 300, 2, 34, 18);
    // Room for a headline of two lines under the object.
    const two = [...x.title].length * title * 0.62 > 300;
    const obj: LayerInput = {
      k: 'obj',
      id: 'obj',
      o: t.obj,
      x: 180,
      y: cake ? 214 : two ? 124 : 142,
      w: cake ? 270 : two ? 170 : 204,
      a: t.obj === 'tree' ? '#1f8a4c' : t.b,
      b: t.obj === 'tree' ? '#ffd54f' : t.c,
      e: sides,
      enter: 'zoom',
    };
    return {
      opening: cake ? 'candles' : 'gift',
      ambient: t.ambient,
      tune: t.tune,
      pages: cake
        ? [
            {
              colors: bg,
              angle: -1,
              pattern: 'burst',
              ink: dark ? '#ffffff' : t.b,
              layers: [
                obj,
                text('wish', 'Make a wish', 180, 62, 300, 36, 'pacifico', ink, {
                  fx: 'shadow',
                  enter: 'fade',
                }),
              ],
            },
            {
              colors: bg,
              angle: 200,
              pattern: 'burst',
              ink: dark ? '#ffffff' : t.b,
              frame: 'bunting',
              frameColor: t.b,
              layers: [
                pic('b1', '🎈', 58, 112, 74, { move: 'float', enter: 'up' }),
                pic('b2', '🎈', 306, 124, 64, { move: 'float', enter: 'up' }),
                pic('cup', '🧁', 180, 118, 84, { move: 'tada', enter: 'zoom' }),
                text('title', x.title, 180, 204, 310, title, 'poppins', ink, {
                  weight: 900,
                  line: 1.08,
                  fx: dark ? 'block' : 'none',
                  enter: 'flip',
                }),
                text('dear', DEAR, 180, 272, 290, 16, 'poppins', ink, {
                  weight: 600,
                  enter: 'fade',
                }),
                text('msg', x.msg, 180, 348, 290, bodySize(x.msg, 290, 112, 15), 'poppins', ink, {
                  line: 1.45,
                  enter: 'fade',
                }),
                text('from', SIGN, 180, 432, 290, 15, 'pacifico', ink, { enter: 'fade' }),
              ],
            },
          ]
        : [
            {
              colors: bg,
              angle: n % 3 ? 165 : -1,
              pattern: n % 3 ? 'waves' : 'burst',
              ink: dark ? '#ffffff' : t.b,
              layers: [
                obj,
                text('title', x.title, 180, 272, 316, title, 'poppins', ink, {
                  weight: 900,
                  line: 1.08,
                  fx: dark ? 'block' : 'none',
                  enter: 'flip',
                }),
                text('dear', DEAR, 180, 332, 290, 13, 'poppins', ink, {
                  weight: 600,
                  enter: 'fade',
                }),
                text('msg', x.msg, 180, 393, 300, bodySize(x.msg, 300, 96, 14), 'poppins', ink, {
                  line: 1.42,
                  enter: 'fade',
                }),
                text('from', '{from}', 180, 452, 290, 13, 'poppins', ink, {
                  weight: 700,
                  enter: 'fade',
                }),
              ],
            },
          ],
    };
  },
  celebration: (t, x, n) => {
    const night = n % 2 === 0;
    const bg = night
      ? [mixColor(t.a, '#0b0626', 0.6), mixColor(t.a, '#000000', 0.1)]
      : [t.b, mixColor(t.b, t.a, 0.45)];
    const spots: [number, number, number][] = [
      [62, 122, 62],
      [298, 116, 66],
      [54, 392, 66],
      [306, 398, 62],
    ];
    return {
      opening: 'book',
      ambient: ['none', 'glow', 'rays'].includes(t.ambient ?? 'none') ? 'confetti' : t.ambient,
      tune: t.tune,
      pages: [
        {
          colors: bg,
          angle: 180,
          pattern: 'burst',
          ink: t.c,
          frame: night ? 'lights' : 'bunting',
          frameColor: night ? '#e2e8f0' : t.a,
          layers: [
            ...spots.map(([px, py, w], i) =>
              pic(`s${i}`, t.art[(i % 4) + 1]!, px, py, w, {
                move: i % 2 ? 'float' : 'wiggle',
                enter: 'zoom',
                rot: i % 2 ? 8 : -8,
              }),
            ),
            pic('hero', t.art[0]!, 180, 160, 128, { move: 'bounce', enter: 'zoom' }),
            text(
              'title',
              x.title,
              180,
              302,
              318,
              fit(x.title, 0.58, 304, 3, 52, 24),
              'fredoka',
              '#ffffff',
              { weight: 700, line: 1.02, fx: 'block', enter: 'zoom' },
            ),
          ],
        },
        {
          colors: [mixColor(t.c, '#ffffff', 0.55), mixColor(t.c, '#ffffff', 0.15)],
          angle: 180,
          pattern: 'dots',
          ink: t.b,
          frame: 'dots',
          frameColor: t.b,
          layers: [
            pic('hero2', t.art[1]!, 180, 82, 84, { move: 'tada', enter: 'zoom' }),
            text('dear', DEAR, 180, 150, 290, 21, 'fredoka', t.a, { weight: 600, enter: 'fade' }),
            text(
              'msg',
              x.msg,
              180,
              256,
              280,
              bodySize(x.msg, 280, 180, 18),
              'fredoka',
              mixColor(t.a, '#000000', 0.35),
              { line: 1.4, enter: 'up' },
            ),
            pic('l', t.art[2]!, 66, 414, 60, { move: 'dance', enter: 'zoom' }),
            pic('r', t.art[3]!, 294, 414, 60, { move: 'dance', enter: 'zoom' }),
            text('from', SIGN, 180, 410, 180, 17, 'pacifico', t.a, { enter: 'fade' }),
          ],
        },
      ],
    };
  },
  romantic: (t, x, n) => {
    const rose = mixColor(t.a, '#8a1140', 0.55);
    const dark = n % 2 === 0;
    const ink = dark ? '#fff1f4' : rose;
    return {
      opening: 'envelope',
      ambient: 'rise',
      tune: 'canon',
      pages: [
        {
          colors: dark
            ? [mixColor(rose, '#ff6f91', 0.35), mixColor(rose, '#000000', 0.3)]
            : ['#fff5f5', '#ffd9e0'],
          angle: dark ? 170 : -1,
          pattern: 'hearts',
          ink: dark ? '#ffc2d1' : '#f48fb1',
          frame: 'corners',
          frameColor: dark ? '#ffd1a8' : '#d98a94',
          layers: [
            pic('hero', t.art[0]!, 180, 84, 92, { move: 'pulse', enter: 'zoom' }),
            text(
              'title',
              x.title,
              180,
              186,
              290,
              fit(x.title, 0.44, 280, 2, 46, 24),
              'great-vibes',
              ink,
              { line: 1.05, fx: dark ? 'glow' : 'none', enter: 'wipe' },
            ),
            decor('line', 'flourish', 180, 254, 124, dark ? '#ffd1a8' : '#e58fa3', {
              enter: 'fade',
            }),
            text('dear', DEAR, 180, 294, 270, 17, 'lora', ink, { italic: true, enter: 'fade' }),
            text('msg', x.msg, 180, 359, 268, bodySize(x.msg, 268, 102, 15.5), 'lora', ink, {
              italic: true,
              line: 1.4,
              enter: 'fade',
            }),
            text('from', '{from}', 180, 428, 260, 24, 'great-vibes', ink, { enter: 'fade' }),
          ],
        },
      ],
    };
  },
  nature: (t, x, n) => {
    const green = mixColor(t.a, '#1f5a35', 0.65);
    return {
      opening: 'none',
      ambient: t.ambient === 'snow' || t.ambient === 'rain' ? t.ambient : 'fall',
      tune: 'none',
      pages: [
        {
          colors: n % 2 ? ['#dff2f7', '#fdf8e4'] : ['#fdfaf0', '#e6f2dc'],
          angle: 180,
          pattern: n % 2 ? 'hills' : 'none',
          ink: n % 2 ? '#9ccc8f' : green,
          frame: n % 2 ? 'none' : 'leaves',
          frameColor: '#6fa564',
          layers: [
            decor('ring', 'laurel', 180, 112, 158, '#5f9a58', { enter: 'zoom' }),
            pic('hero', t.art[0]!, 180, 104, 84, { move: 'sway', enter: 'zoom' }),
            pic('fly', '🦋', 284, 74, 36, { move: 'float', enter: 'fade', rot: 14 }),
            text(
              'title',
              x.title,
              180,
              212,
              282,
              fit(x.title, 0.5, 276, 2, 33, 18),
              'dm-serif-display',
              green,
              { line: 1.1, enter: 'up' },
            ),
            text('dear', DEAR, 180, 268, 270, 21, 'caveat', green, { weight: 700, enter: 'fade' }),
            text(
              'msg',
              x.msg,
              180,
              342,
              272,
              bodySize(x.msg, 262, 116, 15.5),
              'lora',
              mixColor(green, '#000000', 0.35),
              { line: 1.4, enter: 'fade' },
            ),
            text('from', '{from}', 180, 418, 230, 22, 'caveat', green, {
              weight: 700,
              enter: 'fade',
            }),
          ],
        },
      ],
    };
  },
  typography: (t, x, n) => {
    const swap = n % 2 === 1;
    const bg = swap ? mixColor(t.c, '#ffffff', 0.15) : t.a;
    const ink = swap ? t.a : t.c;
    const font = (['anton', 'abril-fatface', 'archivo-black', 'bebas-neue'] as const)[n % 4]!;
    const upper = font === 'anton' || font === 'bebas-neue';
    const stack = (upper ? x.title.toUpperCase() : x.title).split(' ').join('\n');
    const lines = stack.split('\n').length;
    const longest = Math.max(...stack.split('\n').map((w) => [...w].length));
    const ratio = { anton: 0.5, 'abril-fatface': 0.58, 'archivo-black': 0.74, 'bebas-neue': 0.44 }[
      font
    ];
    const size = Math.floor(Math.max(20, Math.min(104, 304 / (longest * ratio), 262 / lines)));
    const high = size * lines;
    return {
      opening: 'none',
      ambient: 'none',
      tune: 'none',
      pages: [
        {
          colors: [bg],
          pattern: n % 3 === 0 ? 'stripes' : 'none',
          ink,
          layers: [
            text('title', stack, 184, 34 + high / 2, 312, size, font, ink, {
              align: 'left',
              line: 1,
              enter: 'wipe',
            }),
            decor('bar', 'panel', 60, 60 + high, 64, t.b, { h: 7, enter: 'fade' }),
            text(
              'msg',
              x.msg,
              160,
              390,
              264,
              bodySize(x.msg, 264, 104, 13.5),
              'dm-sans',
              isDarkColor(bg) ? '#ffffff' : mixColor(t.a, '#000000', 0.4),
              { align: 'left', line: 1.42, enter: 'fade' },
            ),
            text('from', '{from}', 160, 456, 264, 13, 'dm-sans', ink, {
              align: 'left',
              weight: 700,
              enter: 'fade',
            }),
            pic('hero', t.art[0]!, 312, 422, 76, { move: 'wiggle', enter: 'zoom', rot: 10 }),
          ],
        },
      ],
    };
  },
};

// ─── the library ────────────────────────────────────────────────────────────────────────────

const LOVE = new Set([
  'valentines-day',
  'wedding',
  'engagement',
  'anniversary',
  'birthday',
  'mothers-day',
  'fathers-day',
  'womens-day',
  'thinking-of-you',
  'friendship',
  'friendship-day',
  'good-night',
  'good-morning',
  'thank-you',
  'appreciation',
  'raksha-bandhan',
  'bhai-dooj',
  'new-year',
  'christmas',
  'new-baby',
  'get-well',
  'grandparents-day',
  'best-wishes',
]);
/** Which styles suit an occasion: no hearts on a project report, no confetti on a loss. */
export function stylesFor(o: GreetingOccasion): CardStyleId[] {
  if (o.quiet) return ['minimalist', 'nature'];
  return CARD_STYLES.map((s) => s.id).filter((s) => {
    if (s === 'romantic') return LOVE.has(o.id);
    if (s === 'corporate') return o.category !== 'care';
    if (s === 'traditional')
      return (
        (o.category === 'india' && !o.id.startsWith('eid-')) ||
        [
          'wedding',
          'engagement',
          'housewarming',
          'corporate-festive',
          'foundation-day',
          'birthday',
          'anniversary',
          'new-year',
          'best-wishes',
        ].includes(o.id)
      );
    return true;
  });
}

export interface CardTemplate {
  /** `<occasion>.<style>`, or an id of its own for templates added in the Console. */
  id: string;
  name: string;
  occasion: GreetingOccasion;
  style: CardStyleId;
  opening: CardOpening;
  /** Opens when tapped, or shows a real 3D object. */
  animated: boolean;
  /** A finished design from the Console, instead of one laid out from the occasion. */
  design?: CardDesign;
}

const number = new Map<string, number>();
const styleName = (s: CardStyleId) => CARD_STYLES.find((x) => x.id === s)!.name;
const pickWords = (o: GreetingOccasion, s: CardStyleId): Words => {
  const tone = {
    corporate: 'formal',
    luxury: 'formal',
    romantic: 'warm',
    celebration: 'playful',
    typography: 'playful',
    nature: 'poetic',
    minimalist: 'poetic',
    traditional: 'warm',
    modern3d: 'warm',
  }[s];
  const i = CARD_STYLES.findIndex((x) => x.id === s);
  return {
    title: o.titles[i % 2 ? (i >> 1) % o.titles.length : 0]!,
    msg: (o.messages.find((m) => m.tone === tone) ?? o.messages[0]!).text,
  };
};

/** A ready card. `words` puts your own headline or message in. */
export function buildCard(
  occasionId: string,
  style: CardStyleId,
  words: Partial<Words> & { to?: string; from?: string } = {},
): CardDesign {
  const o = greetingOccasion(occasionId) ?? greetingOccasion('best-wishes')!;
  return drawCard(o, themes.get(o.id) ?? themes.get('best-wishes')!, style, words);
}

/** The same for an occasion that isn't in the library yet (the Console's preview). */
export function drawCard(
  o: GreetingOccasion,
  t: Theme,
  style: CardStyleId,
  words: Partial<Words> & { to?: string; from?: string } = {},
): CardDesign {
  const x = pickWords(o, style);
  const title = words.title?.trim() || x.title;
  // The number keeps neighbours in the library from sharing the same variant of a style.
  const n = (number.get(o.id) ?? 0) + CARD_STYLES.findIndex((s) => s.id === style);
  const look = LOOKS[style](t, { title, msg: words.msg ?? x.msg }, n);
  const quiet = o.quiet
    ? { opening: 'none' as const, ambient: 'none' as const, tune: 'none' as const }
    : {};
  const falling = look.ambient === 'fall' || look.ambient === 'rise';
  return CardDesignSchema.parse({
    v: 1,
    title,
    occasion: o.id,
    style,
    accent: t.b,
    accent2: t.c === '#ffffff' ? '#ffd166' : t.c,
    ...look,
    ...quiet,
    ambientArt: falling
      ? t.fall.length
        ? t.fall
        : style === 'romantic'
          ? ['❤️', '💕']
          : ['🍃']
      : [],
    to: words.to ?? '',
    from: words.from ?? '',
  } as Input);
}

const templatesOf = (o: GreetingOccasion): CardTemplate[] =>
  stylesFor(o).map((style) => {
    const n = number.get(o.id)! + CARD_STYLES.findIndex((s) => s.id === style);
    const opening: CardOpening = o.quiet
      ? 'none'
      : style === 'romantic'
        ? 'envelope'
        : style === 'celebration'
          ? 'book'
          : style === 'modern3d'
            ? themes.get(o.id)?.obj === 'cake'
              ? 'candles'
              : 'gift'
            : style === 'traditional' && n % 2
              ? 'doors'
              : 'none';
    return {
      id: `${o.id}.${style}`,
      name: `${o.name}, ${styleName(style)}`,
      occasion: o,
      style,
      opening,
      animated: opening !== 'none',
    };
  });

/** Every ready card; a new list whenever the Console's library changes. */
export let CARD_TEMPLATES: readonly CardTemplate[] = [];
let byId = new Map<string, CardTemplate>();
onCreativeLibrary((l) => {
  for (const o of l.occasions) themes.set(o.id, o.look);
  const all = allOccasions();
  all.forEach((o, i) => number.set(o.id, i));
  CARD_TEMPLATES = [
    ...l.designs.flatMap((d): CardTemplate[] =>
      d.creative.kind === 'card'
        ? [
            {
              id: `x.${d.id}`,
              name: d.name,
              occasion: greetingOccasion(d.occasionId) ?? greetingOccasion('best-wishes')!,
              style: d.creative.card.style,
              opening: d.creative.card.opening,
              animated:
                d.creative.card.opening !== 'none' ||
                d.creative.card.pages.some((p) => p.layers.some((x) => x.k === 'obj')),
              design: d.creative.card,
            },
          ]
        : [],
    ),
    ...all.flatMap(templatesOf),
  ];
  byId = new Map(CARD_TEMPLATES.map((t) => [t.id, t]));
});
/** The card a template starts with. */
export const templateCard = (
  t: CardTemplate,
  names: { to?: string; from?: string } = {},
): CardDesign =>
  t.design
    ? { ...t.design, to: names.to ?? '', from: names.from ?? '' }
    : buildCard(t.occasion.id, t.style, names);
export const cardTemplate = (id: string): CardTemplate | null => byId.get(id) ?? null;

export const CARD_LOOKS = CARD_STYLES;

const fold = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
/** Every word must match the occasion, its other names or the style. */
export function searchCardTemplates(list: readonly CardTemplate[], query: string): CardTemplate[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [...list];
  return list.filter((t) => {
    const hay = fold(
      [
        t.name,
        ...t.occasion.titles,
        ...(t.occasion.keywords ?? []),
        t.animated ? '3d animated' : '',
      ].join(' '),
    );
    return words.every((w) => hay.includes(w));
  });
}

/** An empty card to start from. */
export const blankCard = (): CardDesign =>
  CardDesignSchema.parse({
    v: 1,
    title: 'My card',
    pages: [
      {
        colors: ['#fff1f5', '#ffe0b2'],
        layers: [
          text('t1', 'Your headline', 180, 200, 300, 38, 'playfair-display', '#4a1d3f', {
            weight: 700,
          }),
          text('t2', 'Write your message here.', 180, 280, 280, 16, 'dm-sans', '#5b3a52'),
        ],
      },
    ],
  });

/** A second page in the colours of the first, for openings that need one. */
export function withPages(c: CardDesign, opening: CardOpening, pages: number): CardDesign {
  if (c.pages.length >= pages) return { ...c, opening };
  const p = c.pages[0]!;
  const ink = isDarkColor(p.colors[0]!) ? '#ffffff' : '#3b2a3f';
  return CardDesignSchema.parse({
    ...c,
    opening,
    pages: [
      p,
      {
        ...p,
        img: undefined,
        layers: [
          text('in1', `Dear {name},`, 180, 130, 290, 20, 'playfair-display', ink),
          text('in2', 'Write your message here.', 180, 240, 280, 17, 'dm-sans', ink),
          text('in3', '{from}', 180, 400, 280, 20, 'dancing-script', ink),
        ],
      },
    ],
  });
}
export { cardMedia };

/** Where a newly added piece goes, so it does not land on top of the words already there. */
export function freeSpot(page: CardPage): { x: number; y: number } {
  const gap = (y: number) =>
    Math.min(
      CARD_H,
      ...page.layers.filter((l) => Math.abs(l.x - 180) < 120).map((l) => Math.abs(l.y - y)),
    );
  const y = [240, 110, 380, 170, 310, 60, 420].reduce((a, b) => (gap(b) > gap(a) + 25 ? b : a));
  return { x: CARD_W / 2, y };
}
