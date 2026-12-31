import { NO_INSET, type Inset } from './view-inset';
import type {
  LearnBox,
  LearnCity,
  LearnCountry,
  LearnLine,
  LearnWorld,
} from '@sampledge/contracts';
import { learnFile } from '@sampledge/contracts';
import type { LearnPhysical, RegionMap } from '@/lib/learning';

/**
 * Draws the world on a canvas (docs/learning-hub.md → The map). One painter for everything: the
 * globe's surface, its sharp close-up patch and the flat map all show a window of longitude and
 * latitude, so every style and layer looks the same in 3D and 2D.
 */
export type MapStyle = 'political' | 'physical' | 'terrain' | 'satellite';
export interface MapLayers {
  borders: boolean;
  names: boolean;
  capitals: boolean;
  /** States, provinces and other regions of the selected country. */
  regions: boolean;
  cities: boolean;
  nature: boolean;
  night: boolean;
  /** On the globe only: a beating point on every country, and towers as high as its people are many. */
  markers?: boolean;
  towers?: boolean;
}
export interface MapWindow {
  west: number;
  north: number;
  /** Degrees across and down. */
  w: number;
  h: number;
}
export type Pictures = Partial<
  Record<'satellite' | 'night' | 'relief' | 'terrain', HTMLImageElement>
> & {
  /** A satellite's picture of one day, laid over the whole world (docs/learning-hub.md → Earth Explorer). */
  day?: HTMLImageElement;
};

interface Part {
  path: Path2D;
  box: LearnBox;
}
export interface MapPaths {
  countries: (Part & { code: string; tint: number })[];
  land: Path2D;
  areas: Part[];
  coast: Part[];
  borders: Part[];
  disputed: Part[];
  rivers: (Part & { r: number })[];
  lakes: (Part & { r: number })[];
}

const trace = (path: Path2D, l: ArrayLike<number>, close: boolean) => {
  path.moveTo(l[0]!, l[1]!);
  for (let i = 2; i < l.length; i += 2) path.lineTo(l[i]!, l[i + 1]!);
  if (close) path.closePath();
};
const boxOf = (l: ArrayLike<number>): LearnBox => {
  const b: LearnBox = [180, 90, -180, -90];
  for (let i = 0; i < l.length; i += 2) {
    b[0] = Math.min(b[0], l[i]!);
    b[1] = Math.min(b[1], l[i + 1]!);
    b[2] = Math.max(b[2], l[i]!);
    b[3] = Math.max(b[3], l[i + 1]!);
  }
  return b;
};
const lineParts = (lines: LearnLine[]): Part[] =>
  lines.map((l) => {
    const path = new Path2D();
    trace(path, l, false);
    return { path, box: boxOf(l) };
  });

/** Neighbours never share a colour: each country takes the first tint its neighbours don't use. */
export function tintCountries(countries: LearnCountry[]): Map<string, number> {
  const tint = new Map<string, number>();
  const busy = [...countries].sort((a, b) => b.borders.length - a.borders.length);
  busy.forEach((c, i) => {
    const near = new Set(c.borders.map((b) => tint.get(b)));
    let t = i % TINTS;
    for (let k = 0; k < TINTS && near.has(t); k++) t = (t + 1) % TINTS;
    tint.set(c.code, t);
  });
  return tint;
}
const TINTS = 7;

export function buildPaths(world: LearnWorld, countries: LearnCountry[]): MapPaths {
  const tint = tintCountries(countries);
  const land = new Path2D();
  const shape = (rings: LearnLine[]) => {
    const path = new Path2D();
    for (const r of rings) trace(path, r, true);
    return path;
  };
  return {
    countries: world.shapes.map((s) => {
      const path = shape(s.rings);
      land.addPath(path);
      return { path, box: s.box, code: s.code, tint: s.code ? (tint.get(s.code) ?? 0) : -1 };
    }),
    land,
    areas: world.areas.map((a) => ({ path: shape(a.rings), box: a.box })),
    coast: lineParts(world.coast),
    borders: lineParts(world.borders),
    disputed: lineParts(world.disputed),
    rivers: [],
    lakes: [],
  };
}
export function addNature(paths: MapPaths, nature: LearnPhysical) {
  paths.rivers = nature.rivers.flatMap((r) =>
    r.l.map((l) => {
      const flat = l.flat();
      const path = new Path2D();
      trace(path, flat, false);
      return { path, box: boxOf(flat), r: r.r };
    }),
  );
  paths.lakes = nature.lakes.map((k) => {
    const path = new Path2D();
    for (const ring of k.p) trace(path, ring.flat(), true);
    return { path, box: boxOf(k.p.flat(2)), r: k.r };
  });
}

interface Look {
  sea: string;
  tints: string[];
  open: string;
  line: string;
  coast: string;
  water: string;
}
const LOOKS: Record<'light' | 'dark', Look> = {
  light: {
    sea: '#a9d3f5',
    tints: ['#f7d794', '#a8dba8', '#f5b7b1', '#c9b6e4', '#f9e79f', '#a3d5d3', '#f0c5a0'],
    open: '#e5e7eb',
    line: 'rgba(30,41,99,0.62)',
    coast: 'rgba(30,64,140,0.55)',
    water: '#8fc3ee',
  },
  dark: {
    sea: '#0b1f4d',
    tints: ['#3b6fd6', '#2f9e8f', '#7a5cd1', '#c98a2e', '#3f8f4f', '#b2557f', '#4f7f9f'],
    open: '#64748b',
    line: 'rgba(230,240,255,0.7)',
    coast: 'rgba(170,205,255,0.6)',
    water: '#1b4a94',
  },
};

const meets = (b: LearnBox, v: MapWindow) =>
  b[2] >= v.west && b[0] <= v.west + v.w && b[3] >= v.north - v.h && b[1] <= v.north;

export interface PaintOptions {
  paths: MapPaths;
  pictures: Pictures;
  style: MapStyle;
  layers: MapLayers;
  dark: boolean;
  /** Screen pixels per canvas pixel, so lines keep their thickness. */
  line?: number;
  /** Set to shade the night side here (the globe does it with light instead). */
  sun?: [number, number];
  /** Countries to highlight here (the globe draws its own highlight over the ball). */
  mark?: { hover: string | null; selected: string | null };
}

/** Paints a window of the world; one that crosses the date line gets both sides. */
export function paintMap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: MapWindow,
  o: PaintOptions,
) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = LOOKS[o.dark ? 'dark' : 'light'].sea;
  ctx.fillRect(0, 0, width, height);
  for (const turn of [-360, 0, 360])
    if (view.west < 180 + turn && view.west + view.w > turn - 180)
      paintWorld(ctx, width, height, { ...view, west: view.west - turn }, o);
}

function paintWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: MapWindow,
  o: PaintOptions,
) {
  const look = LOOKS[o.dark ? 'dark' : 'light'];
  const sx = width / view.w;
  const sy = height / view.h;
  const unit = (o.line ?? 1) / Math.sqrt(sx * sy);
  const picture =
    o.style === 'satellite'
      ? o.pictures.satellite
      : o.style === 'physical'
        ? o.pictures.relief
        : o.style === 'terrain'
          ? o.pictures.terrain
          : undefined;
  const onPhoto = o.style === 'satellite' && !!picture;
  ctx.lineJoin = 'round';

  const image = (img: HTMLImageElement) => {
    // The part of the 360° × 180° picture in this window.
    const kx = img.naturalWidth / 360;
    const ky = img.naturalHeight / 180;
    const x0 = Math.max(-180, view.west);
    const x1 = Math.min(180, view.west + view.w);
    const y0 = Math.min(90, view.north);
    const y1 = Math.max(-90, view.north - view.h);
    if (x1 <= x0 || y0 <= y1) return;
    ctx.drawImage(
      img,
      (x0 + 180) * kx,
      (90 - y0) * ky,
      (x1 - x0) * kx,
      (y0 - y1) * ky,
      (x0 - view.west) * sx,
      (view.north - y0) * sy,
      (x1 - x0) * sx,
      (y0 - y1) * sy,
    );
  };
  // From here on the canvas is measured in degrees, north up.
  const degrees = () => ctx.setTransform(sx, 0, 0, -sy, -view.west * sx, view.north * sy);
  const stroke = (parts: Part[], colour: string, px: number, dash?: number[]) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = px * unit;
    ctx.setLineDash(dash ? dash.map((d) => d * unit) : []);
    for (const p of parts) if (meets(p.box, view)) ctx.stroke(p.path);
    ctx.setLineDash([]);
  };

  if (onPhoto) image(picture!);
  else if (picture) {
    ctx.save();
    degrees();
    ctx.clip(o.paths.land, 'evenodd');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    image(picture);
    if (o.dark) {
      ctx.fillStyle = 'rgba(8,18,48,0.28)';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }
  degrees();
  if (!picture)
    for (const c of o.paths.countries)
      if (meets(c.box, view)) {
        ctx.fillStyle = c.tint < 0 ? look.open : c.code === 'AQ' ? '#eef4fb' : look.tints[c.tint]!;
        ctx.fill(c.path, 'evenodd');
      }

  if (o.pictures.day) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    image(o.pictures.day);
    degrees();
  }

  const deg = Math.min(view.w, view.h * 2);
  const depth = deg > 200 ? 2 : deg > 90 ? 4 : deg > 40 ? 6 : 9;
  if (!onPhoto && (o.layers.nature || o.style === 'physical')) {
    ctx.fillStyle = look.water;
    for (const k of o.paths.lakes)
      if (k.r <= depth && meets(k.box, view)) ctx.fill(k.path, 'evenodd');
  }
  if (o.layers.nature || o.style === 'physical')
    stroke(
      o.paths.rivers.filter((r) => r.r <= depth),
      onPhoto ? 'rgba(140,200,255,0.75)' : look.water,
      1.1,
    );
  if (!onPhoto) stroke(o.paths.coast, look.coast, 0.9);
  if (o.layers.borders) {
    const line = onPhoto ? 'rgba(255,255,255,0.75)' : look.line;
    stroke(o.paths.borders, line, onPhoto ? 1 : 0.9);
    if (onPhoto) stroke(o.paths.coast, 'rgba(255,255,255,0.35)', 0.7);
    // Disputed lines are dashed: the map takes no side.
    stroke(o.paths.disputed, line, 1.2, [4, 3]);
  }

  for (const [code, fill, line, px] of [
    [o.mark?.hover, 'rgba(255,255,255,0.25)', '#ffffff', 1.6],
    [o.mark?.selected, 'rgba(250,204,21,0.25)', '#facc15', 2.4],
  ] as const) {
    const c = code && o.paths.countries.find((x) => x.code === code);
    if (!c) continue;
    ctx.fillStyle = fill;
    ctx.fill(c.path, 'evenodd');
    stroke([c], line, px);
  }

  if (o.sun) {
    const [slat, slon] = o.sun;
    const tan = Math.tan(((Math.abs(slat) < 0.3 ? 0.3 : slat) * Math.PI) / 180);
    // Four steps from sunset to full darkness.
    for (const dip of [0, 6, 12, 18]) {
      const night = new Path2D();
      const pole = slat >= 0 ? -90 : 90;
      night.moveTo(-180, pole);
      for (let lon = -180; lon <= 180; lon += 2) {
        const edge = (Math.atan(-Math.cos(((lon - slon) * Math.PI) / 180) / tan) * 180) / Math.PI;
        night.lineTo(lon, Math.max(-90, Math.min(90, edge - (slat >= 0 ? dip : -dip))));
      }
      night.lineTo(180, pole);
      night.closePath();
      ctx.fillStyle = 'rgba(3,8,30,0.2)';
      ctx.fill(night);
      if (dip === 18 && o.pictures.night) {
        ctx.save();
        ctx.clip(night);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'lighten';
        image(o.pictures.night);
        ctx.restore();
      }
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// ─── pictures ───────────────────────────────────────────────────────────────

const pics = new Map<string, Promise<HTMLImageElement>>();
export type PictureName = Exclude<keyof Pictures, 'day'>;
/** Downloads a picture once, sized for the device. */
export function loadPicture(name: PictureName, size: 2048 | 4096): Promise<HTMLImageElement> {
  const url = learnFile(`/learn/img/${name}-${size}.webp`);
  let p = pics.get(url);
  if (!p) {
    p = new Promise((ok, fail) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => {
        pics.delete(url);
        fail(new Error('The picture could not be loaded'));
      };
      img.src = url;
    });
    pics.set(url, p);
  }
  return p;
}
export const PICTURE_OF: Record<MapStyle, PictureName | null> = {
  political: null,
  physical: 'relief',
  terrain: 'terrain',
  satellite: 'satellite',
};

// ─── names, markers and the highlighted country ─────────────────────────────

/** Where a place is on screen, or null when it is behind the globe or outside. */
export type Project = (lat: number, lon: number) => [number, number] | null;
export interface LabelData {
  countries: LearnCountry[];
  cities: LearnCity[];
  nature: LearnPhysical | null;
  world: LearnWorld;
  /** Of the selected country. */
  regions?: RegionMap | null;
}

const widths = new Map<string, number>();
export function drawOver(
  g: CanvasRenderingContext2D,
  width: number,
  height: number,
  project: Project,
  data: LabelData,
  o: {
    layers: MapLayers;
    /** Pixels per degree at the middle: how close we are. */
    scale: number;
    hover: string | null;
    selected: string | null;
    region?: string | null;
    hoverRegion?: string | null;
    marker?: { at: [number, number]; name: string } | null;
    style: MapStyle;
    dark: boolean;
    /** Highlight the hovered and selected country here (the flat map paints them itself). */
    outlines?: boolean;
    /** Fewer names, for the small globe on the first page. */
    small?: boolean;
    /** The chosen country (or region) stands above the ground: where its points are on screen. */
    raised?: Project;
    raisedRegion?: Project;
    /** Pixels from each side that lie under panels: no names there. */
    covered?: Inset;
    colours?: [string, string];
  },
) {
  g.clearRect(0, 0, width, height);
  const outline = (
    code: string,
    fill: string,
    line: string,
    px: number,
    shapes = data.world.shapes,
    on: Project = project,
  ) => {
    for (const s of shapes) {
      if (s.code !== code) continue;
      const path = new Path2D();
      let whole = true;
      for (const r of s.rings) {
        let open = false;
        for (let i = 0; i < r.length; i += 2) {
          const p = on(r[i + 1]!, r[i]!);
          if (!p) {
            open = false;
            whole = false;
          } else if (open) path.lineTo(p[0], p[1]);
          else {
            path.moveTo(p[0], p[1]);
            open = true;
          }
        }
      }
      if (whole) {
        g.fillStyle = fill;
        g.fill(path, 'evenodd');
      }
      g.lineJoin = 'round';
      g.strokeStyle = line;
      g.lineWidth = px;
      g.stroke(path);
    }
  };
  if (o.outlines && o.hover && o.hover !== o.selected)
    outline(o.hover, 'rgba(255,255,255,0.22)', '#ffffff', 1.6);
  if (o.outlines && o.selected) {
    if (o.raised) outline(o.selected, 'rgba(0,0,0,0)', '#ffffff', 1.6, data.world.shapes, o.raised);
    else {
      outline(o.selected, 'rgba(250,204,21,0.2)', 'rgba(250,204,21,0.45)', 6);
      outline(o.selected, 'rgba(0,0,0,0)', '#facc15', 2);
    }
  }

  const regions = o.layers.regions && data.regions?.code === o.selected ? data.regions : null;
  if (regions?.world) {
    const { shapes, borders, disputed } = regions.world;
    if (o.hoverRegion && o.hoverRegion !== o.region)
      outline(o.hoverRegion, 'rgba(255,255,255,0.28)', '#ffffff', 1.2, shapes, o.raised);
    const line = (lines: LearnLine[], dash: number[]) => {
      const path = new Path2D();
      for (const l of lines) {
        let open = false;
        for (let i = 0; i < l.length; i += 2) {
          const p = (o.raised ?? project)(l[i + 1]!, l[i]!);
          if (p) path[open ? 'lineTo' : 'moveTo'](p[0], p[1]);
          open = !!p;
        }
      }
      g.setLineDash(dash);
      g.stroke(path);
      g.setLineDash([]);
    };
    g.lineJoin = 'round';
    g.lineWidth = 1;
    g.strokeStyle =
      o.style === 'satellite' || o.dark ? 'rgba(255,255,255,0.7)' : 'rgba(30,41,99,0.6)';
    line(borders, []);
    line(disputed, [4, 3]);
    if (o.region)
      outline(
        o.region,
        o.raised ? 'rgba(0,0,0,0)' : 'rgba(56,189,248,0.38)',
        o.raised ? '#ffffff' : '#38bdf8',
        o.raised ? 2 : 2.6,
        shapes,
        o.raisedRegion ?? o.raised,
      );
  }

  const edge = o.covered ?? NO_INSET;
  const taken: [number, number, number, number][] = [];
  const lightText = o.style === 'satellite' || o.dark;
  const text = (
    label: string,
    x: number,
    y: number,
    font: string,
    size: number,
    colour: string,
    align: 'center' | 'left' = 'center',
  ): boolean => {
    const key = font + label;
    g.font = font;
    let w = widths.get(key);
    if (w == null) widths.set(key, (w = g.measureText(label).width));
    const x0 = align === 'center' ? x - w / 2 : x;
    const b: [number, number, number, number] = [
      x0 - 3,
      y - size * 0.6,
      x0 + w + 3,
      y + size * 0.6,
    ];
    if (b[0] < edge.left || b[2] > width - edge.right) return false;
    if (b[1] < edge.top || b[3] > height - edge.bottom) return false;
    if (taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) return false;
    taken.push(b);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 3;
    g.strokeStyle = lightText ? 'rgba(4,12,40,0.8)' : 'rgba(255,255,255,0.88)';
    g.strokeText(label, x0, y);
    g.fillStyle = colour;
    g.fillText(label, x0, y);
    return true;
  };
  const FONT = '-apple-system, "Segoe UI", Roboto, sans-serif';
  const dot = (x: number, y: number, r: number, fill: string, ring: string) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = ring;
    g.stroke();
  };
  const ink = lightText ? '#ffffff' : '#0f1b3d';

  if (o.marker) {
    const p = project(...o.marker.at);
    if (p) {
      dot(p[0], p[1], 6, '#ef4444', '#ffffff');
      text(o.marker.name, p[0] + 11, p[1], `700 13px ${FONT}`, 15, ink, 'left');
    }
  }
  const up = o.raised ?? project;
  const upMore = o.raisedRegion ?? up;
  if (regions) {
    const chosen = o.region ? regions.byId.get(o.region) : undefined;
    const seat = chosen?.seatAt && upMore(...chosen.seatAt);
    if (seat && text(chosen!.seat!, seat[0] + 8, seat[1], `700 12px ${FONT}`, 14, ink, 'left'))
      dot(seat[0], seat[1], 4, '#facc15', '#1e293b');
    if (chosen) {
      const at = regions.regions.indexOf(chosen);
      let n = 0;
      for (const [name, lat, lon, , of] of regions.cities) {
        if (of !== at || name === chosen.seat || n > 9) continue;
        const p = upMore(lat, lon);
        if (p && text(name, p[0] + 7, p[1], `500 11px ${FONT}`, 13, ink, 'left')) {
          dot(p[0], p[1], 2.6, '#ffffff', '#1d4ed8');
          n++;
        }
      }
    }
    for (const s of regions.world?.shapes ?? []) {
      const r = regions.byId.get(s.code);
      const p = r?.at && (r.id === o.region ? upMore : up)(...r.at);
      if (!p) continue;
      const on = r.id === o.region || r.id === o.hoverRegion;
      // A name shows once its region is wide enough to carry it.
      const size = Math.max((s.main[2] - s.main[0]) * 0.7, s.main[3] - s.main[1]) * o.scale;
      if (on || size > 44)
        text(
          r.name,
          p[0],
          p[1],
          `${on ? 700 : 600} ${on ? 13 : 11}px ${FONT}`,
          13,
          on ? (o.raised ? '#ffffff' : '#7dd3fc') : ink,
        );
    }
  }
  if (o.layers.names) {
    const boxes = shapeBoxes(data.world);
    const ranked = rankedCountries(data.countries);
    for (const c of ranked) {
      const b = boxes.get(c.code);
      const size = b ? Math.max((b[2] - b[0]) * 0.7, b[3] - b[1]) * o.scale : 0;
      const on = c.code === o.selected || c.code === o.hover;
      // Close up, the names of its regions say more than its own.
      if (regions?.world && on && size > 150) continue;
      // A name shows once its country is wide enough to carry it.
      if (!on && size < (o.small ? 60 : 34)) continue;
      const p = project(...c.at);
      if (!p) continue;
      const px = Math.round(Math.max(11, Math.min(17, 9 + size / 45)));
      text(c.name, p[0], p[1], `${on ? 700 : 600} ${px}px ${FONT}`, px + 3, on ? '#fde047' : ink);
    }
  }
  if (o.layers.capitals && o.scale > 5)
    for (const c of rankedCountries(data.countries))
      for (const cap of c.capitals) {
        const p = cap.at && (c.code === o.selected ? up : project)(...cap.at);
        if (!p) continue;
        if (o.scale < 9 && (c.pop?.v ?? 0) < 2e7) continue;
        if (
          text(
            cap.name,
            p[0] + 7,
            p[1],
            `600 11px ${FONT}`,
            13,
            lightText ? '#fde68a' : '#7c2d12',
            'left',
          )
        )
          dot(p[0], p[1], 3.2, '#facc15', '#1e293b');
      }
  if (o.layers.cities && o.scale > 7) {
    const deep = o.scale > 60 ? 10 : o.scale > 30 ? 7 : o.scale > 15 ? 4 : 2;
    let n = 0;
    for (const c of data.cities) {
      if (c.rank > deep || n > 140) break;
      if (c.capital === 2 && o.layers.capitals) continue;
      const p = (c.country === o.selected ? up : project)(...c.at);
      if (!p) continue;
      if (
        text(
          c.name,
          p[0] + 6,
          p[1],
          `500 11px ${FONT}`,
          13,
          lightText ? '#dbeafe' : '#1e3a8a',
          'left',
        )
      ) {
        dot(p[0], p[1], 2.3, '#ffffff', '#1d4ed8');
        n++;
      }
    }
  }
  if (o.layers.nature && data.nature) {
    for (const [name, lon, lat, kind, rank] of data.nature.labels) {
      if (rank > (o.scale > 25 ? 5 : o.scale > 10 ? 3 : 1)) continue;
      const p = project(lat, lon);
      if (!p) continue;
      const sea = kind === 'ocean' || kind === 'sea';
      const px = kind === 'ocean' ? 14 : 11;
      const colour = sea ? (lightText ? '#bfdbfe' : '#1e40af') : lightText ? '#fcd9b6' : '#78350f';
      text(name, p[0], p[1], `italic 500 ${px}px ${FONT}`, px + 2, colour);
    }
    if (o.scale > 12)
      for (const [name, lon, lat, m] of data.nature.peaks) {
        const p = project(lat, lon);
        if (
          p &&
          text(
            `▲ ${name} ${m} m`,
            p[0],
            p[1],
            `500 11px ${FONT}`,
            13,
            lightText ? '#fcd9b6' : '#78350f',
          )
        )
          continue;
      }
  }
}

let boxCache: { world: LearnWorld; map: Map<string, LearnBox> } | null = null;
export function shapeBoxes(world: LearnWorld): Map<string, LearnBox> {
  if (boxCache?.world !== world)
    boxCache = { world, map: new Map(world.shapes.map((s) => [s.code, s.main])) };
  return boxCache.map;
}
let rankCache: { list: LearnCountry[]; ranked: LearnCountry[] } | null = null;
/** Large countries claim their place on the map first. */
function rankedCountries(list: LearnCountry[]) {
  if (rankCache?.list !== list)
    rankCache = {
      list,
      ranked: [...list].sort(
        (a, b) => (b.area ?? 0) + (b.pop?.v ?? 0) / 100 - (a.area ?? 0) - (a.pop?.v ?? 0) / 100,
      ),
    };
  return rankCache.ranked;
}
