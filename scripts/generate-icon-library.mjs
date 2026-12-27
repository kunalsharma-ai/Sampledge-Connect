/**
 * Builds the Iconverse icon library (docs/iconverse.md) from the open-source Lucide icons that
 * the web app already uses (ISC licence, see docs/iconverse.md → Licence):
 *
 *   node scripts/generate-icon-library.mjs [path/to/lucide-static/tags.json]
 *
 * Each icon becomes a list of drawing parts with a role, so one shape can be drawn in every
 * style: `b` body (a closed area that styles fill), `l` line, `d` detail (drawn on a body).
 * Needs Playwright's Chromium (it measures the shapes). The search words come from lucide-static's
 * tags.json when it is given, else the ones already in the library are kept.
 */
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'apps/web/package.json'));
const lucideDir = join(dirname(require.resolve('lucide-react')), '..', 'esm', 'icons');
const OUT = join(root, 'packages/design-tokens/src/icon-library-data.ts');

/** The library: category → icons. */
const CATEGORIES = {
  communication:
    'messages-square message-circle message-square message-circle-more message-square-more message-square-text message-circle-heart message-square-heart message-square-quote message-square-reply message-square-share message-circle-code message-circle-question-mark message-circle-plus message-square-plus message-square-dot message-square-lock message-circle-check messages-circle speech mail mail-open mail-check mail-plus mail-search mails mailbox at-sign inbox send send-horizontal reply reply-all forward megaphone podcast rss newspaper quote captions languages text-quote antenna radio-tower satellite satellite-dish paperclip smile smile-plus laugh sticker sticky-note bell bell-ring bell-dot bell-plus',
  calls:
    'phone phone-call phone-incoming phone-outgoing phone-forwarded phone-missed phone-off phone-log video video-off camera camera-off camcorder webcam mic mic-off mic-vocal mic-audio-lines audio-lines audio-waveform headphones headset ear earbuds voicemail volume volume-1 volume-2 volume-x speaker screen-share cast airplay projector presentation picture-in-picture picture-in-picture-2 smartphone smartphone-charging tablet monitor-smartphone radio disc-3 cassette-tape signal signal-high wifi bluetooth',
  people:
    'user user-round users users-round user-plus user-round-plus user-check user-round-check user-cog user-round-cog user-star user-search user-pen contact contact-round book-user id-card id-card-lanyard circle-user circle-user-round square-user person-standing baby hand hand-heart hand-helping handshake heart-handshake hand-metal thumbs-up thumbs-down crown glasses hat-glasses accessibility venetian-mask scan-face fingerprint-pattern smartphone-user-round network share-2 waypoints',
  work: 'briefcase briefcase-business briefcase-medical building building-2 building-complex factory warehouse store hotel house house-plus lamp-desk armchair laptop laptop-minimal monitor monitor-check keyboard mouse printer coffee luggage backpack folder-kanban square-kanban kanban layout-dashboard layout-grid layout-list layout-template layout-panel-left panels-top-left app-window app-window-mac component blocks box boxes package package-open package-check container layers layers-2 workflow git-branch git-merge route milestone goal target crosshair rocket construction hard-hat hammer wrench drill cog settings settings-2 sliders-horizontal sliders-vertical bot brain-circuit brain-cog sparkles wand wand-sparkles lightbulb zap plug plug-zap puzzle',
  tasks:
    'square-check square-check-big circle-check circle-check-big check check-check list list-check list-checks list-todo list-ordered list-plus list-tree list-filter clipboard clipboard-check clipboard-list clipboard-pen clipboard-clock clipboard-plus notebook-pen pencil pencil-line pen pen-line pen-tool highlighter eraser flag flag-triangle-right pin bookmark bookmark-check bookmark-plus tag tags stamp signature gavel scale badge-check badge circle-dot circle-dashed square-pen file-check vote',
  time: 'calendar calendar-days calendar-check calendar-check-2 calendar-clock calendar-heart calendar-plus calendar-range calendar-search calendar-sync calendar-cog calendar-fold calendars clock clock-1 clock-3 clock-4 clock-9 clock-alert clock-check clock-fading alarm-clock alarm-clock-check alarm-clock-plus timer hourglass watch history sunrise sunset sun moon moon-star sun-moon',
  files:
    'file file-text file-plus file-image file-video-camera file-music file-spreadsheet file-code file-lock file-search file-clock file-heart file-pen file-user file-type file-archive file-stack files folder folder-open folder-heart folder-lock folder-search folder-sync folder-tree folder-user folder-users folder-check folder-clock folder-archive folder-cog folder-plus folders archive archive-restore vault hard-drive database database-zap server cloud cloud-upload cloud-download cloud-check cloud-backup save download upload share link link-2 copy scan scan-text notebook notebook-tabs notebook-text notepad-text scroll scroll-text sheet table table-2 image images image-plus',
  knowledge:
    'book book-open book-open-check book-open-text book-marked book-heart book-bookmark book-check book-key book-lock book-text book-audio book-image library library-big graduation-cap school university brain atom microscope telescope flask-conical flask-round test-tube dna lectern pilcrow type spell-check calculator compass drafting-compass ruler pencil-ruler shapes sigma pi infinity search search-check telescope circle-question-mark info badge-info life-buoy feather',
  business:
    'store shopping-bag shopping-basket shopping-cart shopping-cart-plus credit-card wallet wallet-cards wallet-minimal banknote coins hand-coins piggy-bank receipt receipt-text receipt-indian-rupee indian-rupee badge-indian-rupee dollar-sign circle-dollar-sign badge-dollar-sign euro pound-sterling japanese-yen bitcoin badge-percent percent circle-percent tag ticket ticket-check ticket-percent landmark gem diamond-percent currency barcode scan-barcode qr-code truck forklift handbag gift certificate file-badge badge-cent scale building-2 chess-king chess-queen chess-knight chess-rook podium',
  analytics:
    'chart-column chart-column-big chart-column-increasing chart-column-stacked chart-bar chart-bar-big chart-bar-increasing chart-line chart-spline chart-area chart-pie chart-no-axes-combined chart-no-axes-column chart-no-axes-column-increasing chart-no-axes-gantt chart-gantt chart-network chart-scatter chart-candlestick chart-radar chart-bell-curve trending-up trending-down trending-up-down activity square-activity gauge circle-gauge radar funnel filter file-chart-column file-chart-line file-chart-pie sigma-square binoculars eye scan-search monitor-activity',
  security:
    'lock lock-open lock-keyhole key key-round key-square shield shield-check shield-user shield-plus shield-half shield-keyhole shield-cog shield-ellipsis eye-off fingerprint-pattern scan-eye siren alarm-smoke cctv door-open door-closed door-closed-locked ban octagon-alert triangle-alert circle-alert bug hand-fist user-lock',
  games:
    'gamepad gamepad-2 joystick dices dice-5 dice-6 trophy medal award ribbon star stars sparkle swords sword target puzzle ghost flame flame-kindling volleyball basketball football baseball bowling boxing-glove dumbbell bow-arrow playing-card playing-cards-fan spade club diamond heart chess-pawn chess-bishop rocket party-popper drama popcorn tent-tree ferris-wheel roller-coaster biceps-flexed wand bomb skull',
  social:
    'heart heart-plus heart-pulse party-popper cake cake-slice cupcake balloon gift rose flower flower-2 cherry camera clapperboard film video image-play images gallery-vertical-end gallery-horizontal-end square-play circle-play music music-2 music-4 guitar drum piano boom-box tv tv-minimal-play hash repeat repeat-2 share-2 globe earth venus-and-mars palette paintbrush brush swatch-book shirt wine martini beer pizza hamburger ice-cream-cone candy cookie donut popsicle soup sandwich apple banana grape citrus coffee cup-soda',
  nature:
    'leaf sprout trees tree-palm tree-pine tree-deciduous clover shrub mountain mountain-snow waves droplet droplets snowflake cloud-sun cloud-rain cloud-lightning cloud-moon rainbow tornado umbrella wind thermometer bird birdhouse cat dog fish rabbit turtle squirrel snail paw-print panda bug feather shell sun-dim eclipse orbit galaxy star-half moon-star earth origami',
  travel:
    'map map-pin map-pin-check map-pin-house map-pinned compass navigation navigation-2 plane plane-takeoff car car-front bus train-front tram-front ship sailboat bike rocket hot-air-balloon helicopter tent hotel castle church landmark lighthouse signpost signpost-big fuel road traffic-cone anchor luggage globe locate-fixed',
  devices:
    'cpu microchip circuit-board memory-stick server-cog router usb battery battery-charging battery-full power plug-2 cable terminal square-terminal code code-xml braces binary bot bot-message-square robot-arm webhook qr-code scan-qr-code nfc bluetooth monitor-play watch lamp fan lightbulb solar-panel magnet variable',
  symbols:
    'house plus circle-plus x circle-x check circle-check minus ellipsis menu grip hexagon octagon pentagon triangle square circle diamond squircle command asterisk hash at-sign infinity refresh-cw rotate-cw rotate-ccw undo-2 redo-2 shuffle arrow-right arrow-left arrow-up arrow-down arrow-up-right arrow-left-right arrow-big-up arrow-big-right chevron-right chevron-down chevrons-right chevrons-up move maximize-2 minimize-2 expand shrink external-link log-in log-out trash-2 scissors power toggle-right loader-pinwheel spotlight anchor badge-plus badge-alert circle-star circle-power',
};

const tagsFile = process.argv[2];
let words = {};
if (tagsFile) words = JSON.parse(readFileSync(tagsFile, 'utf8'));
else if (existsSync(OUT)) {
  const m = readFileSync(OUT, 'utf8').match(/ICON_LIBRARY_JSON =\s*'([\s\S]*)';/);
  if (m) for (const i of JSON.parse(m[1].replace(/\\'/g, "'"))) words[i[0]] = i[3].split(' ');
}

// Every small symbol the app uses can be restyled too, so its shape has to be here.
// (Build packages/contracts first: the registry says which ones.)
const { ICON_REGISTRY } = await import(
  pathToFileURL(join(root, 'packages/contracts/dist/index.js')).href
);
CATEGORIES.controls = ICON_REGISTRY.filter((e) => /^(action|status|symbol)$/.test(e.kind))
  .map((e) => e.glyph)
  .join(' ');

const icons = new Map();
const missing = [];
for (const [cat, list] of Object.entries(CATEGORIES))
  for (const name of new Set(list.split(/\s+/))) {
    const f = join(lucideDir, `${name}.mjs`);
    if (!existsSync(f)) {
      missing.push(name);
      continue;
    }
    // An older name only points at the icon's current file.
    const alias = readFileSync(f, 'utf8').match(/from '\.\/([a-z0-9-]+)\.mjs'/);
    const file = alias ? join(lucideDir, `${alias[1]}.mjs`) : f;
    const { __iconData } = await import(pathToFileURL(file).href);
    const real = __iconData.name;
    const seen = icons.get(real);
    if (seen) seen.cats.push(cat);
    else icons.set(real, { cats: [cat], node: __iconData.node });
  }
if (missing.length) console.warn('Not in this Lucide version:', missing.join(' '));

const { chromium } = createRequire(join(root, 'apps/web/package.json'))('@playwright/test');
const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {},
);
const page = await browser.newPage();
const classify = (all) =>
  page.evaluate((all) => {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    document.body.appendChild(svg);
    return all.map(([name, node]) => {
      svg.replaceChildren();
      const els = node.map(([tag, attrs]) => {
        const e = document.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) if (k !== 'key') e.setAttribute(k, v);
        svg.appendChild(e);
        const b = e.getBBox();
        const pt = (x, y) => new DOMPoint(x, y);
        let hit = 0;
        const n = 16;
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++)
            if (
              e.isPointInFill(pt(b.x + ((i + 0.5) / n) * b.width, b.y + ((j + 0.5) / n) * b.height))
            )
              hit++;
        const d = attrs.d ?? '';
        const closed =
          tag === 'rect' ||
          tag === 'circle' ||
          tag === 'ellipse' ||
          tag === 'polygon' ||
          /z/i.test(d) ||
          (tag === 'path' &&
            (() => {
              const L = e.getTotalLength();
              const a = e.getPointAtLength(0);
              const z = e.getPointAtLength(L);
              return L > 0 && Math.hypot(a.x - z.x, a.y - z.y) < 0.6;
            })());
        const cover = hit / (n * n);
        // Open outlines that still wrap an area (a half-hidden second bubble) also fill well.
        const body =
          b.width > 3.2 &&
          b.height > 3.2 &&
          (closed || (b.width > 7 && b.height > 7 && cover > 0.68));
        return { tag, attrs, b, body, area: b.width * b.height, e };
      });
      return [
        name,
        els.map((x) => {
          const cx = x.b.x + x.b.width / 2;
          const cy = x.b.y + x.b.height / 2;
          const inside = els.some(
            (o) =>
              o !== x &&
              o.body &&
              o.area > x.area * 1.25 &&
              x.b.x >= o.b.x - 0.3 &&
              x.b.y >= o.b.y - 0.3 &&
              x.b.x + x.b.width <= o.b.x + o.b.width + 0.3 &&
              x.b.y + x.b.height <= o.b.y + o.b.height + 0.3 &&
              (o.e.isPointInFill(new DOMPoint(cx, cy)) ||
                o.e.isPointInFill(new DOMPoint(x.b.x + 0.4, cy))),
          );
          const role = inside ? 'd' : x.body ? 'b' : 'l';
          const a = Object.entries(x.attrs).filter(([k]) => k !== 'key');
          return x.tag === 'path' ? [role, x.attrs.d] : [role, x.tag, Object.fromEntries(a)];
        }),
      ];
    });
  }, all);
const roles = new Map(await classify([...icons].map(([n, v]) => [n, v.node])));
await browser.close();

const rows = [...icons].map(([name, v]) => {
  const w = (words[name] ?? []).join(' ').toLowerCase().split(/\s+/);
  const extra = [...new Set(w)].filter((x) => x && !name.split('-').includes(x)).slice(0, 14);
  return [name, v.cats, roles.get(name), extra.join(' ')];
});
const json = JSON.stringify(rows).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
writeFileSync(
  OUT,
  `// Generated by scripts/generate-icon-library.mjs. Do not edit by hand.
// Shapes from Lucide (https://lucide.dev), ISC licence; parts derived from Feather, MIT licence.
// The licence texts are in docs/iconverse.md.
/** [name, categories, parts, search words]; parts are [role, path] or [role, tag, attributes]. */
export const ICON_LIBRARY_JSON =
  '${json}';
`,
);
console.log(`${rows.length} icons, ${(json.length / 1024).toFixed(0)} KB`);
