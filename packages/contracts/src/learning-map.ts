/**
 * The Learning Hub's map (docs/learning-hub.md → The map): reads the TopoJSON file into plain
 * longitude/latitude lines, and answers "what is here?". Pure, so web and phone share it.
 */

type Arcs = number[][] | number[][][];
interface TopoGeometry {
  type: 'Polygon' | 'MultiPolygon' | 'LineString' | 'MultiLineString' | null;
  id?: string;
  properties?: { n: string; d: string; of: string[] };
  arcs?: Arcs | number[];
}
export interface LearnTopo {
  arcs: [number, number][][];
  transform: { scale: [number, number]; translate: [number, number] };
  objects: Record<'countries' | 'areas' | 'disputed', { geometries: TopoGeometry[] }>;
}

/** A closed or open line: lon, lat, lon, lat… */
export type LearnLine = Float32Array;
/** [west, south, east, north] in degrees. */
export type LearnBox = [number, number, number, number];
export interface LearnShape {
  code: string;
  rings: LearnLine[];
  box: LearnBox;
  /** The box of the biggest part: France without its far islands, for zooming. */
  main: LearnBox;
}
export interface LearnArea extends Omit<LearnShape, 'code'> {
  name: string;
  /** Who administers and who claims it, in neutral words. */
  text: string;
  countries: string[];
}
export interface LearnWorld {
  shapes: LearnShape[];
  areas: LearnArea[];
  /** Coasts, agreed borders and disputed ones, each drawn in its own way. */
  coast: LearnLine[];
  borders: LearnLine[];
  disputed: LearnLine[];
}

const boxOf = (lines: LearnLine[]): LearnBox => {
  const b: LearnBox = [180, 90, -180, -90];
  for (const l of lines)
    for (let i = 0; i < l.length; i += 2) {
      b[0] = Math.min(b[0], l[i]!);
      b[1] = Math.min(b[1], l[i + 1]!);
      b[2] = Math.max(b[2], l[i]!);
      b[3] = Math.max(b[3], l[i + 1]!);
    }
  return b;
};
const sizeOf = (b: LearnBox) =>
  (b[2] - b[0]) * (b[3] - b[1]) * Math.cos((((b[1] + b[3]) / 2) * Math.PI) / 180);

export function readWorld(topo: LearnTopo): LearnWorld {
  const { scale, translate } = topo.transform;
  const arcs = topo.arcs.map((a) => {
    const o = new Float32Array(a.length * 2);
    let x = 0;
    let y = 0;
    a.forEach(([dx, dy], i) => {
      x += dx;
      y += dy;
      o[i * 2] = x * scale[0] + translate[0];
      o[i * 2 + 1] = y * scale[1] + translate[1];
    });
    return o;
  });
  const ring = (ids: number[]): LearnLine => {
    const pts: number[] = [];
    for (const id of ids) {
      const a = arcs[id < 0 ? ~id : id]!;
      const n = a.length / 2;
      // Neighbouring arcs share a point: keep it once.
      for (let k = pts.length ? 1 : 0; k < n; k++) {
        const i = id < 0 ? n - 1 - k : k;
        pts.push(a[i * 2]!, a[i * 2 + 1]!);
      }
    }
    return Float32Array.from(pts);
  };
  const polygons = (g: TopoGeometry): number[][][] =>
    g.type === 'MultiPolygon'
      ? (g.arcs as unknown as number[][][])
      : g.type === 'Polygon'
        ? [g.arcs as number[][]]
        : [];
  const read = (g: TopoGeometry) => {
    const polys = polygons(g).map((p) => p.map(ring));
    const rings = polys.flat();
    let main = polys[0]?.[0] ? boxOf([polys[0][0]]) : boxOf(rings);
    for (const p of polys) {
      const b = boxOf([p[0]!]);
      if (sizeOf(b) > sizeOf(main)) main = b;
    }
    return { rings, box: boxOf(rings), main };
  };

  const used = new Uint8Array(arcs.length);
  const inArea = new Uint8Array(arcs.length);
  for (const g of topo.objects.countries.geometries)
    for (const id of polygons(g).flat(2)) used[id < 0 ? ~id : id]!++;
  for (const g of topo.objects.areas.geometries)
    for (const id of polygons(g).flat(2)) inArea[id < 0 ? ~id : id] = 1;
  const flagged = new Uint8Array(arcs.length);
  for (const g of topo.objects.disputed.geometries) {
    const ids = g.type === 'LineString' ? (g.arcs as number[]) : (g.arcs as number[][]).flat();
    for (const id of ids) flagged[id < 0 ? ~id : id] = 1;
  }
  const coast: LearnLine[] = [];
  const borders: LearnLine[] = [];
  const disputed: LearnLine[] = [];
  arcs.forEach((a, i) => {
    if (flagged[i] || (inArea[i] && used[i]! > 1)) disputed.push(a);
    else if (used[i]! > 1) borders.push(a);
    else if (used[i] === 1) coast.push(a);
  });
  return {
    shapes: topo.objects.countries.geometries.map((g) => ({ code: g.id ?? '', ...read(g) })),
    areas: topo.objects.areas.geometries.map((g) => ({
      name: g.properties!.n,
      text: g.properties!.d,
      countries: g.properties!.of,
      ...read(g),
    })),
    coast,
    borders,
    disputed,
  };
}

/** Even-odd test over all rings, so holes and islands need no special care. */
export function insideRings(rings: LearnLine[], lon: number, lat: number): boolean {
  let inside = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const yi = r[i + 1]!;
      const yj = r[j + 1]!;
      if (yi > lat !== yj > lat && lon < ((r[j]! - r[i]!) * (lat - yi)) / (yj - yi) + r[i]!)
        inside = !inside;
    }
  return inside;
}
const inBox = (b: LearnBox, lon: number, lat: number) =>
  lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];

export interface LearnSpot {
  code: string | null;
  area: LearnArea | null;
}
/** What lies at a point: a country, a disputed area (with the country drawn there), or sea. */
export function whatIsAt(world: LearnWorld, lat: number, lon: number): LearnSpot {
  const hit = (s: { box: LearnBox; rings: LearnLine[] }) =>
    inBox(s.box, lon, lat) && insideRings(s.rings, lon, lat);
  return {
    area: world.areas.find(hit) ?? null,
    code: world.shapes.find((s) => s.code && hit(s))?.code ?? null,
  };
}

const RAD = Math.PI / 180;
/** Great-circle distance in kilometres. */
export function learnDistance(a: [number, number], b: [number, number]): number {
  const h =
    Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2 +
    Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Where the sun is overhead, [lat, lon]: good to about half a degree, plenty for day and night. */
export function sunAt(at: Date): [number, number] {
  const days = at.getTime() / 86_400_000 - 10957.5; // since 2000-01-01 12:00 UTC
  const g = (357.529 + 0.98560028 * days) * RAD;
  const q = 280.459 + 0.98564736 * days;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = 23.439 * RAD;
  const lat = Math.asin(Math.sin(e) * Math.sin(l)) / RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / RAD;
  const gmst = 280.46061837 + 360.98564736629 * days;
  const lon = ((((ra - gmst + 180) % 360) + 360) % 360) - 180;
  return [lat, lon];
}
