/**
 * Neon Rush, Color Clash and Mind Matrix as a board the phone can mount (docs/games-3d.md): the
 * same 3D worlds and flat pictures as on the web, with the score lines and answer buttons that
 * the web draws in React.
 */
import {
  CC_COLORS,
  CC_PATTERNS,
  CC_SHAPES,
  NR_ZONES,
  type CcObj,
  type WebglGameId,
} from '@sampledge/contracts';
import { mountFlat } from './flat-3d.js';
import { withLook } from './index.js';
import { el, root, type BoardOptions, type BoardView } from './kit.js';
import { getLook } from './look.js';
import type { GameView, GameViewOptions } from './three/index.js';

const CSS = `
.gb-run{aspect-ratio:auto!important;height:clamp(340px,96vw,520px);background:#05070f}
.gb-run>div:first-child{position:absolute;inset:0}
.gb-hud{position:absolute;left:0;right:0;top:0;padding:8px;display:flex;flex-direction:column;gap:6px;color:#fff;font-weight:500;font-size:13px;pointer-events:none}
.gb-hud>div{display:flex;justify-content:space-between;gap:6px}
.gb-hud span{padding:4px 10px;border-radius:11px;background:rgba(0,0,0,.5);font-variant-numeric:tabular-nums}
.gb-hud .ask{align-self:center;text-align:center;font-size:16px;padding:7px 14px}
.gb-time{position:absolute;left:12px;right:60px;bottom:14px;height:8px;border-radius:9px;background:rgba(255,255,255,.2);overflow:hidden}
.gb-time i{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,#67e8f9,#e879f9)}
`;

export function mountRun(game: WebglGameId, o: BoardOptions): BoardView {
  return withLook(o, !!o.load3d, () => run(game, o));
}

function run(game: WebglGameId, o: BoardOptions): BoardView {
  const box = root(o.host, 'Game');
  if (!document.getElementById('gb-run-css')) {
    const st = document.createElement('style');
    st.id = 'gb-run-css';
    st.textContent = CSS;
    document.head.append(st);
  }
  const stage = el('div', 'gb-stage gb-run');
  const host = el('div');
  const hud = el('div', 'gb-hud');
  hud.setAttribute('aria-live', 'polite');
  const time = el('div', 'gb-time');
  const bar = el('i');
  time.append(bar);
  time.hidden = true;
  stage.append(host, hud, time);
  const row = el('div', 'gb-row');
  // The answers come and go: keep their room, so the page does not jump.
  if (game === 'colorclash') row.style.minHeight = '100px';
  box.append(stage, row);

  let view: GameView | null = null;
  let state: unknown;
  let had = false;
  let gone = false;
  let ended = false;
  const act = (a: unknown) => {
    if (!o.locked()) o.act(a as object);
  };
  const button = (label: string, a: object, main = false) => {
    const b = el('button', `gb-chip${main ? ' main' : ''}`, label);
    b.onclick = () => act(a);
    return b;
  };
  if (game === 'neonrush') {
    const left = button('◀', { move: 'left' });
    left.setAttribute('aria-label', 'Steer left');
    const right = button('▶', { move: 'right' });
    right.setAttribute('aria-label', 'Steer right');
    row.append(left, button('⬆ Jump', { move: 'jump' }, true), right);
  }
  let shown = '';
  let offered = '';
  const line = (...xs: (string | null)[]) => {
    const d = el('div');
    for (const x of xs) if (x) d.append(el('span', '', x));
    return d;
  };
  const num = (v: unknown, or = 0) => (typeof v === 'number' ? v : or);
  /** The lines over the picture and the answers under it, from the numbers the picture reports. */
  const tell = (h: Record<string, unknown>) => {
    const lives = '❤️'.repeat(Math.max(0, num(h.lives)));
    let parts: (string | null)[][];
    let ask = '';
    let options: { label: string; a: object; hex?: string }[] = [];
    if (game === 'neonrush') {
      const zone = NR_ZONES[num(h.zone)];
      parts = [
        [
          `⭐ ${num(h.score)}`,
          num(h.mult) > 1 ? `×${num(h.mult)} combo` : null,
          num(h.x2) > 0 ? `⚡ ×2 ${num(h.x2)}s` : null,
          `🛡 ${num(h.shield)}`,
        ],
        [`Zone ${num(h.zone) + 1}: ${zone?.title ?? ''}`, `${num(h.metres)} m`],
      ];
      ask = h.crashed ? '💥 Crashed!' : h.finished ? '🏁 Finish line!' : '';
    } else if (game === 'colorclash') {
      parts = [[`Level ${num(h.level, 1)} · ${num(h.round, 1)}/${num(h.rounds, 20)}`, lives, `⭐ ${num(h.score)}`]]; // prettier-ignore
      ask = (h.prompt as string) || '';
      options = ((h.options as CcObj[] | undefined) ?? []).map((x, i) => ({
        label: `${CC_COLORS[x.c]!.name} · ${CC_SHAPES[x.s]!.name} · ${CC_PATTERNS[x.p]!.name}`,
        a: { pick: i },
        hex: CC_COLORS[x.c]!.hex,
      }));
    } else {
      const need = num(h.need);
      parts = [[`Level ${num(h.level, 1)}/${num(h.levels, 4)} · ${num(h.index, 1)}/${num(h.total, 16)}`, lives, `⭐ ${num(h.score)}`]]; // prettier-ignore
      ask = h.watching ? '👀 Watch closely…' : (h.prompt as string) || '';
      if (!h.watching && need > 0 && (h.type === 'sequence' || h.type === 'pattern'))
        ask += ` (${num(h.tapped)}/${need})`;
      const numbers = (h.numbers as number[] | undefined) ?? [];
      options = numbers.length
        ? numbers.map((n, i) => ({ label: `${n} cubes`, a: { pick: i } }))
        : Array.from({ length: num(h.choices) }, (_, i) => ({ label: `Shape ${i + 1}`, a: { pick: i } })); // prettier-ignore
      if (h.watching) options = [];
    }
    const now = JSON.stringify([parts, ask]);
    if (now !== shown) {
      shown = now;
      hud.replaceChildren(...parts.map((p) => line(...p)), ...(ask ? [el('span', 'ask', ask)] : []));
    } // prettier-ignore
    const left = (h.watching ? h.watchLeft : h.timer) as number | null | undefined;
    time.hidden = typeof left !== 'number';
    if (typeof left === 'number') bar.style.width = `${left * 100}%`;
    const all = JSON.stringify(options);
    if (game !== 'neonrush' && all !== offered) {
      offered = all;
      row.replaceChildren(
        ...options.map((x) => {
          const b = button(x.label, x.a);
          if (x.hex) b.style.setProperty('border-color', x.hex, 'important');
          return b;
        }),
      );
    }
  };
  const options: GameViewOptions = {
    host,
    now: () => o.now(),
    act,
    ended: () => {
      if (ended) return;
      ended = true;
      o.ended();
    },
    hud: tell,
    onLost: () => flat(),
    locked: () => o.locked(),
  };
  const open = (make: (x: GameViewOptions) => GameView) => {
    view?.dispose();
    host.replaceChildren();
    view = make(options);
    if (had) view.set(state);
  };
  const flat = () => {
    if (!gone) open((x) => mountFlat(game, x) as GameView);
  };
  if (o.load3d && getLook().view === '3d')
    void o
      .load3d()
      .then((m) => {
        if (gone) return;
        if (m.webglSupport() === 'none') return flat();
        open({ neonrush: m.mountNeonRush, colorclash: m.mountColorClash, mindmatrix: m.mountMindMatrix }[game]); // prettier-ignore
      })
      .catch(flat);
  else flat();
  return {
    set(s) {
      state = s;
      had = true;
      view?.set(s);
    },
    key(key, down) {
      if (!down) return false;
      const a = view?.key(new KeyboardEvent('keydown', { key }));
      if (!a) return false;
      act(a);
      return true;
    },
    dispose() {
      gone = true;
      view?.dispose();
      box.remove();
    },
  };
}
