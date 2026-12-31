/**
 * Shared parts of the canvas boards (docs/games-adventure.md): the drawing surface and its loop,
 * particles, sounds made on the device, and on-screen buttons. No libraries and no image or sound
 * files; everything is drawn or synthesised, so the same code runs on the web and in the phone's
 * WebView.
 */

export interface BoardOptions {
  host: HTMLElement;
  /** Play time in ms (the clock moves are stamped with). */
  now(): number;
  /** Makes a move. */
  act(action: object): void;
  /** The run on screen has ended: move the checked copy to the end too. */
  ended(): void;
  /** Moves aren't taken now (counting down, paused, finishing). */
  locked(): boolean;
  /** Loads the 3D scenes (their own download); without it the board is flat. */
  load3d?(): Promise<typeof import('./three/index.js')>;
  /** The app's own sound switch. Without it the board shows its own button. */
  muted?(): boolean;
}
export interface BoardView<S = unknown> {
  /** A new checked position. */
  set(state: S): void;
  /** A key went down or up; true when the board uses it. */
  key(key: string, down: boolean): boolean;
  dispose(): void;
}

export const W = 800;
export const H = 500;
export const reduced = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Styles every board shares; added once per page. */
const CSS = `
.gb{position:relative;display:flex;flex-direction:column;gap:10px;width:100%;font-family:inherit;color:#0f172a;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.gb *{box-sizing:border-box}
.gb-stage{position:relative;width:100%;aspect-ratio:8/5;border-radius:18px;overflow:hidden;background:#0f172a;box-shadow:0 10px 30px rgba(15,23,42,.25);touch-action:none}
.gb-stage:fullscreen{border-radius:0}
.gb-3d{position:absolute;inset:0;opacity:0;transition:opacity .35s}
.gb-3d.on{opacity:1}
.gb-load{position:absolute;left:0;right:0;bottom:14px;text-align:center;color:#fff;font-weight:500;font-size:13px;text-shadow:0 1px 3px #000;pointer-events:none}
.gb-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.gb button{font:inherit;cursor:pointer;border:0;touch-action:manipulation}
.gb button:focus-visible{outline:3px solid #6366f1;outline-offset:2px}
.gb button{font-family:inherit}
.gb-pad{display:flex;justify-content:space-between;gap:10px}
.gb-pad>div{display:flex;gap:10px}
.gb-aim{flex-wrap:wrap;align-items:center}
.gb-slider{display:flex;flex-direction:column;gap:2px;font-size:12px;font-weight:500;color:#0f172a;background:#e2e8f0;border-radius:12px;padding:6px 10px;min-width:120px}
.gb-slider input{width:100%;accent-color:#6366f1;touch-action:none}
.gb-key:disabled{opacity:.45}
.gb-key{min-width:64px;flex:none;padding:0 14px;height:58px;border-radius:16px!important;background:#e2e8f0;color:#0f172a;white-space:nowrap;font-size:24px!important;font-weight:500;box-shadow:0 4px 0 #94a3b8;transition:transform .08s,box-shadow .08s}
.gb-key.on,.gb-key:active{transform:translateY(3px);box-shadow:0 1px 0 #94a3b8}
.gb-key.main{background:#6366f1;color:#fff;box-shadow:0 4px 0 #4338ca;min-width:110px}
@media (max-width:480px){.gb-key{flex:0 1 auto;min-width:52px;padding:0 9px;font-size:18px!important}.gb-key.main{min-width:80px}.gb-pad,.gb-pad>div{gap:7px}}
.gb-key.main.on,.gb-key.main:active{box-shadow:0 1px 0 #4338ca}
.gb-sound{position:absolute;right:10px;bottom:10px;z-index:3;width:38px;height:38px;border-radius:12px!important;background:rgba(15,23,42,.55);color:#fff;font-size:17px!important}
.gb-gear{position:absolute;right:10px;bottom:10px;z-index:4;width:38px;height:38px;border-radius:12px!important;background:rgba(15,23,42,.55);color:#fff;font-size:18px!important}
.gb-stage{container-type:inline-size}
@container (max-width:480px){.gb-gear,.gb-sound{width:30px!important;height:30px!important;font-size:14px!important;opacity:.75}}
.gb-gear+.gb-sound,.gb-sound+.gb-gear{right:56px}
.gb-top .gb-gear,.gb-top .gb-sound{bottom:auto;top:16px;right:18%!important}
.gb-top .gb-sound{right:calc(18% + 44px)!important}
@container (max-width:480px){.gb-top .gb-gear,.gb-top .gb-sound{top:5px}.gb-top .gb-sound{right:calc(18% + 34px)!important}}
.gb-pad .gb-tools{display:flex;gap:7px;align-items:center}
.gb-pad .gb-tools button{position:static!important;width:42px!important;height:42px!important;background:rgba(100,116,139,.55);opacity:1}
.gb-panel{position:absolute;right:10px;bottom:56px;z-index:5;width:min(270px,calc(100% - 20px));max-height:calc(100% - 66px);overflow:auto;border-radius:16px;padding:12px;background:rgba(15,23,42,.94);color:#fff;font-size:13px;box-shadow:0 12px 34px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:9px;touch-action:auto}
.gb-panel h3{margin:0;font-size:12px;font-weight:500;opacity:.75}
.gb-seg{display:flex;gap:4px;padding:3px;border-radius:12px;background:rgba(255,255,255,.1)}
.gb-seg button{flex:1;padding:7px 4px;border-radius:9px!important;background:transparent;color:#fff;font-weight:500;font-size:13px!important}
.gb-seg button[aria-pressed=true]{background:#6366f1}
.gb-swatches{display:grid;grid-template-columns:repeat(6,1fr);gap:7px}
.gb-swatches button{aspect-ratio:1;border-radius:9px!important;border:2px solid rgba(255,255,255,.25)!important}
.gb-swatches button[aria-pressed=true]{border-color:#fff!important;box-shadow:0 0 0 2px #6366f1}
.gb-row{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
.gb-chip{padding:10px 14px;border-radius:14px!important;background:#fff;color:#0f172a;font-weight:500;border:2px solid #e2e8f0!important;transition:transform .12s,border-color .12s}
.gb-chip:hover{transform:translateY(-2px)}
.gb-chip.on{border-color:#6366f1!important;background:#eef2ff}
.gb-chip.main{background:#6366f1;color:#fff;border-color:#6366f1!important}
.gb-chip:disabled{opacity:.45;cursor:default;transform:none}
@keyframes gb-pop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
@keyframes gb-shake{0%,100%{transform:none}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
@keyframes gb-bob{0%,100%{transform:none}50%{transform:translateY(-4px)}}
.gb-pop{animation:gb-pop .35s ease-out}
.gb-shake{animation:gb-shake .25s 2}
.gb-bob{animation:gb-bob 1.6s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.gb *{animation:none!important;transition:none!important}}
`;
export function root(host: HTMLElement, label: string): HTMLDivElement {
  if (!document.getElementById('gb-css')) {
    const st = document.createElement('style');
    st.id = 'gb-css';
    st.textContent = CSS;
    document.head.append(st);
  }
  const el = document.createElement('div');
  el.className = 'gb';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', label);
  host.replaceChildren(el);
  return el;
}
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  if (e instanceof HTMLButtonElement) e.type = 'button';
  return e;
}

// ---------------------------------------------------------------- sound

const SOUND_KEY = 'sc.games.sound';
type Note = [hz: number, ms: number, type?: OscillatorType];
const TUNES: Record<string, Note[]> = {
  jump: [[330, 60], [520, 70]],
  hop: [[420, 45]],
  near: [[1180, 35], [1560, 60]],
  cue: [[320, 25, 'square'], [180, 50, 'triangle']],
  knock: [[900, 14, 'square'], [520, 22, 'triangle']],
  rail: [[210, 40, 'triangle']],
  land: [[150, 50, 'square'], [110, 60, 'triangle']],
  coin: [[988, 50], [1319, 90]],
  gem: [[784, 60], [988, 60], [1319, 130]],
  box: [[523, 50], [784, 90]],
  stomp: [[240, 50, 'square'], [160, 60, 'square']],
  gate: [[660, 45]],
  hurt: [[220, 90, 'sawtooth'], [140, 160, 'sawtooth']],
  miss: [[200, 90]],
  slip: [[180, 80, 'square']],
  snip: [[2400, 18, 'square'], [1800, 18, 'square']],
  rub: [[700, 40], [900, 40]],
  pick: [[600, 40]],
  air: [[500, 60], [620, 60], [740, 80]],
  heart: [[660, 70], [880, 120]],
  flag: [[523, 70], [659, 70], [784, 120]],
  shield: [[440, 60], [660, 60], [880, 120]],
  block: [[300, 60, 'square'], [600, 90]],
  magnet: [[392, 50], [523, 50], [659, 50], [784, 90]],
  slow: [[784, 90], [587, 90], [440, 140]],
  double: [[880, 60], [1175, 60], [1760, 120]],
  clean: [[784, 70], [1047, 70], [1319, 70], [1568, 150]],
  wave: [[523, 80], [784, 140]],
  bell: [[1320, 60], [1056, 90]],
  dice: [[300, 30, 'square'], [420, 30, 'square'], [260, 30, 'square'], [500, 40, 'square']],
  step: [[520, 35]],
  home: [[523, 70], [659, 70], [784, 70], [1047, 160]],
  stage: [[523, 90], [659, 90], [784, 90], [1047, 220]],
  place: [[190, 28, 'triangle'], [120, 45, 'triangle']],
  take: [[260, 30, 'square'], [130, 70, 'triangle']],
  castle: [[190, 28, 'triangle'], [120, 60, 'triangle'], [190, 28, 'triangle'], [120, 45, 'triangle']],
  check: [[880, 80], [698, 130]],
  tock: [[1500, 14, 'square']],
  lost: [[392, 130], [330, 130], [262, 240]],
  swish: [[900, 30, 'triangle'], [520, 45, 'triangle']],
  slash: [[1700, 22, 'sawtooth'], [700, 40, 'sawtooth'], [240, 70, 'square']],
  clang: [[2100, 35, 'square'], [1580, 60], [2380, 110]],
  smash: [[170, 50, 'square'], [90, 110, 'sawtooth']],
  fire: [[260, 40, 'sawtooth'], [420, 60, 'sawtooth'], [300, 50, 'sawtooth']],
  ice: [[1760, 40], [2090, 40], [2640, 90]],
  zap: [[1400, 30, 'square'], [900, 30, 'square'], [1700, 40, 'square']],
  burn: [[200, 60, 'sawtooth'], [150, 80, 'sawtooth']],
  boom: [[120, 70, 'square'], [70, 160, 'sawtooth']],
  shot: [[420, 25, 'square'], [170, 60, 'square']],
  crash: [[340, 25, 'square'], [210, 35, 'square'], [280, 25, 'square'], [120, 60, 'square']],
  flap: [[300, 30], [400, 35]],
  throw: [[380, 35], [560, 45], [720, 40]],
  roar: [[110, 140, 'sawtooth'], [150, 160, 'sawtooth'], [90, 220, 'sawtooth']],
}; // prettier-ignore
export type Mood = 'happy' | 'fast' | 'calm';
const MOODS: Record<Mood, { ms: number; wave: OscillatorType; chords: number[][]; tune: number[] }> = {
  happy: { ms: 210, wave: 'triangle', chords: [[3, 7, 10], [8, 12, 15], [10, 14, 17], [3, 7, 10]], tune: [1, 0, 1, 1, 0, 1, 1, 0] },
  fast: { ms: 145, wave: 'square', chords: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], tune: [1, 1, 0, 1, 1, 0, 1, 0] },
  calm: { ms: 380, wave: 'sine', chords: [[0, 4, 7], [5, 9, 12], [9, 12, 16], [7, 11, 14]], tune: [1, 0, 0, 1, 0, 1, 0, 0] },
}; // prettier-ignore
export class Sound {
  private ctx: AudioContext | null = null;
  on = true;
  constructor(private muted?: () => boolean) {
    try {
      this.on = localStorage.getItem(SOUND_KEY) !== 'off';
    } catch {
      // private mode
    }
  }
  toggle() {
    this.on = !this.on;
    try {
      localStorage.setItem(SOUND_KEY, this.on ? 'on' : 'off');
    } catch {
      // private mode
    }
    if (this.on) this.play('coin');
  }
  play(name: string) {
    const notes = TUNES[name] ?? (name.startsWith('use') ? TUNES.rub : undefined);
    if ((this.muted ? this.muted() : !this.on) || !notes) return;
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      let at = this.ctx.currentTime;
      for (const [hz, ms, type] of notes) {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = type ?? 'triangle';
        o.frequency.value = hz;
        g.gain.setValueAtTime(0.07, at);
        g.gain.exponentialRampToValueAtTime(0.001, at + ms / 1000);
        o.connect(g).connect(this.ctx.destination);
        o.start(at);
        o.stop(at + ms / 1000);
        at += ms / 1000;
      }
    } catch {
      // no sound on this device
    }
  }
  button(): HTMLElement | string {
    if (this.muted) return '';
    const b = el('button', 'gb-sound');
    const show = () => {
      b.textContent = this.on ? '🔊' : '🔇';
      b.setAttribute('aria-label', this.on ? 'Turn game sound off' : 'Turn game sound on');
    };
    b.onclick = () => {
      this.toggle();
      show();
    };
    show();
    return b;
  }
  /** One note of an instrument, `semi` half steps from the lowest A. */
  tone(semi: number, vol: number, len: number, type: OscillatorType = 'triangle') {
    if (this.muted ? this.muted() : !this.on) return;
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      const at = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.value = 220 * 2 ** (semi / 12);
      g.gain.setValueAtTime(vol, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(g).connect(this.ctx.destination);
      o.start(at);
      o.stop(at + len);
    } catch {
      // no sound on this device
    }
  }
  private beat: ReturnType<typeof setTimeout> | 0 = 0;
  private step = 0;
  /** A quiet tune made on the device: a walking bass and a few notes over four chords. */
  music(on: boolean, mood: Mood = 'happy') {
    if (!on) {
      if (this.beat) clearTimeout(this.beat);
      this.beat = 0;
      return;
    }
    if (this.beat) return;
    const m = MOODS[mood];
    const play = () => {
      this.beat = setTimeout(play, m.ms);
      if ((this.muted ? this.muted() : !this.on) || document.hidden) return;
      try {
        this.ctx ??= new AudioContext();
        if (this.ctx.state !== 'running') return void this.ctx.resume();
        const k = this.step++;
        const chord = m.chords[Math.floor(k / 8) % m.chords.length]!;
        const note = (semi: number, vol: number, type: OscillatorType, len: number) => {
          const at = this.ctx!.currentTime;
          const o = this.ctx!.createOscillator();
          const g = this.ctx!.createGain();
          o.type = type;
          o.frequency.value = 220 * 2 ** (semi / 12);
          g.gain.setValueAtTime(0.0001, at);
          g.gain.linearRampToValueAtTime(vol, at + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, at + len);
          o.connect(g).connect(this.ctx!.destination);
          o.start(at);
          o.stop(at + len);
        };
        if (k % 4 === 0) note(chord[0]! - 12, 0.03, 'triangle', 0.5);
        if (m.tune[k % m.tune.length]) note(chord[(k * 5 + (k >> 3)) % 3]! + (k % 3 === 0 ? 12 : 0), 0.014, m.wave, 0.35); // prettier-ignore
      } catch {
        // no sound on this device
      }
    };
    play();
  }
  close() {
    this.music(false);
    void this.ctx?.close().catch(() => undefined);
  }
}

// ---------------------------------------------------------------- canvas

export type Ctx = CanvasRenderingContext2D;
/** A canvas with its own 800 × 500 coordinates and a loop that rests while it can't be seen. */
export class Stage {
  readonly el = el('div', 'gb-stage');
  readonly ctx: Ctx;
  private canvas = el('canvas');
  private raf = 0;
  private last = 0;
  private ro: ResizeObserver;
  private seen = true;
  private io: IntersectionObserver;
  readonly calm = reduced();
  constructor(private draw: (c: Ctx, dt: number, time: number) => void) {
    this.canvas.setAttribute('aria-hidden', 'true');
    this.el.append(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.ro = new ResizeObserver(() => this.size());
    this.ro.observe(this.el);
    this.io = new IntersectionObserver((x) => (this.seen = x.at(-1)!.isIntersecting));
    this.io.observe(this.el);
  }
  /** Sizes the canvas to its place on the page. */
  fit() {
    this.size();
  }
  private size() {
    const w = this.el.clientWidth;
    if (!w) return;
    const k = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * k);
    this.canvas.height = Math.round((w * k * H) / W);
    this.frame(performance.now(), true);
  }
  /** Draws one frame now (over a 3D picture, whose loop calls this). */
  frame(time: number, once = false) {
    const dt = Math.min(50, time - (this.last || time));
    if (!once) this.last = time;
    const k = this.canvas.width / W;
    this.ctx.setTransform(k, 0, 0, k, 0, 0);
    this.draw(this.ctx, once ? 0 : dt, time);
  }
  start() {
    const tick = (time: number) => {
      this.raf = requestAnimationFrame(tick);
      if (this.seen) this.frame(time);
    };
    this.size();
    this.raf = requestAnimationFrame(tick);
  }
  /** A pointer position in the 800 × 500 coordinates. */
  at(e: PointerEvent): { x: number; y: number } {
    const r = this.el.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.io.disconnect();
  }
}

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill?: string) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
}
export function disc(c: Ctx, x: number, y: number, r: number, fill: string) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}
export function oval(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string, rot = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}
export function text(
  c: Ctx,
  s: string,
  x: number,
  y: number,
  size: number,
  fill = '#fff',
  align: CanvasTextAlign = 'center',
  weight = 500,
) {
  c.font = `${weight} ${size}px system-ui,-apple-system,"Segoe UI",Roboto,"Noto Color Emoji",sans-serif`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillStyle = fill;
  c.fillText(s, x, y);
}
export function sky(c: Ctx, stops: string[]) {
  const g = c.createLinearGradient(0, 0, 0, H);
  stops.forEach((s, i) => g.addColorStop(i / Math.max(1, stops.length - 1), s));
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
}
export function cloud(c: Ctx, x: number, y: number, s: number, fill = 'rgba(255,255,255,.85)') {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, 18 * s, 0, 7);
  c.arc(x + 20 * s, y - 9 * s, 22 * s, 0, 7);
  c.arc(x + 44 * s, y, 18 * s, 0, 7);
  c.rect(x, y, 44 * s, 18 * s);
  c.fill();
}
/** Rolling hills that drift slower than the world. */
export function hills(c: Ctx, shift: number, base: number, size: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(0, H);
  for (let x = 0; x <= W; x += 20) {
    const p = (x + shift) / size;
    c.lineTo(x, base - Math.sin(p) * 26 - Math.sin(p * 2.3 + 1) * 12);
  }
  c.lineTo(W, H);
  c.fill();
}
export function hearts(c: Ctx, n: number, x: number, y: number) {
  text(c, n > 5 ? `❤️ × ${n}` : '❤️'.repeat(Math.max(0, n)), x, y, 18, '#fff', 'left');
}
/** Score, lives and time over the picture; `y` moves it off a board whose top row matters. */
export function hud(c: Ctx, left: string, right: string, lives: number, y = 12) {
  c.font = '500 18px system-ui,sans-serif';
  const w = Math.max(110, c.measureText(left).width + 28);
  rr(c, 12, y, w, 34, 17, 'rgba(15,23,42,.6)');
  text(c, left, 12 + w / 2, y + 18, 18);
  const w2 = Math.max(80, c.measureText(right).width + 28);
  if (right) {
    // Room for the sound button in the bottom corner.
    const x = W - (y > H / 2 ? 58 : 12) - w2;
    rr(c, x, y, w2, 34, 17, 'rgba(15,23,42,.6)');
    text(c, right, x + w2 / 2, y + 18, 18);
  }
  const w3 = lives > 5 ? 88 : Math.max(1, lives) * 25 + 16;
  rr(c, 22 + w, y, w3, 34, 17, 'rgba(15,23,42,.6)');
  hearts(c, lives, 32 + w, y + 18);
}

interface Bit { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; fill: string; label?: string } // prettier-ignore
/** Sparks and floating "+50" labels, in screen coordinates. */
export class Sparks {
  private bits: Bit[] = [];
  burst(x: number, y: number, fills: string[], n = 12, speed = 160) {
    if (reduced()) return;
    for (let i = 0; i < n && this.bits.length < 220; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const v = speed * (0.5 + Math.random() * 0.7);
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: 0, max: 450 + Math.random() * 350, r: 2 + Math.random() * 3.5, fill: fills[i % fills.length]! }); // prettier-ignore
    }
  }
  label(x: number, y: number, label: string, fill = '#fff') {
    // The same words don't pile up while something keeps happening.
    if (this.bits.some((b) => b.label === label && b.life < 350)) return;
    this.bits.push({ x, y, vx: 0, vy: -55, life: 0, max: 900, r: 18, fill, label });
  }
  draw(c: Ctx, dt: number, dx = 0) {
    this.bits = this.bits.filter((b) => (b.life += dt) < b.max);
    for (const b of this.bits) {
      b.x += (b.vx * dt) / 1000 + dx;
      b.y += (b.vy * dt) / 1000;
      if (!b.label) b.vy += dt * 0.4;
      c.globalAlpha = 1 - b.life / b.max;
      if (b.label) text(c, b.label, b.x, b.y, b.r, b.fill);
      else disc(c, b.x, b.y, b.r, b.fill);
    }
    c.globalAlpha = 1;
  }
}

/** On-screen buttons that can be held, several at once. */
export function holdButton(
  label: string,
  aria: string,
  change: (down: boolean) => void,
  cls = '',
): HTMLButtonElement {
  const b = el('button', `gb-key ${cls}`, label);
  b.setAttribute('aria-label', aria);
  let down = false;
  const set = (v: boolean) => {
    if (v === down) return;
    down = v;
    b.classList.toggle('on', v);
    change(v);
  };
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      b.setPointerCapture(e.pointerId);
    } catch {
      // the pointer is already gone
    }
    set(true);
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    b.addEventListener(t, () => set(false));
  // Enter or Space on a focused button is a short press.
  b.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && set(true));
  b.addEventListener('keyup', () => set(false));
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  return b;
}
