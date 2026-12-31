import { sunAt, whatIsAt } from '@sampledge/contracts';
import { drawOver, paintMap } from './map-paint';
import { drawDots, nearDot, type Shown } from './map-dots';
import { createInset } from './view-inset';
import {
  ease,
  fit,
  gestures,
  layerCanvas,
  wrap,
  type EngineInput,
  type EngineOptions,
  type MapEngine,
} from './map-engine';

/** The flat world map: the same layers as the globe, and what devices without 3D get. */
export function createFlatMap(input: EngineInput): MapEngine {
  const { host } = input;
  const base = layerCanvas(host);
  const over = layerCanvas(host);
  over.style.touchAction = input.small ? 'pan-y' : 'none';
  over.style.cursor = 'grab';
  let o: EngineOptions = input.options;
  let hover: string | null = null;
  let lat = 15;
  let lon = 11; // cuts the map at the Bering Strait, through no country
  /** Pixels per degree of latitude. */
  let scale = 0;
  let raf = 0;
  let speed: { x: number; y: number } | null = null;
  let flight: { t: number; ms: number; from: number[]; to: number[] } | null = null;
  let last = 0;
  /** The points on screen, to press. */
  let shown: Shown[] = [];
  let gone = false;

  const inset = createInset(host);
  /** Where the middle of the free part stands. */
  const middle = (): [number, number] => {
    const [x, y] = inset.shift();
    return [host.clientWidth / 2 + x, host.clientHeight / 2 + y];
  };
  const least = () => Math.max(host.clientWidth / 360, host.clientHeight / 175);
  /** Near a country the map narrows towards the poles, so shapes keep their proportions. */
  const squeeze = () => {
    const near = Math.max(0, Math.min(1, (scale / least() - 1.5) / 3));
    return 1 + (Math.cos((Math.min(Math.abs(lat), 72) * Math.PI) / 180) - 1) * near;
  };
  const clamp = () => {
    scale = Math.max(least(), Math.min(160, scale || least()));
    const above = middle()[1] / scale;
    const below = host.clientHeight / scale - above;
    const [low, high] = [below - 88, 88 - above];
    lat = low > high ? (low + high) / 2 : Math.max(low, Math.min(high, lat));
    lon = wrap(lon);
  };
  const project = (la: number, lo: number): [number, number] | null => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    const [mx, my] = middle();
    // The copy of the place that is nearest to the middle of the picture, which panels may move.
    const off = (mx - w / 2) / (scale * squeeze());
    const x = mx + (wrap(lo - lon + off) - off) * scale * squeeze();
    const y = my - (la - lat) * scale;
    return x < -60 || x > w + 60 || y < -30 || y > h + 30 ? null : [x, y];
  };
  const spot = (x: number, y: number): [number, number] => [
    lat - (y - middle()[1]) / scale,
    wrap(lon + (x - middle()[0]) / (scale * squeeze())),
  ];

  const frame = (now: number) => {
    raf = 0;
    if (gone) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    let more = false;
    if (flight) {
      flight.t += dt * 1000;
      const k = ease(Math.min(1, flight.t / flight.ms));
      const [a, b] = [flight.from, flight.to];
      lat = a[0]! + (b[0]! - a[0]!) * k;
      lon = wrap(a[1]! + wrap(b[1]! - a[1]!) * k);
      scale = a[2]! * (b[2]! / a[2]!) ** k;
      if (flight.t >= flight.ms) flight = null;
      more = true;
    } else if (speed) {
      lon -= (speed.x * dt) / (scale * squeeze());
      lat += (speed.y * dt) / scale;
      const drop = Math.exp(-4 * dt);
      speed = { x: speed.x * drop, y: speed.y * drop };
      if (Math.hypot(speed.x, speed.y) < 8) speed = null;
      more = true;
    }
    if (inset.tick(dt, !!input.still)) more = true;
    clamp();
    const { w, h, ratio } = fit(base, host);
    fit(over, host);
    const across = w / (scale * squeeze());
    const down = h / scale;
    const [mx, my] = middle();
    paintMap(
      base.getContext('2d')!,
      base.width,
      base.height,
      { west: lon - mx / (scale * squeeze()), north: lat + my / scale, w: across, h: down },
      {
        paths: input.paths,
        pictures: o.pictures,
        style: o.style,
        layers: o.layers,
        dark: o.dark,
        line: ratio,
        sun: o.layers.night ? sunAt(new Date(o.when ?? Date.now())) : undefined,
        mark: { hover, selected: o.selected },
      },
    );
    const g = over.getContext('2d')!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawOver(g, w, h, project, input.data(), {
      layers: o.layers,
      scale,
      hover,
      selected: o.selected,
      region: o.region,
      hoverRegion: o.hoverRegion,
      marker: o.marker,
      style: o.style,
      dark: o.dark,
      small: input.small,
      covered: inset.covered(),
    });
    shown = drawDots(g, project, o.dots, o.dot);
    if (more) wake();
    else last = 0;
  };
  const wake = () => {
    if (!raf && !gone) raf = requestAnimationFrame(frame);
  };

  const drop = gestures(
    over,
    {
      down: () => {
        speed = null;
        flight = null;
        over.style.cursor = 'grabbing';
      },
      drag: (dx, dy) => {
        lon -= dx / (scale * squeeze());
        lat += dy / scale;
        wake();
      },
      throw: (x, y) => {
        if (!input.still) speed = { x, y };
        wake();
      },
      zoom: (f, x, y) => {
        flight = null;
        const before = spot(x, y);
        scale *= f;
        clamp();
        const after = spot(x, y);
        lat += before[0] - after[0];
        lon += wrap(before[1] - after[1]);
        wake();
      },
      tap: (x, y) => {
        over.style.cursor = 'grab';
        const dot = nearDot(shown, x, y);
        if (dot) return input.onDot?.(dot.id);
        const at = spot(x, y);
        input.onPick(whatIsAt(input.world, ...at), at);
      },
      hover: (x, y) => {
        over.style.cursor = 'grab';
        const at = spot(x, y);
        const s = whatIsAt(input.world, ...at);
        const dot = nearDot(shown, x, y);
        input.onHover(s, x, y, at, dot);
        if (s.code !== hover) {
          hover = s.code;
          wake();
        }
        if (dot || s.code || s.area) over.style.cursor = 'pointer';
      },
      leave: () => {
        input.onHover(null, 0, 0);
        hover = null;
        wake();
      },
    },
    { wheel: !input.small },
  );
  const ro = new ResizeObserver(wake);
  ro.observe(host);
  wake();

  const go = (to: number[]) => {
    speed = null;
    if (input.still) [lat, lon, scale] = to as [number, number, number];
    else flight = { t: 0, ms: 1100, from: [lat, lon, scale || least()], to };
    wake();
  };
  return {
    set(next) {
      o = { ...o, ...next };
      wake();
    },
    fly(to) {
      if (!to) return go([15, 11, least()]);
      const size = (Math.min(...inset.free()) * 0.7) / to.span;
      go([to.at[0], to.at[1], Math.max(least(), Math.min(120, size))]);
    },
    zoom(f) {
      go([lat, lon, Math.max(least(), Math.min(160, scale * f))]);
    },
    nudge(dx, dy) {
      go([lat - (dy * host.clientHeight) / scale, lon + (dx * host.clientWidth) / scale, scale]);
    },
    centre: () => [lat, lon],
    inset(i) {
      if (inset.set(i)) wake();
    },
    redraw: wake,
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      drop();
      base.remove();
      over.remove();
    },
  };
}
